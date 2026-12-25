import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import vine, { errors as vineErrors, SimpleMessagesProvider } from '@vinejs/vine'
import { Component } from '../src/component.js'
import Livewire from '../src/livewire.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { edgePluginLivewire } from '../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../src/features/support_decorators/support_decorators.js'
import { SupportFormObjects } from '../src/features/support_form_objects/support_form_objects.js'
import { FormObjectSynth } from '../src/synthesizers/form_object.js'
import { form, validate } from '../src/decorators/index.js'
import { Form } from '../src/form.js'
import { SupportValidation } from '../src/features/support_validation/support_validation.js'
import { setupApp } from './helpers.js'

class Refused extends Error {}

class SelfHandled extends Error {
  constructor(private stops: boolean) {
    super('self handled')
  }

  handleLivewire(component: any, stopPropagation: () => void) {
    if (!this.stops) return
    component.addError('name', 'Já cadastrado')
    stopPropagation()
  }
}

class NameForm extends Form {
  @validate(() => vine.string().minLength(10))
  declare title: string
}

class Target extends Component {
  @form() declare nameForm: NameForm

  name = 'Ada'
  flag = false
  items = ['a', 'b', 'c']
  profile: Record<string, any> = { city: 'Lisbon' }
  empty: any = null
  caught = ''
  after = 0

  fail() {
    throw new Refused('taken')
  }

  crash() {
    throw new Error('boom')
  }

  bump() {
    this.after++
  }

  handled(stops: boolean) {
    throw new SelfHandled(stops)
  }

  both() {
    throw Object.assign(new Refused('component first'), {
      handleLivewire: () => {
        throw new Error('the component had already stopped it')
      },
    })
  }

  invalid() {
    throw new vineErrors.E_VALIDATION_ERROR([
      { field: 'name', message: 'Já existe', rule: 'unique' },
    ])
  }

  async saveForm() {
    await this.nameForm.validate()
  }

  async save() {
    await this.validateUsing(vine.object({ name: vine.string().minLength(10) }))
  }

  async exception(error: unknown, stopPropagation: () => void) {
    if (!(error instanceof Refused)) return
    this.caught = error.message
    stopPropagation()
  }

  async render() {
    return this.view.renderRaw(
      '<div>{{ caught }} {{ errors.default.name ? errors.default.name[0] : "" }}</div>'
    )
  }
}

async function boot(cleanup: (fn: () => void) => void, i18n?: unknown) {
  const { app } = await setupApp()
  cleanup(() => app.terminate())
  const features = [...Livewire.FEATURES]
  cleanup(() => {
    Livewire.FEATURES = features
  })

  const livewire = new LivewireFactory(app).create()
  const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
  cleanup(() => {
    Livewire.PROPERTY_SYNTHESIZERS = synths
  })
  Livewire.FEATURES = [SupportDecorators, SupportFormObjects, SupportValidation]
  Livewire.PROPERTY_SYNTHESIZERS = [FormObjectSynth]

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  if (i18n) Object.assign(ctx, { i18n })
  livewire.component('target', Target)

  return async (updates: Record<string, any>, calls: any[] = []) => {
    const html = (await livewire.mount(ctx, 'target'))!
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    const [next] = await livewire.update(
      ctx,
      snapshot,
      updates,
      calls.map((call) => ({ params: [], metadata: {}, ...call }))
    )
    return next
  }
}

test.group('client input | bounds', () => {
  test('refuses {path}')
    .with([
      { path: 'items.200000000', value: 'x' },
      { path: 'items.length', value: 4294967295 },
      { path: 'items.length', value: -1 },
      { path: 'flag.x', value: 1 },
      { path: 'name.x', value: 1 },
      { path: 'profile.toString.polluted', value: 1 },
    ])
    .run(async ({ assert, cleanup }, { path, value }) => {
      const update = await boot(cleanup)

      await assert.rejects(() => update({ [path]: value }), /cannot be updated from the browser/)
      assert.isUndefined((Object.prototype.toString as any).polluted)
    })

  test('still writes inside arrays, objects and empty properties', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const next = await update({ 'items.3': 'd', 'profile.address.city': 'Porto', 'empty.id': 1 })
    assert.lengthOf(next.data.items, 4)
    assert.include(JSON.stringify(next.data.profile), 'Porto')
    assert.include(JSON.stringify(next.data.empty), '"id":1')
  })
})

test.group('exception hook', () => {
  test('the component can stop an exception thrown by an action', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const next = await update({}, [{ method: 'fail' }, { method: 'bump' }])
    assert.equal(next.data.caught, 'taken')
    assert.equal(next.data.after, 1)
  })

  test('what is not stopped is still thrown', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    await assert.rejects(() => update({}, [{ method: 'crash' }]), 'boom')
  })
})

test.group('exceptions that handle themselves', () => {
  test('handleLivewire shows the error and the request goes on', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const next = await update({}, [{ method: 'handled', params: [true] }, { method: 'bump' }])
    assert.deepEqual(next.memo.errors, { name: ['Já cadastrado'] })
    assert.equal(next.data.after, 1)
  })

  test('not stopped, it is thrown', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    await assert.rejects(() => update({}, [{ method: 'handled', params: [false] }]), 'self handled')
  })

  test('exception() of the component comes first', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const next = await update({}, [{ method: 'both' }])
    assert.equal(next.data.caught, 'component first')
  })
})

test.group('validation errors thrown by an action', () => {
  test('a VineJS error thrown outside validate() reaches the error bag', async ({
    assert,
    cleanup,
  }) => {
    const update = await boot(cleanup)

    const next = await update({}, [{ method: 'invalid' }])
    assert.deepEqual(next.memo.errors, { name: ['Já existe'] })
  })

  test('keeps what validate() of a form recorded, under its prefix', async ({
    assert,
    cleanup,
  }) => {
    const update = await boot(cleanup)

    const next = await update({}, [{ method: 'saveForm' }])
    assert.containsSubset(Object.keys(next.memo.errors ?? {}), ['nameForm.title'])
    assert.notProperty(next.memo.errors, 'title')
  })
})

test.group('validation messages', () => {
  test('come from the i18n of the request', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, {
      createMessagesProvider: () => new SimpleMessagesProvider({ minLength: 'Muito curto' }),
    })

    const next = await update({}, [{ method: 'save' }]).catch((error) => error)
    assert.include(JSON.stringify(next.memo?.errors ?? next.messages), 'Muito curto')
  })
})
