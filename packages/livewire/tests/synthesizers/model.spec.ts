import { test } from '@japa/runner'
import { ModelSynth } from '../../src/synthesizers/model.js'
import ComponentContext from '../../src/component_context.js'
import { setupApp } from '../helpers.js'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import { LivewireFactory } from '../../factories/livewire_factory.js'

test.group('ModelSynth - security guards', () => {
  test('should have static key', ({ assert }) => {
    assert.equal(ModelSynth.getKey(), 'mdl')
  })

  test('get() throws instead of reading a model property directly', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    assert.throws(() => {
      synth.get({ name: 'Ada' }, 'name')
    }, "Can't access model properties directly")
  })

  test('set() throws instead of writing a model property directly', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    assert.throws(() => {
      synth.set({ name: 'Ada' }, 'name', 'Malicious')
    }, "Can't set model properties directly")
  })

  test('call() throws instead of invoking a model method directly', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    assert.throws(() => {
      ;(synth as any).call({}, 'delete', [], () => {})
    }, "Can't call model methods directly")
  })
})

class FakeUser extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare name: string
}

test.group('ModelSynth - dehydrate/hydrate', () => {
  test('dehydrate() includes key for a persisted model', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const user = new FakeUser()
    user.id = 42
    user.$isPersisted = true

    const [value, meta] = await synth.dehydrate(user)

    assert.isNull(value)
    assert.isNotNull(meta)
    assert.equal(meta!.model, 'FakeUser')
    assert.equal(meta!.key, 42)
  })

  test('dehydrate() omits key for an unsaved model', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const user = new FakeUser()

    const [value, meta] = await synth.dehydrate(user)

    assert.isNull(value)
    assert.isNotNull(meta)
    assert.equal(meta!.model, 'FakeUser')
    assert.isFalse('key' in meta!)
  })

  test('hydrate() returns a new empty model when meta has no key', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/models/fake_user.ts',
      `import { BaseModel } from '@adonisjs/lucid/orm'\n\nexport default class FakeUser extends BaseModel {}\n`
    )

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const result = await synth.hydrate(null, { model: 'FakeUser' })

    assert.equal(result.constructor.name, 'FakeUser')
    assert.isFalse(result.$isPersisted)
  })

  test('hydrate() calls Model.find(key) when meta has a key', async ({ assert, cleanup, fs }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/models/fake_user_with_key.ts',
      `import { BaseModel } from '@adonisjs/lucid/orm'\n\nexport default class FakeUserWithKey extends BaseModel {\n  declare id: number\n}\n\nFakeUserWithKey.find = async function(key: any) {\n  const instance = new FakeUserWithKey()\n  instance.id = key\n  instance.$isPersisted = true\n  return instance as any\n}\n`
    )

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const result = await synth.hydrate(null, { model: 'FakeUserWithKey', key: 42 })

    assert.equal(result.constructor.name, 'FakeUserWithKey')
    assert.equal(result.id, 42)
    assert.isTrue(result.$isPersisted)
  })
})

test.group('ModelSynth - class resolution', () => {
  test('register() makes a model resolvable without touching the filesystem', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    class RegisteredFixtureModel extends FakeUser {}
    ModelSynth.register('RegisteredFixtureModel', RegisteredFixtureModel as any)

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const result = await synth.hydrate(null, { model: 'RegisteredFixtureModel' })

    assert.instanceOf(result, RegisteredFixtureModel)
  })

  test('resolves a model class via the default models_namespace convention', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/models/convention_fixture_model.ts',
      `import { BaseModel } from '@adonisjs/lucid/orm'\n\nexport default class ConventionFixtureModel extends BaseModel {\n  static marker = 'convention-fixture-model'\n}\n`
    )

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const result = await synth.hydrate(null, { model: 'ConventionFixtureModel' })

    assert.equal((result.constructor as any).marker, 'convention-fixture-model')
  })

  test('honors a custom models_namespace instead of the hardcoded app/models', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'custom/models/namespaced_fixture_model.ts',
      `import { BaseModel } from '@adonisjs/lucid/orm'\n\nexport default class NamespacedFixtureModel extends BaseModel {\n  static marker = 'namespaced-fixture-model'\n}\n`
    )

    app.config.set('livewire.models_namespace', 'custom/models')

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    const result = await synth.hydrate(null, { model: 'NamespacedFixtureModel' })

    assert.equal((result.constructor as any).marker, 'namespaced-fixture-model')
  })

  test('throws when a model class cannot be resolved by any strategy', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)

    await assert.rejects(async () => {
      await synth.hydrate(null, { model: 'TotallyUnknownModel' })
    }, /could not resolve model class "TotallyUnknownModel"/)
  })
})

test.group('Livewire.registerModel()', () => {
  test('registerModel() delegates to ModelSynth.register()', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()

    class DelegatedFixtureModel extends FakeUser {}
    livewire.registerModel('DelegatedFixtureModel', DelegatedFixtureModel as any)

    const context = new ComponentContext({}, false)
    const synth = new ModelSynth(context, 'path', app)
    const result = await synth.hydrate(null, { model: 'DelegatedFixtureModel' })

    assert.instanceOf(result, DelegatedFixtureModel)
  })
})
