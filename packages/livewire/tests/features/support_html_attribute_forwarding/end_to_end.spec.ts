import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { SupportHtmlAttributeForwarding } from '../../../src/features/support_html_attribute_forwarding/support_html_attribute_forwarding.js'
import { livewireContext, DataStore } from '../../../src/store.js'
import ComponentContext from '../../../src/component_context.js'

class ChildAttrComponent extends Component {
  async render() {
    return this.view.renderRaw(`
      <div {{{ attributes.class('bg-white rounded-md') }}}>
        <p>Child Content</p>
      </div>
    `)
  }
}

function bindViewToCtx(ctx: any, edge: Edge) {
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
}

test.group('HtmlAttributeForwarding - End-to-End', () => {
  test('<livewire:x .../> forwards plain attributes into child template attributes variable', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportHtmlAttributeForwarding)
    livewire.component('child-attr-comp', ChildAttrComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const template = `
      <livewire:child-attr-comp class="border-b" id="child-1" />
    `

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext({} as any)

    let html = ''
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      html = await ctx.view.renderRaw(template)
    })

    assert.include(html, 'class="bg-white rounded-md border-b"')
    assert.include(html, 'id="child-1"')
    assert.include(html, '<p>Child Content</p>')
  })
})
