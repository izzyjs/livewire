import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { SupportIslands } from '../../../src/features/support_islands/support_islands.js'

class PlainTwoIslandsComponent extends Component {
  revenue = 100
  visits = 5

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue')
          <div>Revenue: {{ revenue }}</div>
        @endisland

        @island('visits')
          <div>Visits: {{ visits }}</div>
        @endisland
      </div>
    `)
  }
}

class AlwaysRevenueComponent extends Component {
  revenue = 100

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue', { always: true })
          <div>Revenue: {{ revenue }}</div>
        @endisland
      </div>
    `)
  }
}

class SkipRevenueComponent extends Component {
  revenue = 100

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue', { skip: true })
          @placeholder
            <button type="button" wire:click="$refresh">Load revenue</button>
          @endplaceholder

          <div>Revenue: {{ revenue }}</div>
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
  return { html, snapshot: JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"')) }
}

function setup(app: any) {
  const livewire = new LivewireFactory(app).create()
  livewire.componentHook(SupportIslands)
  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  bindViewToCtx(ctx, edge)
  return { livewire, ctx }
}

test.group('SupportIslands - always/skip', () => {
  test('a plain island (no options) is marked mode=static on an unrelated re-render', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('plain-two-islands', PlainTwoIslandsComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'plain-two-islands')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.include(effects.html!, 'name=revenue|type=island')
    assert.notMatch(effects.html!, /name=revenue\|type=island\|[^\]]*mode=morph/)
    assert.match(effects.html!, /name=revenue\|type=island\|[^\]]*mode=static/)
  })

  test('a plain island directly targeted by an island-scoped call in a mixed batch is marked mode=morph, the untargeted one stays mode=static', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('plain-two-islands', PlainTwoIslandsComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'plain-two-islands')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue' } } },
    ])

    assert.match(effects.html!, /name=revenue\|type=island\|[^\]]*mode=morph/)
    assert.match(effects.html!, /name=visits\|type=island\|[^\]]*mode=static/)
  })

  test('an always island is marked mode=morph even on an unrelated re-render', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('always-revenue', AlwaysRevenueComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'always-revenue')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.match(effects.html!, /name=revenue\|type=island\|[^\]]*mode=morph/)
  })

  test('a skip island shows its placeholder (no auto-trigger directive) on initial mount', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('skip-revenue', SkipRevenueComponent)

    const html = await livewire.mount(ctx, 'skip-revenue')

    assert.include(html!, 'Load revenue')
    assert.notInclude(html!, 'Revenue: 100')
    assert.notInclude(html!, 'x-intersect')
    assert.notInclude(html!, 'x-init')
  })

  test('a skip island renders real content once explicitly triggered, and stays loaded after', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    livewire.component('skip-revenue', SkipRevenueComponent)

    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'skip-revenue')

    const [loadedSnapshot, loadEffects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue' } } },
    ])

    assert.include(loadEffects.islandFragments![0], 'Revenue: 100')

    const [, plainEffects] = await livewire.update(ctx, loadedSnapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.include(plainEffects.html!, 'Revenue: 100')
    assert.notInclude(plainEffects.html!, 'Load revenue')
  })
})
