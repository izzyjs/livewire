import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import Async from '../../../src/features/support_async/async.js'
import { async } from '../../../src/decorators/index.ts'
import { setupApp } from '../../helpers.js'

class AsyncTestComponent extends Component {
  @async()
  logView() {}

  async render() {
    return '<div>Async Test</div>'
  }
}

test.group('Async Decorator', () => {
  test('dehydrate pushes the method name onto memo.async', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new AsyncTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const context = new ComponentContext(component)

    const decorator = new Async('logView')
    decorator.__boot(component)

    await decorator.dehydrate(context)

    assert.deepEqual(context.memo.async, ['logView'])
  })

  test('multiple @async() methods all land in memo.async', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new AsyncTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const context = new ComponentContext(component)

    const logViewDecorator = new Async('logView')
    logViewDecorator.__boot(component)
    const trackClickDecorator = new Async('trackClick')
    trackClickDecorator.__boot(component)

    await logViewDecorator.dehydrate(context)
    await trackClickDecorator.dehydrate(context)

    assert.deepEqual(context.memo.async, ['logView', 'trackClick'])
  })

  test('@async() decorator registers on the component', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new AsyncTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    assert.isTrue(decorators.some((d) => d instanceof Async && d.name === 'logView'))
  })
})
