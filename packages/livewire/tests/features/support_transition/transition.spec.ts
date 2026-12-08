import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import Transition from '../../../src/features/support_transition/transition.js'
import { SupportTransition } from '../../../src/features/support_transition/support_transition.js'
import { transition } from '../../../src/decorators/index.ts'
import { livewireContext, DataStore } from '../../../src/store.js'
import { setupApp } from '../../helpers.js'

class TransitionTestComponent extends Component {
  @transition({ type: 'forward' })
  next() {}

  @transition({ skip: true })
  jump() {}

  plainAction() {}

  async render() {
    return '<div>Transition Test</div>'
  }
}

test.group('Transition Decorator', () => {
  test('call() stores the configured type only for its own method', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new TransitionTestComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Transition('next', 'forward')
      decorator.__boot(component)

      await decorator.call('plainAction')
      assert.isFalse(decorator.storeHas('transitionOptions'))

      await decorator.call('next')
      assert.deepEqual(decorator.storeGet('transitionOptions'), { type: 'forward' })
    })
  })

  test('call() with skip: true stores { skip: true }', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new TransitionTestComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Transition('jump', undefined, true)
      decorator.__boot(component)

      await decorator.call('jump')
      assert.deepEqual(decorator.storeGet('transitionOptions'), { skip: true })
    })
  })

  test('@transition() decorator registers on the component', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new TransitionTestComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })

    const decorators = component.getDecorators()
    assert.isTrue(
      decorators.some((d) => d instanceof Transition && d.name === 'next' && d.type === 'forward')
    )
    assert.isTrue(
      decorators.some((d) => d instanceof Transition && d.name === 'jump' && d.skip === true)
    )
  })
})

test.group('SupportTransition', () => {
  test('dehydrate pushes the stored options as the transition effect', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new TransitionTestComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const hook = new SupportTransition()
      hook.setComponent(component)
      hook.setApp(app)
      hook.storeSet('transitionOptions', { type: 'forward' })

      await hook.dehydrate(context)

      assert.deepEqual(context.effects.transition, { type: 'forward' })
    })
  })

  test('dehydrate does nothing when no transition was configured', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new TransitionTestComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const hook = new SupportTransition()
      hook.setComponent(component)
      hook.setApp(app)

      await hook.dehydrate(context)

      assert.isUndefined(context.effects.transition)
    })
  })

  test('imperative this.transition()/this.skipTransition() write the same store key', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new TransitionTestComponent({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'test',
    })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      component.transition('backward')

      const hook = new SupportTransition()
      hook.setComponent(component)
      hook.setApp(app)
      await hook.dehydrate(context)
      assert.deepEqual(context.effects.transition, { type: 'backward' })

      const secondContext = new ComponentContext(component)
      component.skipTransition()
      await hook.dehydrate(secondContext)
      assert.deepEqual(secondContext.effects.transition, { skip: true })
    })
  })
})
