import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import Isolate from '../../../src/features/support_isolate/isolate.js'
import { isolate } from '../../../src/decorators/index.ts'
import { setupApp } from '../../helpers.js'

@isolate()
class IsolateTestComponent extends Component {
  async render() {
    return '<div>Isolate Test</div>'
  }
}

class PlainTestComponent extends Component {
  async render() {
    return '<div>Plain Test</div>'
  }
}

test.group('Isolate Decorator', () => {
  test('dehydrate sets memo.isolate to true', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new IsolateTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const context = new ComponentContext(component)

    const decorator = new Isolate()
    decorator.__boot(component)

    await decorator.dehydrate(context)

    assert.isTrue(context.memo.isolate)
  })

  test('@isolate() decorator registers on the component', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new IsolateTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    assert.isTrue(decorators.some((d) => d instanceof Isolate))
  })

  test('a component without @isolate() never gets memo.isolate set', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new PlainTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    assert.isFalse(component.getDecorators().some((d) => d instanceof Isolate))
  })

  test('sets memo.isolate on every dehydrate, not just once', async ({ assert }) => {
    const { app, router } = await setupApp()
    const ctx = new HttpContextFactory().create()
    const component = new IsolateTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = new Isolate()
    decorator.__boot(component)

    const firstContext = new ComponentContext(component)
    await decorator.dehydrate(firstContext)
    const secondContext = new ComponentContext(component)
    await decorator.dehydrate(secondContext)

    assert.isTrue(firstContext.memo.isolate)
    assert.isTrue(secondContext.memo.isolate)
  })
})
