import { test } from '@japa/runner'
import { RequestHandler } from '../src/request_handler.js'
import { Checksum } from '../src/checksum.js'
import { ComponentRegistry } from '../src/component_registry.js'
import { SnapshotManager } from '../src/snapshot_manager.js'
import ComponentHook from '../src/component_hook.js'
import { Component } from '../src/component.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { livewireContext, DataStore, store, getLivewireContext } from '../src/store.js'
import ComponentContext from '../src/component_context.js'
import { EventBus } from '../src/event_bus.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { setupApp } from './helpers.js'
import type { ComponentSnapshot } from '../src/types.js'
import type { ComponentCall } from '../src/types.js'

class TestComponent extends Component {
  render() {
    return Promise.resolve('<div>Test Component</div>')
  }

  increment(amount: number) {
    return amount + 1
  }
}

class TrackingFeature extends ComponentHook {
  bootCalled = false
  mountParams: any[] = []
  renderParams: any[] = []
  renderReturns: Function | void = undefined
  callParams: any[] = []

  async boot() {
    this.bootCalled = true
  }

  async mount(...params: any[]) {
    this.mountParams = params
  }

  async render(...params: any[]) {
    this.renderParams = params
    return this.renderReturns
  }

  async call(method: string, params: any[], returnEarly: (value?: any) => void) {
    this.callParams = [method, params]
  }
}

function buildManagers(app: any) {
  const checksum = new Checksum('test-secret-key')
  const config = { limits: { maxCalls: 100 } } as any
  const registry = new ComponentRegistry(app, {} as any)
  const snapshotManager = new SnapshotManager(app, checksum, () => [])
  return { checksum, config, registry, snapshotManager }
}

test.group('RequestHandler', () => {
  test('trigger returns an empty array when there is no active livewire context', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })

    const result = await handler.trigger('mount', component, {})

    assert.deepEqual(result, [])
  })

  test('trigger dispatches "mount" to callBoot and callMount with the right params', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const feature = new TrackingFeature()
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      await handler.trigger('mount', component, { foo: 'bar' })
    })

    assert.isTrue(feature.bootCalled)
    assert.deepEqual(feature.mountParams, [{ foo: 'bar' }])
    assert.equal(feature.component, component)
  })

  test('trigger dispatches "render" and collects the returned callback', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const feature = new TrackingFeature()
    feature.renderReturns = () => {}
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    let callbacks: any[] = []
    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      callbacks = await handler.trigger('render', component, 'view', [])
    })

    assert.deepEqual(feature.renderParams, ['view', []])
    assert.lengthOf(callbacks, 1)
  })

  test('trigger dispatches "call" with the correct positional argument order', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const feature = new TrackingFeature()
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const returnEarly = () => {}

    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      await handler.trigger('call', component, 'increment', [1], context, returnEarly)
    })

    assert.deepEqual(feature.callParams, ['increment', [1]])
  })

  test('trigger re-binds feature.component/app before dispatch', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const otherComponent = new TestComponent({
      ctx,
      app,
      router: {} as any,
      id: '2',
      name: 'test',
    })
    const feature = new TrackingFeature(otherComponent)
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      await handler.trigger('mount', component, {})
    })

    assert.equal(feature.component, component)
    assert.equal(feature.app, app)
  })

  test('getPublicMethods returns component prototype methods plus the fixed magic methods', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    ) as any
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })

    const methods = handler.getPublicMethods(component)

    assert.notInclude(methods, 'render')
    assert.include(methods, '__dispatch')
    assert.include(methods, '__lazyLoad')
    assert.include(methods, '$refresh')
    assert.include(methods, '$commit')
    assert.include(methods, '$set')
    assert.include(methods, '$sync')
    assert.notInclude(methods, 'constructor')
  })

  test('recursivelySetValue sets the leaf value directly when there is no synthesizer', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    ) as any
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const context = new ComponentContext(component)
    const target = { child: {} }

    const result = await handler.recursivelySetValue(
      'user',
      target,
      'Alice',
      ['child', 'name'],
      0,
      context
    )

    assert.equal(result.child.name, 'Alice')
  })

  test('recursivelySetValue creates an empty object for a missing nested target', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    ) as any
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const context = new ComponentContext(component)
    const target: Record<string, any> = {}

    const result = await handler.recursivelySetValue(
      'user',
      target,
      'Alice',
      ['child', 'name'],
      0,
      context
    )

    assert.deepEqual(result.child, { name: 'Alice' })
  })

  test('updateProperties sets a plain property and fires the "update" trigger', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    ) as any
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router: {} as any,
      id: '1',
      name: 'test',
    }) as any
    component.count = 0
    const feature = new TrackingFeature()
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      await handler.updateProperties(component, { count: 5 }, { count: 0 }, context)
    })

    assert.equal(component.count, 5)
  })

  test('updateProperties fires the per-property camelCase hooks (updating<Prop>/updated<Prop>)', async ({
    assert,
  }) => {
    class CamelCaseComponent extends Component {
      userEmail = 'old@example.com'
      updatingUserEmailCalledWith: string | null = null
      updatedUserEmailCalledWith: string | null = null

      render() {
        return Promise.resolve('<div></div>')
      }

      updatingUserEmail(value: string) {
        this.updatingUserEmailCalledWith = value
      }

      updatedUserEmail(value: string) {
        this.updatedUserEmailCalledWith = value
      }
    }

    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    ) as any
    const ctx = new HttpContextFactory().create()
    const component = new CamelCaseComponent({
      ctx,
      app,
      router: {} as any,
      id: '1',
      name: 'test',
    }) as any
    const feature = new TrackingFeature()
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      await handler.updateProperties(
        component,
        { userEmail: 'new@example.com' },
        { userEmail: 'old@example.com' },
        context
      )
    })

    assert.equal(component.userEmail, 'new@example.com')
    assert.equal(component.updatingUserEmailCalledWith, 'new@example.com')
    assert.equal(component.updatedUserEmailCalledWith, 'new@example.com')
  })

  test('updateProperties removes an array entry when the incoming value is "__rm__"', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    ) as any
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router: {} as any,
      id: '1',
      name: 'test',
    }) as any
    component.items = ['a', 'b', 'c']
    const feature = new TrackingFeature()
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      await handler.updateProperties(
        component,
        { 'items.1': '__rm__' },
        { items: ['a', 'b', 'c'] },
        context
      )
    })

    assert.deepEqual(component.items, ['a', 'c'])
  })

  test('render returns undefined when skipRender is set to true', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    let result: string | undefined
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      store(component).set('skipRender', true)
      result = await handler.render(component)
    })

    assert.isUndefined(result)
  })

  test('render returns the skip-render string with wire:id inserted', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: 'comp-1', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    let result: string | undefined
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      store(component).set('skipRender', '<div>cached</div>')
      result = await handler.render(component)
    })

    assert.include(result!, 'cached')
    assert.include(result!, 'wire:id="comp-1"')
  })

  test('render dispatches the "render" trigger and inserts wire:id into the output', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: 'comp-2', name: 'test' })

    // Mock the view for the component. TestComponent.render() returns
    // template source, which render() compiles once through renderRaw.
    const mockRenderer = {
      share: () => {},
      renderRaw: async (contents: string) => contents,
    }
    component.view = mockRenderer as any

    const feature = new TrackingFeature()
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    let result: string | undefined
    await livewireContext.run({ dataStore, context, features: [feature], ctx }, async () => {
      result = await handler.render(component)
    })

    assert.isArray(feature.renderParams)
    assert.isTrue(typeof feature.renderParams[0] === 'object' && 'share' in feature.renderParams[0])
    assert.include(result!, 'Test Component')
    assert.include(result!, 'wire:id="comp-2"')
  })

  test('new resolves the component via the registry, sets its view path, and calls setOrUpdateComponentView', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    registry.register('test.component', TestComponent)
    let viewCallArgs: any[] = []
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      (component, ctx) => {
        viewCallArgs = [component, ctx]
      }
    )
    const ctx = new HttpContextFactory().create()

    const component = await handler.new(ctx, 'test.component', 'fixed-id')

    assert.instanceOf(component, TestComponent)
    assert.equal(component.getId(), 'fixed-id')
    assert.equal(viewCallArgs[0], component)
    assert.equal(viewCallArgs[1], ctx)
  })

  test('new auto-generates an id when none is provided', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    registry.register('test.component', TestComponent)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()

    const component = await handler.new(ctx, 'test.component')

    assert.isString(component.getId())
    assert.isAbove(component.getId().length, 0)
  })

  test('fromSnapshot verifies the checksum, hydrates properties, and returns [component, context]', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    registry.register('test.component', TestComponent)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()

    const rawSnapshot: Omit<ComponentSnapshot, 'checksum'> = {
      data: { greeting: 'hello' },
      memo: {
        id: 'comp-1',
        name: 'test.component',
        path: '',
        method: 'GET',
        children: [],
        errors: {},
        locale: 'en',
      } as any,
    }
    const snapshot = rawSnapshot as ComponentSnapshot
    snapshot.checksum = checksum.generate(rawSnapshot)

    const [component, context] = await handler.fromSnapshot(ctx, snapshot)

    assert.equal(component.getId(), 'comp-1')
    assert.equal(context.component, component)
  })

  test('fromSnapshot throws when the checksum does not match', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    registry.register('test.component', TestComponent)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()

    const snapshot = {
      data: {},
      memo: {
        id: 'comp-1',
        name: 'test.component',
        path: '',
        method: 'GET',
        children: [],
        errors: {},
        locale: 'en',
      },
      checksum: 'tampered-checksum',
    } as any

    await assert.rejects(() => handler.fromSnapshot(ctx, snapshot))
  })

  test('callMethods throws when the number of calls exceeds config.limits.maxCalls', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, registry, snapshotManager } = buildManagers(app)
    const config = { limits: { maxCalls: 1 } } as any
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const context = new ComponentContext(component)
    const calls: ComponentCall[] = [
      { method: 'increment', params: [1] },
      { method: 'increment', params: [2] },
    ] as any

    await assert.rejects(() => handler.callMethods(component, calls, context))
  })

  test('callMethods throws when the method is not in the public methods list', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const calls: ComponentCall[] = [{ method: 'notAMethod', params: [] }] as any

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      await assert.rejects(() => handler.callMethods(component, calls, context))
    })
  })

  test('callMethods allows _startUpload magic method', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const calls: ComponentCall[] = [
      { method: '_startUpload', params: ['photo', [{ name: 'a.png' }], false] },
    ] as any

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      await handler.callMethods(component, calls, context)
    })
  })

  test('callMethods calls a real public component method and records its return value', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router: {} as any, id: '1', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const calls: ComponentCall[] = [{ method: 'increment', params: [1] }] as any

    let returns: any[] = []
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      returns = await handler.callMethods(component, calls, context)
    })

    assert.deepEqual(returns, [2])
    assert.deepEqual(context.effects.returns, [2])
  })

  test('callMethods handles the $set magic method', async ({ assert }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router: {} as any,
      id: '1',
      name: 'test',
    }) as any
    component.count = 0
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const calls: ComponentCall[] = [{ method: '$set', params: ['count', 9] }] as any

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      await handler.callMethods(component, calls, context)
    })

    assert.equal(component.count, 9)
  })

  test('callMethods handles the $sync magic method and fires updating/updated hooks', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      () => {}
    )
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router: {} as any,
      id: '1',
      name: 'test',
    }) as any
    component.count = 0

    const updating: any[] = []
    const updated: any[] = []
    component.updating = (property: string, value: any) => updating.push([property, value])
    component.updated = (property: string, value: any) => updated.push([property, value])

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const calls: ComponentCall[] = [{ method: '$sync', params: ['count', 9] }] as any

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      await handler.callMethods(component, calls, context)
    })

    assert.equal(component.count, 9)
    assert.deepEqual(updating, [['count', 9]])
    assert.deepEqual(updated, [['count', 9]])
  })

  test('mount renders the component and embeds wire:snapshot/wire:effects in the output', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    registry.register('test.component', TestComponent)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      (component, ctx) => {
        component.view = { renderRaw: async (html: string) => html, share: () => {} } as any
      }
    )
    const ctx = new HttpContextFactory().create()

    const html = await handler.mount(ctx, 'test.component', {})

    assert.include(html, 'wire:snapshot')
    assert.include(html, 'wire:effects')
    assert.include(html, 'Test Component')
  })

  test("mount calls the component's own mount() hook with the resolved params", async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)

    class MountableComponent extends TestComponent {
      mountCalledWith: any[] = []
      async mount(...params: any[]) {
        this.mountCalledWith = params
      }
    }
    registry.register('mountable.component', MountableComponent)

    let capturedComponent: any
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      (component, ctx) => {
        capturedComponent = component
        component.view = { renderRaw: async (html: string) => html, share: () => {} } as any
      }
    )
    const ctx = new HttpContextFactory().create()

    await handler.mount(ctx, 'mountable.component', { greeting: 'hi' })

    assert.deepEqual(capturedComponent.mountCalledWith, [{ greeting: 'hi' }])
  })

  test('update hydrates from the snapshot, applies property updates, and returns a fresh snapshot', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const { checksum, config, registry, snapshotManager } = buildManagers(app)
    registry.register('test.component', TestComponent)
    const handler = new RequestHandler(
      app,
      config,
      checksum,
      registry,
      snapshotManager,
      () => [],
      (component, ctx) => {
        component.view = { renderRaw: async (html: string) => html, share: () => {} } as any
      }
    )
    const ctx = new HttpContextFactory().create()

    const rawSnapshot: Omit<ComponentSnapshot, 'checksum'> = {
      data: {},
      memo: {
        id: 'comp-1',
        name: 'test.component',
        path: '',
        method: 'GET',
        children: [],
        errors: {},
        locale: 'en',
      } as any,
    }
    const snapshot = rawSnapshot as ComponentSnapshot
    snapshot.checksum = checksum.generate(rawSnapshot)

    const [newSnapshot, effects] = await handler.update(ctx, snapshot, {}, [])

    assert.equal(newSnapshot.memo.id, 'comp-1')
    assert.isDefined(effects)
  })

  test('getLivewireContext still returns the outer context from code that runs before an inner nested run() call reassigns it', async ({
    assert,
  }) => {
    const outerMarker = { name: 'outer' }
    const innerMarker = { name: 'inner' }

    await livewireContext.run({ context: { component: outerMarker } } as any, async () => {
      const capturedBeforeInnerRun = getLivewireContext()?.context?.component

      await livewireContext.run({ context: { component: innerMarker } } as any, async () => {
        assert.equal(getLivewireContext()?.context?.component, innerMarker)
      })

      assert.equal(capturedBeforeInnerRun, outerMarker)
    })
  })

  test('mount() fires a pre-mount eventBus trigger with the captured parent, before constructing the component', async ({
    assert,
  }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()

    class ChildProbe extends Component {
      async render() {
        return Promise.resolve('<div>child</div>')
      }
    }
    class ParentProbe extends Component {
      async render() {
        const ctx = getLivewireContext()!.ctx
        const childHtml = await livewire.mount(ctx, 'child-probe')
        return `<div>${childHtml}</div>`
      }
    }
    livewire.component('parent-probe', ParentProbe)
    livewire.component('child-probe', ChildProbe)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)

    let capturedArgs: any[] = []
    eventBus.on('pre-mount', (...args: any[]) => {
      capturedArgs = args
    })

    const ctx = new HttpContextFactory().create()
    await livewire.mount(ctx, 'parent-probe')

    assert.instanceOf(capturedArgs[3], ParentProbe)
  })

  test('mount() invokes the mount event finisher on the final rendered html', async ({
    assert,
  }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()

    class MarkerProbe extends Component {
      async render() {
        return Promise.resolve('<div>marker</div>')
      }
    }
    livewire.component('marker-probe', MarkerProbe)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)

    eventBus.on('mount', () => {
      return async (html: string) => html.replace('marker', 'MARKER-FINISHER-RAN')
    })

    const ctx = new HttpContextFactory().create()
    const html = await livewire.mount(ctx, 'marker-probe')

    assert.include(html, 'MARKER-FINISHER-RAN')
  })

  test('mount() assigns received slots onto the component via withSlots()', async ({ assert }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()

    let lastComponent: any = null
    class SlotReceiverProbe extends Component {
      async render() {
        lastComponent = this
        return Promise.resolve('<div>probe</div>')
      }
    }
    livewire.component('slot-receiver-probe', SlotReceiverProbe)

    const ctx = new HttpContextFactory().create()
    await livewire.mount(ctx, 'slot-receiver-probe', {}, {}, { default: 'Captured!' })

    assert.isNotNull(lastComponent)
    const slots = lastComponent.getSlots()
    assert.lengthOf(slots, 1)
    assert.equal(slots[0].getName(), 'default')
    assert.equal(slots[0].content, 'Captured!')
  })
})
