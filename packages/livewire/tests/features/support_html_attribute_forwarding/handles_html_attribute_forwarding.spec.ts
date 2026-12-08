import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import { setupApp } from '../../helpers.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

class AttributeTestComponent extends Component {
  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('HandlesHtmlAttributeForwarding (composed into Component)', () => {
  test('getHtmlAttributes() returns empty object by default', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new AttributeTestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })

    assert.deepEqual(component.getHtmlAttributes(), {})
  })

  test('withHtmlAttributes() sets attributes and returns this', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new AttributeTestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })

    const res = component.withHtmlAttributes({ class: 'border-b', id: 'my-id' })

    assert.strictEqual(res, component)
    assert.deepEqual(component.getHtmlAttributes(), { class: 'border-b', id: 'my-id' })
  })
})
