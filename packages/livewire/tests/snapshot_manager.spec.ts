import { test } from '@japa/runner'
import { SnapshotManager } from '../src/snapshot_manager.js'
import ComponentContext from '../src/component_context.js'
import { Checksum } from '../src/checksum.js'
import { setupApp } from './helpers.js'
import { Synth } from '../src/synthesizers/synth.js'
import { ArraySynth } from '../src/synthesizers/array.js'
import { DateSynth } from '../src/synthesizers/date.js'
import { DataStore, livewireContext } from '../src/store.js'

class FakeComponent {
  ctx = { fake: 'ctx' }
  app: any
  router = { fake: 'router' }
  greeting = 'hello'

  constructor(
    private id: string,
    private name: string
  ) {}

  getId() {
    return this.id
  }
  getName() {
    return this.name
  }
  someMethod() {
    return 'not data'
  }
  __dispatch() {
    return 'excluded'
  }
  arrowMethod = () => 'not data'
  __arrowDispatch = () => 'excluded'
}

class MarkerValue {
  __isMarker = true

  constructor(public value: any) {}
}

class MarkerSynth extends Synth {
  static key = 'marker'

  static match(target: any) {
    return target instanceof MarkerValue
  }

  async dehydrate(target: MarkerValue, _children: (name: string, child: any) => Promise<any>) {
    return [target.value, {}]
  }

  async hydrate(value: any, _meta: any, _children: (name: string, child: any) => Promise<any>) {
    return new MarkerValue(value)
  }
}

class ThrowingValue {
  constructor(public value: any) {}
}

class ThrowingSynth extends Synth {
  static key = 'throwing'

  static match(target: any) {
    return target instanceof ThrowingValue
  }

  async dehydrate(
    _target: ThrowingValue,
    _children: (name: string, child: any) => Promise<any>
  ): Promise<any> {
    throw new Error('boom')
  }

  async hydrate(value: any, _meta: any, _children: (name: string, child: any) => Promise<any>) {
    return new ThrowingValue(value)
  }
}

test.group('SnapshotManager', () => {
  test('getSynthesizerByKey returns a synth instance when the key matches', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const synth = manager.getSynthesizerByKey('marker', context, 'root')

    assert.instanceOf(synth, MarkerSynth)
  })

  test('getSynthesizerByKey throws when no synth matches the key', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    assert.throws(
      () => manager.getSynthesizerByKey('missing', context, 'root'),
      'No synthesizer found for key: "missing"'
    )
  })

  test('getSynthesizerByTarget returns a synth instance when the target matches', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const synth = manager.getSynthesizerByTarget(new MarkerValue(1), context, 'root')

    assert.instanceOf(synth, MarkerSynth)
  })

  test('getSynthesizerByTarget throws when no synth matches the target', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    assert.throws(
      () => manager.getSynthesizerByTarget({ plain: true }, context, 'root'),
      /Property type not supported in Livewire/
    )
  })

  test('propertySynth delegates to getSynthesizerByKey for string input', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const synth = manager.propertySynth('marker', context, 'root')

    assert.instanceOf(synth, MarkerSynth)
  })

  test('propertySynth delegates to getSynthesizerByTarget for non-string input', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const synth = manager.propertySynth(new MarkerValue(1), context, 'root')

    assert.instanceOf(synth, MarkerSynth)
  })

  test('tryGetSynthesizerByTarget returns a synth instance when the target matches', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const synth = manager.tryGetSynthesizerByTarget(new MarkerValue(1), context, 'root')

    assert.instanceOf(synth, MarkerSynth)
  })

  test('tryGetSynthesizerByTarget returns null when no synth matches (does not throw)', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const synth = manager.tryGetSynthesizerByTarget({ plain: true }, context, 'root')

    assert.isNull(synth)
  })

  test('dehydrate passes primitives through untouched', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    assert.equal(await manager.dehydrate('hello', context, 'root'), 'hello')
    assert.equal(await manager.dehydrate(42, context, 'root'), 42)
    assert.equal(await manager.dehydrate(null, context, 'root'), null)
    assert.equal(await manager.dehydrate(undefined, context, 'root'), undefined)
  })

  test('dehydrate passes an array of primitives through untouched', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const result = await manager.dehydrate([1, 'two', 3], context, 'root')

    assert.deepEqual(result, [1, 'two', 3])
  })

  test('dehydrate uses the matching synth and stamps meta.s with its key', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const [data, meta] = await manager.dehydrate(new MarkerValue(99), context, 'root')

    assert.equal(data, 99)
    assert.equal((meta as any).s, 'marker')
  })

  test('dehydrate fails instead of sending the raw target when a synth throws', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [ThrowingSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const target = new ThrowingValue(1)

    await assert.rejects(() => manager.dehydrate(target, context, 'root'), 'boom')
  })

  test('getSynthesizers closure picks up synthesizers registered after construction', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const synths: any[] = []
    const manager = new SnapshotManager(app, checksum, () => synths)
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    assert.throws(() => manager.getSynthesizerByKey('marker', context, 'root'))

    synths.push(MarkerSynth as any)

    const synth = manager.getSynthesizerByKey('marker', context, 'root')
    assert.instanceOf(synth, MarkerSynth)
  })

  test('dehydrateProperties excludes ctx/app/router, functions, and __-prefixed methods', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const component = new FakeComponent('1', 'Test')
    const context = new ComponentContext(component as any)

    const data = await manager.dehydrateProperties(component as any, context)

    assert.notProperty(data, 'ctx')
    assert.notProperty(data, 'app')
    assert.notProperty(data, 'router')
    assert.notProperty(data, 'someMethod')
    assert.notProperty(data, '__dispatch')
    assert.notProperty(data, 'arrowMethod')
    assert.notProperty(data, '__arrowDispatch')
    assert.equal((data as any).greeting, 'hello')
  })

  test('hydrate passes non-tuple data through untouched', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    assert.equal(await manager.hydrate('plain-value', context, 'root'), 'plain-value')
  })

  test('hydrate passes "__rm__" through untouched for nested paths', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const result = await manager.hydrate(['__rm__', { s: 'marker' }], context, 'items.0')

    assert.equal(result, '__rm__')
  })

  test('hydrate uses the matching synth for a synthetic tuple', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)

    const result = await manager.hydrate([99, { s: 'marker' }], context, 'root')

    assert.instanceOf(result, MarkerValue)
    assert.equal((result as MarkerValue).value, 99)
  })

  test('hydrateProperties skips "view" and function-valued keys, sets the rest', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [MarkerSynth as any])
    const component = new FakeComponent('1', 'Test') as any
    const context = new ComponentContext(component)

    await manager.hydrateProperties(
      component,
      { view: 'should-be-skipped', greeting: 'updated', someMethod: 'should-be-skipped-too' },
      context
    )

    assert.equal(component.greeting, 'updated')
    assert.equal(component.view, undefined)
    assert.isFunction(component.someMethod)
  })

  test('snapshot assembles a ComponentSnapshot with a valid checksum', async ({ assert }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [])
    const component = new FakeComponent('comp-1', 'TestComponent') as any

    await livewireContext.run(
      {
        dataStore: new DataStore('test-id'),
        context: new ComponentContext(component),
        features: [],
        ctx: {} as any,
      },
      async () => {
        const snapshot = await manager.snapshot(component)

        assert.equal(snapshot.memo.id, 'comp-1')
        assert.equal(snapshot.memo.name, 'TestComponent')
        assert.equal((snapshot.data as any).greeting, 'hello')
        assert.doesNotThrow(() => checksum.verify(snapshot))
      }
    )
  })

  test('snapshot includes nested child components from context.memo.children or store', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const checksum = new Checksum('test-secret-key')
    const manager = new SnapshotManager(app, checksum, () => [])
    const component = new FakeComponent('parent-1', 'ParentComponent') as any
    const context = new ComponentContext(component)

    context.addMemo('children', {
      'child-key-1': ['child-component', 'child-1-id'],
    })

    await livewireContext.run(
      {
        dataStore: new DataStore('test-id'),
        context,
        features: [],
        ctx: {} as any,
      },
      async () => {
        const snapshot = await manager.snapshot(component, context)

        assert.deepEqual(snapshot.memo.children, {
          'child-key-1': ['child-component', 'child-1-id'],
        })
      }
    )
  })
})

test.group('SnapshotManager | signed metadata', () => {
  test('an unknown class instance is dehydrated with its children escaped', async ({ assert }) => {
    const { app } = await setupApp()
    const manager = new SnapshotManager(app, new Checksum('k'), () => [ArraySynth])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)
    class Dto {
      constructor(public payload: any) {}
    }

    const out = await manager.dehydrate(new Dto([null, { s: 'mdl' }]), context, 'dto')

    assert.equal(out.payload[1].s, 'arr')
    assert.isUndefined(await manager.dehydrate(Symbol('x'), context, 'dto'))
  })

  test('an object literal with toJSON only sends what toJSON returns', async ({ assert }) => {
    const { app } = await setupApp()
    const manager = new SnapshotManager(app, new Checksum('k'), () => [ArraySynth, DateSynth])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)
    const send = async (value: any) =>
      JSON.parse(JSON.stringify(await manager.dehydrate(value, context, 'p')))
    const iso = '2020-01-01T00:00:00.000Z'

    assert.deepEqual(await send({ secret: 's', toJSON: () => ({ name: 'a' }) }), { name: 'a' })
    assert.deepEqual(await send({ toJSON: () => new Date(iso) }), [iso, { s: 'date' }])
    const list = await send({ toJSON: () => [null, { s: 'mdl' }] })
    assert.equal(list[1].s, 'arr')
    const self = {
      name: 'a',
      secret: 's',
      toJSON() {
        return { ...this, secret: undefined }
      },
    }
    assert.deepEqual(await send(self), { name: 'a' })
  })

  test('a child renamed by its synth is still hydrated on update', async ({ assert }) => {
    const { app } = await setupApp()
    class RenamingSynth extends Synth {
      static key = 'ren'
      async hydrate(value: any, _meta: any, hydrateChild: any) {
        return { x: await hydrateChild('renamed', value.a) }
      }
    }
    const manager = new SnapshotManager(app, new Checksum('k'), () => [RenamingSynth, DateSynth])
    const context = new ComponentContext(new FakeComponent('1', 'Test') as any)
    const iso = '2020-01-01T00:00:00.000Z'
    const data = { p: [{ a: [iso, { s: 'date' }] }, { s: 'ren' }] }

    await manager.hydrate(structuredClone(data.p), context, 'p')

    assert.instanceOf(await manager.hydrateForUpdate(data, ['p', 'a'], iso, context), Date)
  })
})
