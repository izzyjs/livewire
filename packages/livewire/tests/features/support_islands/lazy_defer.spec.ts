import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { SupportIslands } from '../../../src/features/support_islands/support_islands.js'
import { SupportDecorators } from '../../../src/features/support_decorators/support_decorators.js'
import { computed } from '../../../src/decorators/index.js'

class LazyRevenueComponent extends Component {
  revenue = 100

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue', { lazy: true })
          @placeholder
            <div class="skeleton">Loading revenue…</div>
          @endplaceholder

          <div>Revenue: {{ revenue }}</div>
        @endisland
      </div>
    `)
  }
}

class DeferRevenueComponent extends Component {
  revenue = 100

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue', { defer: true })
          @placeholder
            <div class="skeleton">Loading…</div>
          @endplaceholder

          <div>Revenue: {{ revenue }}</div>
        @endisland
      </div>
    `)
  }
}

class LazyNoPlaceholderComponent extends Component {
  count = 1

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('count', { lazy: true })
          <div>Count: {{ count }}</div>
        @endisland
      </div>
    `)
  }
}

class LazyPlusNormalIslandComponent extends Component {
  revenue = 100
  visits = 5

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue', { lazy: true })
          @placeholder
            <div class="skeleton">Loading…</div>
          @endplaceholder

          <div>Revenue: {{ revenue }}</div>
        @endisland

        @island('visits')
          <div>Visits: {{ visits }}</div>
        @endisland
      </div>
    `)
  }
}

class LazyComputedComponent extends Component {
  evaluations = 0

  @computed()
  async lazyValue() {
    this.evaluations++
    return 'expensive'
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('lazy', { lazy: true })
          @placeholder
            <div>Loading…</div>
          @endplaceholder
          <div>{{ lazyValue }}</div>
        @endisland
      </div>
    `)
  }
}

class ConditionalComputedComponent extends Component {
  evaluations = 0

  @computed()
  async hiddenValue() {
    this.evaluations++
    return true
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        @if(false)
          <span>Hidden</span>
        @endif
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
  return { html, snapshot: JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"')) }
}

function setup(app: any) {
  const livewire = new LivewireFactory(app).create()
  livewire.componentHook(SupportIslands)
  livewire.componentHook(SupportDecorators)
  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  bindViewToCtx(ctx, edge)
  return { livewire, ctx }
}

test.group('SupportIslands - Lazy/Defer', () => {
  test('does not evaluate computed used only by an untouched lazy island', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('lazy-computed', LazyComputedComponent)

    const { html, snapshot } = await mountAndGetSnapshot(livewire, ctx, 'lazy-computed')

    assert.include(html!, 'Loading…')
    assert.notInclude(html!, 'expensive')
    assert.equal(snapshot.data.evaluations, 0)
  })

  test('does not evaluate computed in a false conditional branch', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('conditional-computed', ConditionalComputedComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'conditional-computed')

    assert.equal(snapshot.data.evaluations, 0)
  })

  test('a lazy island renders its placeholder (not real content) with x-intersect on initial mount', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('lazy-revenue', LazyRevenueComponent)

    const html = await livewire.mount(ctx, 'lazy-revenue')

    assert.include(html!, 'Loading revenue…')
    // .$refresh() is required — $wire.$island(name) alone only stashes
    // metadata for the next action call, it doesn't fire a request.
    assert.include(html!, 'x-intersect="$wire.$island(&#039;revenue&#039;).$refresh()"')
    assert.notInclude(html!, 'Revenue: 100')
  })

  test('a defer island renders its placeholder with x-init on initial mount', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('defer-revenue', DeferRevenueComponent)

    const html = await livewire.mount(ctx, 'defer-revenue')

    assert.include(html!, 'Loading…')
    assert.include(html!, 'x-init="$wire.$island(&#039;revenue&#039;).$refresh()"')
    assert.notInclude(html!, 'Revenue: 100')
  })

  test('a lazy island without @placeholder falls back to an empty div', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('lazy-no-placeholder', LazyNoPlaceholderComponent)

    const html = await livewire.mount(ctx, 'lazy-no-placeholder')

    assert.include(html!, '<div x-intersect="$wire.$island(&#039;count&#039;).$refresh()"></div>')
    assert.notInclude(html!, 'Count: 1')
  })

  test('an island-scoped $island call for a lazy island returns its real content', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('lazy-revenue', LazyRevenueComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'lazy-revenue')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue' } } },
    ])

    assert.property(effects, 'islandFragments')
    assert.include(effects.islandFragments![0], 'Revenue: 100')
    assert.notInclude(effects.islandFragments![0], 'Loading revenue…')
  })

  test('once loaded, a lazy island stays loaded across an unrelated re-render', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('lazy-plus-normal', LazyPlusNormalIslandComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'lazy-plus-normal')

    // Load the lazy island.
    const [loadedSnapshot] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue' } } },
    ])

    // A later, totally unrelated re-render (not scoped to the "revenue"
    // island at all) must still render its real content — the loaded
    // state has to be *persisted* via memo, not just true for the one
    // request that loaded it.
    const [, plainEffects] = await livewire.update(ctx, loadedSnapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.include(plainEffects.html!, 'Revenue: 100')
    assert.notInclude(plainEffects.html!, 'Loading revenue…')
  })

  test('a non-lazy island ignores the options argument entirely (regression)', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('lazy-plus-normal', LazyPlusNormalIslandComponent)

    const html = await livewire.mount(ctx, 'lazy-plus-normal')

    assert.include(html!, 'Visits: 5')
  })
})
