import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { SupportIslands } from '../../../src/features/support_islands/support_islands.js'

class RevenueDashboardComponent extends Component {
  revenue = 100

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue')
          <div>Revenue: {{ revenue }}</div>
        @endisland

        <div>Other content</div>
      </div>
    `)
  }
}

class DuplicateNamedIslandsComponent extends Component {
  revenue = 100

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue')
          <div class="sidebar">Sidebar revenue: {{ revenue }}</div>
        @endisland

        @island('revenue')
          <div class="header">Header revenue: {{ revenue }}</div>
        @endisland
      </div>
    `)
  }
}

class DefaultNameIslandComponent extends Component {
  count = 1

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('default')
          <div>Count: {{ count }}</div>
        @endisland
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

async function mountAndGetSnapshot(livewire: any, ctx: any, name: string) {
  const html = await livewire.mount(ctx, name)
  const snapshotMatch = html!.match(/wire:snapshot="([^"]+)"/)
  return JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))
}

test.group('SupportIslands - End-to-End', () => {
  test('an island renders wrapped in island fragment markers on initial mount', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportIslands)
    livewire.component('revenue-dashboard', RevenueDashboardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const html = await livewire.mount(ctx, 'revenue-dashboard')

    assert.include(html!, 'FRAGMENT:name=revenue')
    assert.include(html!, 'type=island')
    assert.include(html!, 'Revenue: 100')
    assert.include(html!, 'Other content')
  })

  test('a call scoped to an island returns only islandFragments, not html', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportIslands)
    livewire.component('revenue-dashboard', RevenueDashboardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const snapshot = await mountAndGetSnapshot(livewire, ctx, 'revenue-dashboard')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue', mode: 'morph' } } },
    ])

    assert.property(effects, 'islandFragments')
    assert.isArray(effects.islandFragments)
    assert.lengthOf(effects.islandFragments!, 1)
    assert.include(effects.islandFragments![0], 'name=revenue')
    assert.include(effects.islandFragments![0], 'mode=morph')
    assert.notProperty(effects, 'html')
  })

  test('a non-island-scoped call still returns the normal html effect (regression)', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportIslands)
    livewire.component('revenue-dashboard', RevenueDashboardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const snapshot = await mountAndGetSnapshot(livewire, ctx, 'revenue-dashboard')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.property(effects, 'html')
    assert.notProperty(effects, 'islandFragments')
  })

  test('island-scoped call honors the requested mode (append)', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportIslands)
    livewire.component('revenue-dashboard', RevenueDashboardComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const snapshot = await mountAndGetSnapshot(livewire, ctx, 'revenue-dashboard')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      {
        method: '$refresh',
        params: [],
        metadata: { island: { name: 'revenue', mode: 'append' } },
      },
    ])

    assert.include(effects.islandFragments![0], 'mode=append')
  })

  test('two islands sharing the same name both come back as a group', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportIslands)
    livewire.component('duplicate-named-islands', DuplicateNamedIslandsComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const snapshot = await mountAndGetSnapshot(livewire, ctx, 'duplicate-named-islands')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue', mode: 'morph' } } },
    ])

    assert.lengthOf(effects.islandFragments!, 2)
    const combined = effects.islandFragments!.join('')
    assert.include(combined, 'Sidebar revenue')
    assert.include(combined, 'Header revenue')
  })

  test('an island named "default" works like any other name', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportIslands)
    livewire.component('default-name-island', DefaultNameIslandComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const html = await livewire.mount(ctx, 'default-name-island')

    assert.include(html!, 'name=default')
  })
})
