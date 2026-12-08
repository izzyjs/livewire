import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import Reactive from '../../../src/features/support_reactive_props/reactive.js'
import { livewireContext, DataStore } from '../../../src/store.js'
import { reactive } from '../../../src/decorators/index.ts'
import { CannotMutateReactivePropException } from '../../../src/features/support_reactive_props/cannot_mutate_reactive_prop_exception.js'
import { setupApp } from '../../helpers.js'

class ReactiveTestComponent extends Component {
  @reactive()
  declare count: number

  async render() {
    return '<div>Reactive Test</div>'
  }
}

test.group('Reactive Decorator', () => {
  test('mount pushes property name into store reactiveProps', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new ReactiveTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Reactive('count')
      decorator.__boot(component)
      await decorator.mount()

      const reactiveProps = decorator.storeGet('reactiveProps', []) as string[]
      assert.deepEqual(reactiveProps, ['count'])
    })
  })

  test('dehydrate pushes the property name onto memo.props', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new ReactiveTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const context = new ComponentContext(component)

    const decorator = new Reactive('count')
    decorator.__boot(component)

    await decorator.dehydrate(context)

    assert.deepEqual(context.memo.props, ['count'])
  })

  test('dehydrate does not throw on initial mount when originalValueHash is null', async ({
    assert,
  }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new ReactiveTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    component.count = 10
    const context = new ComponentContext(component)

    const decorator = new Reactive('count')
    decorator.__boot(component)

    // Mount does not set originalValueHash, so dehydrate should pass without throwing
    await decorator.dehydrate(context)
    assert.deepEqual(context.memo.props, ['count'])
  })

  test('dehydrate throws CannotMutateReactivePropException if child directly mutates reactive prop after hydrate', async ({
    assert,
  }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new ReactiveTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    component.count = 10
    const context = new ComponentContext(component)

    const dataStore = new DataStore('test-store')
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Reactive('count')
      decorator.__boot(component)

      // hydrate sets originalValueHash to "10"
      await decorator.hydrate()

      // Mutate property directly on child
      component.count = 999

      await assert.rejects(
        () => decorator.dehydrate(context),
        'Cannot mutate reactive prop [count] in component: [test]'
      )
    })
  })
})

test.group('CannotMutateReactivePropException', () => {
  test('should create exception with correct message', async ({ assert }) => {
    const exception = new CannotMutateReactivePropException('ChildComponent', 'todos')

    assert.equal(
      exception.message,
      'Cannot mutate reactive prop [todos] in component: [ChildComponent]'
    )
    assert.equal(exception.name, 'CannotMutateReactivePropException')
    assert.instanceOf(exception, Error)
  })
})
