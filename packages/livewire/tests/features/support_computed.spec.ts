import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../helpers.js'
import { Component } from '../../src/component.js'
import Computed from '../../src/features/support_computed/computed.js'
import { SupportDecorators } from '../../src/features/support_decorators/support_decorators.js'
import { DataStore } from '../../src/store.js'
import ComponentContext from '../../src/component_context.js'
import { livewireContext } from '../../src/store.js'
import { Edge } from 'edge.js'
import { computed } from '../../src/decorators/index.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'
import { awaitComputedReads, edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import { EventBus } from '../../src/event_bus.js'

class ComputedTestComponent extends Component {
  firstName = 'John'
  lastName = 'Doe'

  async fullName() {
    return `${this.firstName} ${this.lastName}`
  }

  async total() {
    return 100
  }

  async render() {
    return Promise.resolve('<div>Computed Test</div>')
  }
}

test.group('Computed Decorator', (group) => {
  const edge = Edge.create()
  const renderer = edge.createRenderer()
  let component: ComputedTestComponent
  let sharedData: Record<string, any>

  group.each.setup(async () => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()

    component = new ComputedTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    component.view = renderer

    // share() lands on the component's view layer, not on the Edge renderer
    const view = component.view
    const share = view.share
    view.share = (data: Record<string, any>) => {
      sharedData = { ...sharedData, ...data }
      return share(data)
    }

    return async function () {
      sharedData = {}
      await app.terminate()
    }
  })

  test('should create Computed decorator with name and method', async ({ assert }) => {
    const decorator = new Computed('fullName', 'fullName')

    assert.equal(decorator.name, 'fullName')
    assert.equal(decorator.method, 'fullName')
  })

  test('should share computed value with view on render', async ({ assert }) => {
    const decorator = new Computed('fullName', 'fullName')
    decorator.__boot(component)

    await decorator.render()

    assert.equal(await sharedData.fullName, 'John Doe')
  })

  test('should not share if method does not exist', async ({ assert }) => {
    const decorator = new Computed('nonExistent', 'nonExistentMethod')
    decorator.__boot(component)

    let shareCalled = false
    component.view.share = () => {
      shareCalled = true
      return component.view
    }

    await decorator.render()

    assert.isFalse(shareCalled)
  })

  test('should handle async computed methods', async ({ assert }) => {
    const decorator = new Computed('total', 'total')
    decorator.__boot(component)

    await decorator.render()

    assert.equal(await sharedData.total, 100)
  })

  test('should handle different value types', async ({ assert }) => {
    class TestComponent extends Component {
      async stringValue() {
        return 'string'
      }

      async numberValue() {
        return 42
      }

      async booleanValue() {
        return true
      }

      async objectValue() {
        return { nested: 'value' }
      }

      async arrayValue() {
        return [1, 2, 3]
      }

      async render() {
        return Promise.resolve('<div>Test</div>')
      }
    }

    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()

    const $component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    $component.view = renderer

    const decorator1 = new Computed('stringValue', 'stringValue')
    const decorator2 = new Computed('numberValue', 'numberValue')
    const decorator3 = new Computed('booleanValue', 'booleanValue')
    const decorator4 = new Computed('objectValue', 'objectValue')
    const decorator5 = new Computed('arrayValue', 'arrayValue')

    decorator1.__boot($component)
    decorator2.__boot($component)
    decorator3.__boot($component)
    decorator4.__boot($component)
    decorator5.__boot($component)

    const view = $component.view
    const share = view.share
    view.share = (data: Record<string, any>) => {
      Object.assign(sharedData, data)
      return share(data)
    }

    await decorator1.render()
    await decorator2.render()
    await decorator3.render()
    await decorator4.render()
    await decorator5.render()

    assert.equal(await sharedData.stringValue, 'string')
    assert.equal(await sharedData.numberValue, 42)
    assert.isTrue(await sharedData.booleanValue)
    assert.deepEqual(await sharedData.objectValue, { nested: 'value' })
    assert.deepEqual(await sharedData.arrayValue, [1, 2, 3])
  })

  test('should memoize computed (PHP parity: method runs once per request)', async ({
    assert,
    cleanup,
  }) => {
    let count = 0
    class MemoTestComponent extends Component {
      async foo() {
        count++
        return 'memo'
      }

      async render() {
        return Promise.resolve('<div>Memo</div>')
      }
    }

    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()

    const $component = new MemoTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    $component.view = edge.createRenderer()

    const decorator = new Computed('foo', 'foo')
    decorator.__boot($component)

    await decorator.getValue()
    await decorator.getValue()
    await decorator.getValue()

    assert.equal(count, 1)
    assert.equal(await decorator.getValue(), 'memo')
  })

  test('should bust cache on clearCache (PHP parity: unset)', async ({ assert }) => {
    let count = 0
    class UnsetTestComponent extends Component {
      async bar() {
        count++
        return count
      }

      async render() {
        return Promise.resolve('<div>Unset</div>')
      }
    }
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()

    const $component = new UnsetTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    $component.view = edge.createRenderer()

    const decorator = new Computed('bar', 'bar')
    decorator.__boot($component)

    assert.equal(await decorator.getValue(), 1)
    decorator.clearCache()
    assert.equal(await decorator.getValue(), 2)
    decorator.clearCache()
    assert.equal(await decorator.getValue(), 3)
  })

  test('should throw when computed method called as action (PHP parity)', async ({ assert }) => {
    const { app } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const decorator = new Computed('fullName', 'fullName')
    decorator.__boot(component)
    component.addDecorator(decorator)

    const hook = new SupportDecorators()
    hook.setComponent(component)
    hook.setApp(app)

    const dataStore = new DataStore('test-store')
    const componentContext = new ComponentContext(component, false)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        try {
          await hook.call('fullName', [], () => {})
          console.log('Passou')
          assert.fail('Expected CannotCallComputedDirectlyException')
        } catch (err: any) {
          assert.equal(err.name, 'CannotCallComputedDirectlyException')
          assert.include(err.message, 'fullName')
          assert.include(err.message, 'test')
        }
      }
    )
  })
})

test.group('Computed Decorator - Use @computed', () => {
  test('should register computed via @computed decorator', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class DecoratedComponent extends Component {
      firstName = 'John'
      lastName = 'Doe'

      @computed()
      async fullName() {
        return `${this.firstName} ${this.lastName}`
      }

      async render() {
        return Promise.resolve('<div>Decorated</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new DecoratedComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    assert.lengthOf(decorators, 1)

    const dec = decorators[0] as Computed
    assert.equal(dec.name, 'fullName')
    assert.equal(dec.method, 'fullName')
  })

  test('should use custom name in @computed decorator', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class DecoratedComponent extends Component {
      @computed('total')
      async calculateTotal() {
        return 100
      }

      async render() {
        return Promise.resolve('<div>Decorated</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new DecoratedComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    const dec = decorators[0] as Computed

    assert.equal(dec.name, 'total')
    assert.equal(dec.method, 'calculateTotal')
  })

  test('should memoize computed value via @computed', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    let callCount = 0

    class DecoratedComponent extends Component {
      @computed()
      async expensiveComputation() {
        callCount++
        return 'result'
      }

      async render() {
        return Promise.resolve('<div>Decorated</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new DecoratedComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const edge = Edge.create()
    component.view = edge.createRenderer()

    // Boot the decorator
    const decorator = component.getDecorators()[0] as Computed
    decorator.__boot(component)

    // Call getValue multiple times
    await decorator.getValue()
    await decorator.getValue()
    await decorator.getValue()

    // Should only call the method once (memoization)
    assert.equal(callCount, 1)
  })

  test('should share computed value with view via @computed', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class DecoratedComponent extends Component {
      items = [1, 2, 3, 4, 5]

      @computed()
      async itemCount() {
        return this.items.length
      }

      async render() {
        return Promise.resolve('<div>Decorated</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new DecoratedComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const edge = Edge.create()
    const renderer = edge.createRenderer()
    component.view = renderer

    let sharedData: Record<string, any> = {}
    const view = component.view
    const share = view.share
    view.share = (data: Record<string, any>) => {
      sharedData = { ...sharedData, ...data }
      return share(data)
    }

    const decorator = component.getDecorators()[0] as Computed
    decorator.__boot(component)

    await decorator.render()

    assert.equal(await sharedData.itemCount, 5)
  })

  test('should support multiple @computed decorators', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class DecoratedComponent extends Component {
      firstName = 'John'
      lastName = 'Doe'
      items = [1, 2, 3]

      @computed()
      async fullName() {
        return `${this.firstName} ${this.lastName}`
      }

      @computed()
      async itemCount() {
        return this.items.length
      }

      async render() {
        return Promise.resolve('<div>Decorated</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new DecoratedComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    assert.lengthOf(decorators, 2)

    const names = decorators.map((d) => (d as Computed).name)
    assert.includeMembers(names, ['fullName', 'itemCount'])
  })

  test('each mount gets an isolated @computed cache from its decorator clone', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    let counter = 0

    class SharedDecoratorComponent extends Component {
      @computed()
      async counterValue() {
        counter++
        return `value-${counter}`
      }

      async render() {
        return this.view.renderRaw('<div>{{ counterValue }}</div>')
      }
    }

    const edge = Edge.create().use(edgePluginLivewire(app, {} as any, '1.0.0'))
    const livewire = new LivewireFactory(app).create()
    // @computed()'s render()/mount()/hydrate() hooks are only invoked via
    // the generic SupportDecorators feature dispatch — LivewireFactory
    // doesn't register any features by default (unlike the real
    // LivewireProvider.boot()), so without this, generateComponentData()'s
    // blanket "share every prototype method, bound" fallback is the only
    // thing populating the template variable, as a raw function — not the
    // computed's actual value.
    livewire.componentHook(SupportDecorators)
    livewire.component('shared-decorator', SharedDecoratorComponent)

    async function mountAndRead() {
      const ctx = new HttpContextFactory().create()
      Object.defineProperty(ctx, 'view', {
        value: edge.createRenderer(),
        writable: true,
        configurable: true,
      })
      return await livewire.mount(ctx, 'shared-decorator')
    }

    const first = await mountAndRead()
    const second = await mountAndRead()
    const third = await mountAndRead()

    // Class-level decorators are cloned per component instance. Each mount
    // therefore starts with its own empty request cache.
    assert.include(first!, 'value-1')
    assert.include(second!, 'value-2')
    assert.include(third!, 'value-3')
  })

  test('concurrent mounts keep @computed values on their own component instances', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    let releaseSecondMount: () => void
    const firstComputedStarted = new Promise<void>((resolve) => {
      releaseSecondMount = resolve
    })
    let releaseFirstComputed: () => void
    const secondComponentMounted = new Promise<void>((resolve) => {
      releaseFirstComputed = resolve
    })

    class ConcurrentComputedComponent extends Component {
      requestValue = ''

      @computed()
      async delayedValue() {
        if (this.requestValue === 'first') {
          releaseSecondMount()
          await secondComponentMounted
        }
        return this.requestValue
      }

      async mount(params: { requestValue: string }) {
        this.requestValue = params.requestValue
        if (this.requestValue === 'second') releaseFirstComputed()
      }

      async render() {
        return this.view.renderRaw('<div>{{ delayedValue }}</div>')
      }
    }

    const edge = Edge.create().use(edgePluginLivewire(app, {} as any, '1.0.0'))
    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportDecorators)
    livewire.component('concurrent-computed', ConcurrentComputedComponent)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    eventBus.on('pre-mount', async (_name: string, params: { requestValue: string }) => {
      if (params.requestValue === 'second') await firstComputedStarted
    })

    async function mountAndRead(requestValue: string) {
      const ctx = new HttpContextFactory().create()
      Object.defineProperty(ctx, 'view', {
        value: edge.createRenderer(),
        writable: true,
        configurable: true,
      })
      return await livewire.mount(ctx, 'concurrent-computed', { requestValue })
    }

    const [first, second] = await Promise.all([mountAndRead('first'), mountAndRead('second')])

    assert.match(first!, /<div[^>]*>first<\/div>/)
    assert.match(second!, /<div[^>]*>second<\/div>/)
  })

  test('should persist computed value across hydration and dehydration when persist: true', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    let runs = 0
    class PersistedComponent extends Component {
      @computed({ persist: true })
      async slowCalculation() {
        runs++
        return `calculated-${runs}`
      }

      async render() {
        return Promise.resolve('<div>Persisted</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new PersistedComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const decorator = component.getDecorators()[0] as Computed
    decorator.__boot(component)

    // First request: evaluates calculation
    const val1 = await decorator.getValue()
    assert.equal(val1, 'calculated-1')
    assert.equal(runs, 1)

    // Dehydrate into context memo
    const componentContext = new ComponentContext(component, false)
    await decorator.dehydrate(componentContext)
    assert.deepEqual(componentContext.memo.computed, { slowCalculation: 'calculated-1' })

    // Second request: new component instance hydrating from snapshot memo
    const secondComponent = new PersistedComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })
    const secondDecorator = secondComponent.getDecorators()[0] as Computed
    secondDecorator.__boot(secondComponent)

    await secondDecorator.hydrate(componentContext.memo)
    const val2 = await secondDecorator.getValue()

    assert.equal(val2, 'calculated-1')
    assert.equal(runs, 1) // Did not run again!
  })

  test('should cache computed value application-wide when cache: true with optional key and TTL', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    let globalRuns = 0
    class AppCachedComponent extends Component {
      @computed({ cache: true, key: 'global-stats', seconds: 3600 })
      async siteStats() {
        globalRuns++
        return { visitors: 100 * globalRuns }
      }

      async render() {
        return Promise.resolve('<div>Stats</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const comp1 = new AppCachedComponent({ ctx, app, router, id: 'comp-1', name: 'stats-comp' })
    const dec1 = comp1.getDecorators()[0] as Computed
    dec1.__boot(comp1)

    const stats1 = await dec1.getValue()
    assert.deepEqual(stats1, { visitors: 100 })
    assert.equal(globalRuns, 1)

    // Different component instance reads from app cache
    const comp2 = new AppCachedComponent({ ctx, app, router, id: 'comp-2', name: 'stats-comp' })
    const dec2 = comp2.getDecorators()[0] as Computed
    dec2.__boot(comp2)

    const stats2 = await dec2.getValue()
    assert.deepEqual(stats2, { visitors: 100 })
    assert.equal(globalRuns, 1) // Cache hit!

    // Clear cache
    await dec1.clearCache()

    const comp3 = new AppCachedComponent({ ctx, app, router, id: 'comp-3', name: 'stats-comp' })
    const dec3 = comp3.getDecorators()[0] as Computed
    dec3.__boot(comp3)

    const stats3 = await dec3.getValue()
    assert.deepEqual(stats3, { visitors: 200 })
    assert.equal(globalRuns, 2)
  })

  test('forgetComputed() clears cache for specified computed property and throws on invalid names', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    let callCount = 0
    class ComputedHelperComponent extends Component {
      regularProp = 'hello'

      @computed({ cache: true, key: 'helper-test-key' })
      async dynamicVal() {
        callCount++
        return `val-${callCount}`
      }

      async render() {
        return Promise.resolve('<div>Helper Test</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new ComputedHelperComponent({
      ctx,
      app,
      router,
      id: 'comp-helper',
      name: 'helper-comp',
    })
    const dec = component.getDecorators()[0] as Computed
    dec.__boot(component)

    assert.equal(await dec.getValue(), 'val-1')
    assert.equal(await dec.getValue(), 'val-1')
    assert.equal(callCount, 1)

    // Using component helper method forgetComputed
    await component.forgetComputed('dynamicVal')

    assert.equal(await dec.getValue(), 'val-2')
    assert.equal(callCount, 2)

    // Using clearComputed alias
    await component.clearComputed('dynamicVal')
    assert.equal(await dec.getValue(), 'val-3')
    assert.equal(callCount, 3)

    // Throws error if passed property name is not a computed property
    await assert.rejects(async () => {
      await component.forgetComputed('regularProp')
    }, 'Cannot forget computed property "regularProp": "regularProp" is not a @computed property on component "helper-comp".')

    // Throws error if passed property name does not exist
    await assert.rejects(async () => {
      await component.forgetComputed('nonExistent')
    }, 'Cannot forget computed property "nonExistent": "nonExistent" is not a @computed property on component "helper-comp".')
  })

  test('forgetComputed() with no arguments clears all computed properties on the component', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    let countA = 0
    let countB = 0
    class MultiComputedComponent extends Component {
      @computed()
      async propA() {
        countA++
        return countA
      }

      @computed()
      async propB() {
        countB++
        return countB
      }

      async render() {
        return Promise.resolve('<div>Multi</div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new MultiComputedComponent({
      ctx,
      app,
      router,
      id: 'multi-comp',
      name: 'multi',
    })
    const decs = component.getDecorators() as Computed[]
    decs[0].__boot(component)
    decs[1].__boot(component)

    assert.equal(await decs[0].getValue(), 1)
    assert.equal(await decs[1].getValue(), 1)

    // Clear all
    await component.forgetComputed()

    assert.equal(await decs[0].getValue(), 2)
    assert.equal(await decs[1].getValue(), 2)
  })
})

test.group('Computed values in templates', () => {
  test('every read awaits the lazy value: @elseif, component props, slots; text stays', async ({
    assert,
  }) => {
    const edge = Edge.create()
    edge.processor.process('compiled', ({ compiled }) =>
      awaitComputedReads(compiled, ['options', 'filtered'])
    )
    edge.registerTemplate('list', { template: 'C:{{ items.length }} {{{ await $slots.main() }}}' })
    edge.registerTemplate('page', {
      template: [
        'text state.options',
        '@if(false)',
        '  never',
        '@elseif(filtered)',
        '  filtered {{ options.length }}',
        '@end',
        "@component('list', { items: options, 'key': 'options' })",
        "  slot:{{ options.join('-') }}",
        '@end',
      ].join('\n'),
    })
    const lazy = (value: unknown) => ({ then: (resolve: (v: unknown) => void) => resolve(value) })

    const html = await edge.render('page', { options: lazy([1, 2]), filtered: lazy(false) })

    assert.include(html, 'text state.options')
    assert.notInclude(html, 'filtered')
    assert.include(html, 'C:2')
    assert.include(html, 'slot:1-2')
  })
})
