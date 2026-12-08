import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { EventBus } from '../../../src/event_bus.js'
import { SupportNestingComponents } from '../../../src/features/support_nesting_components/support_nesting_components.js'
import { SupportSlots } from '../../../src/features/support_slots/support_slots.js'
import { livewireContext, DataStore } from '../../../src/store.js'
import ComponentContext from '../../../src/component_context.js'

class CardComponent extends Component {
  async render() {
    return this.view.renderRaw(`
      <div class="card">
        <header>{{{ slots.get('header').toHtml() }}}</header>
        <main>{{{ slots.get('default').toHtml() }}}</main>
      </div>
    `)
  }
}

class ChildCardComponent extends Component {
  async render() {
    return this.view.renderRaw(`
      <div class="child-card">
        <div>{{{ slots.get('default').toHtml() }}}</div>
        <footer>{{{ slots.get('footer').toHtml() }}}</footer>
      </div>
    `)
  }
}

class ParentWrapperComponent extends Component {
  async render() {
    return this.view.renderRaw(`
      <div>
        <livewire:child-card wire:key="card-1">
          @slot('footer')
            Dynamic Footer
          @endslot
          Body Text
        </livewire:child-card>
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

test.group('SupportSlots - End-to-End', () => {
  test('@livewire()...@endlivewire captures default and named slots through Edge rendering', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportSlots)
    livewire.component('card', CardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const template = `
      @livewire('card')
        @slot('header')
          <h1>Card Header</h1>
        @endslot
        <p>Card Main Body Content</p>
      @endlivewire
    `

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext({} as any)

    let html = ''
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      html = await ctx.view.renderRaw(template)
    })

    assert.include(html, '<h1>Card Header</h1>')
    assert.include(html, '<p>Card Main Body Content</p>')
    assert.include(html, 'FRAGMENT:name=header')
    assert.include(html, 'FRAGMENT:name=default')
  })

  test('<livewire:x>...</livewire:x> block form parses and captures slots through Edge rendering', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportSlots)
    livewire.component('card', CardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const template = `
      <livewire:card>
        @slot('header')
          <h2>HTML Form Header</h2>
        @endslot
        <div>HTML Form Body</div>
      </livewire:card>
    `

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext({} as any)

    let html = ''
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      html = await ctx.view.renderRaw(template)
    })

    assert.include(html, '<h2>HTML Form Header</h2>')
    assert.include(html, '<div>HTML Form Body</div>')
    assert.include(html, 'FRAGMENT:name=header')
    assert.include(html, 'FRAGMENT:name=default')
  })

  test('skip-render returns slotFragments with mode=skip on nested re-render update', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportNestingComponents)
    livewire.componentHook(SupportSlots)

    livewire.component('parent-wrapper', ParentWrapperComponent)
    livewire.component('child-card', ChildCardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)
    await SupportSlots.provide(app)

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const html1 = await livewire.mount(ctx, 'parent-wrapper')

    assert.include(html1, 'Dynamic Footer')
    assert.include(html1, 'Body Text')

    const snapshotMatch = html1!.match(/wire:snapshot="([^"]+)"/)
    assert.isNotNull(snapshotMatch)
    const snapshot = JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))

    // Trigger update on parent component snapshot
    const [, effects] = await livewire.update(ctx, snapshot, {}, [])

    assert.property(effects, 'slotFragments')
    assert.isArray(effects.slotFragments)
    assert.lengthOf(effects.slotFragments, 2)
    const fragmentsStr = JSON.stringify(effects.slotFragments)
    assert.include(fragmentsStr, 'mode=skip')
    assert.include(fragmentsStr, 'name=footer')
    assert.include(fragmentsStr, 'name=default')
  })

  test('slots render @include partials at root level without losing $context', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportSlots)
    livewire.component('card', CardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    // Reads $context itself (not a `state` value passed into renderRaw) — this is
    // the exact thing the const-$context-shadow bug broke: the partial would see
    // `undefined` instead of the real object at the root of a template.
    edge.registerTemplate('partials/header_title', {
      template: '<h1>Partial Header {{ title }} ctx={{ typeof $context }}</h1>',
    })

    const template = `
      @livewire('card')
        @slot('header')
          @include('partials/header_title')
        @endslot
        <p>Card Main Body Content</p>
      @endlivewire
    `

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext({} as any)

    let html = ''
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      html = await ctx.view.renderRaw(template, { title: 'From Root Context' })
    })

    assert.include(html, '<h1>Partial Header From Root Context ctx=object</h1>')
  })

  test('slots render @include partials nested inside Edge @component tags without losing $context', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportSlots)
    livewire.component('card', CardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    edge.registerTemplate('components/box', {
      template: '<div class="box">{{{ await $slots.main() }}}</div>',
    })
    // Same $context-sensitive partial as the root-level test above.
    edge.registerTemplate('partials/header_title', {
      template: '<h1>Partial Header {{ title }} ctx={{ typeof $context }}</h1>',
    })

    const template = `
      @component('components/box')
        @livewire('card')
          @slot('header')
            @include('partials/header_title')
          @endslot
          <p>Nested Card Body</p>
        @endlivewire
      @endcomponent
    `

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const dataStore = new DataStore('test-store')
    const context = new ComponentContext({} as any)

    let html = ''
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      html = await ctx.view.renderRaw(template, { title: 'From Nested Context' })
    })

    assert.include(html, '<h1>Partial Header From Nested Context ctx=object</h1>')
  })
})
