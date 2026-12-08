import { test } from '@japa/runner'
import { SupportHtmlAttributeForwarding } from '../../../src/features/support_html_attribute_forwarding/support_html_attribute_forwarding.js'
import { AttributeBag } from '../../../src/features/support_html_attribute_forwarding/attribute_bag.js'
import ComponentContext from '../../../src/component_context.js'
import { Component } from '../../../src/component.js'
import { setupApp } from '../../helpers.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

class TestComponent extends Component {
  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('SupportHtmlAttributeForwarding Hook', () => {
  test('render() shares attributes as an AttributeBag into view scope', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })
    component.withHtmlAttributes({ class: 'border-b', id: 'main' })

    const hook = new SupportHtmlAttributeForwarding(component)

    const view = {
      shared: {} as Record<string, any>,
      share(obj: Record<string, any>) {
        Object.assign(this.shared, obj)
      },
    }

    await hook.render(view)

    assert.instanceOf(view.shared.attributes, AttributeBag)
    assert.equal(view.shared.attributes.get('class'), 'border-b')
    assert.equal(view.shared.attributes.get('id'), 'main')
  })

  test('dehydrate() adds attributes to memo when non-empty', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })
    component.withHtmlAttributes({ class: 'border-b' })

    const hook = new SupportHtmlAttributeForwarding(component)
    const context = new ComponentContext(component)

    await hook.dehydrate(context)

    assert.deepEqual(context.memo.attributes, { class: 'border-b' })
  })

  test('dehydrate() does NOT add attributes to memo when empty', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })

    const hook = new SupportHtmlAttributeForwarding(component)
    const context = new ComponentContext(component)

    await hook.dehydrate(context)

    assert.isUndefined(context.memo.attributes)
  })

  test('hydrate() sets htmlAttributes from memo.attributes when present', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })

    const hook = new SupportHtmlAttributeForwarding(component)

    await hook.hydrate({ attributes: { class: 'bg-white', id: 'card' } })

    assert.deepEqual(component.getHtmlAttributes(), { class: 'bg-white', id: 'card' })
  })
})
