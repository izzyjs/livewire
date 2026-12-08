import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { SupportIslands } from '../../../src/features/support_islands/support_islands.js'

/**
 * Nesting isn't special-cased anywhere in `islandTag`/`SupportIslands` —
 * Edge's parser already recurses into nested block tags on its own (an
 * inner `@island(...)` inside an outer one's `token.children` just
 * compiles as its own `state.island(...)` call, same as any other child),
 * and the shared `island()` closure is plain reentrant async JS, so the
 * inner call runs fine mid-execution of the outer's `contentFn()`.
 * Fragment matching (both `findMatchingEndMarkerNode`-equivalent server
 * logic and the client's `skipUntil`/`getMorphConfig`) is token-based,
 * not depth-based, so nesting depth never confuses which end-marker
 * belongs to which island. And since `morphFragment` (the island-scoped
 * swap path) reuses the exact same `getMorphConfig()` the full-page morph
 * uses, an untargeted nested island gets the same `mode: 'static'`
 * freeze-by-default treatment the always/skip gap already built —
 * matching official Livewire's "inner islands are skipped by default
 * when the outer one re-renders" with zero new code. See WIP.md.
 */
class NestedIslandsComponent extends Component {
  revenue = 100
  monthlyBreakdown = 42

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue')
          <div>
            Total revenue: {{ revenue }}

            @island('breakdown')
              <div>Monthly breakdown: {{ monthlyBreakdown }}</div>
            @endisland
          </div>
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
  livewire.component('nested-islands', NestedIslandsComponent)
  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  bindViewToCtx(ctx, edge)
  return { livewire, ctx }
}

test.group('SupportIslands - Nested', () => {
  test('an island nested inside another compiles and renders both fragments on initial mount, inner positioned inside outer', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    const html = await livewire.mount(ctx, 'nested-islands')

    assert.include(html!, 'name=revenue|type=island')
    assert.include(html!, 'name=breakdown|type=island')
    assert.include(html!, 'Total revenue: 100')
    assert.include(html!, 'Monthly breakdown: 42')

    const outerStart = html!.indexOf('[if FRAGMENT:name=revenue|type=island')
    const innerStart = html!.indexOf('[if FRAGMENT:name=breakdown|type=island')
    const innerEnd = html!.indexOf('[if ENDFRAGMENT:name=breakdown|type=island')
    const outerEnd = html!.indexOf('[if ENDFRAGMENT:name=revenue|type=island')

    assert.isTrue(outerStart < innerStart, 'outer starts before inner')
    assert.isTrue(innerStart < innerEnd, 'inner opens before it closes')
    assert.isTrue(innerEnd < outerEnd, 'inner closes before outer closes')
  })

  test('an island-scoped call targeting only the inner island returns just its fragment', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'nested-islands')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'breakdown' } } },
    ])

    assert.property(effects, 'islandFragments')
    assert.lengthOf(effects.islandFragments!, 1)
    assert.include(effects.islandFragments![0], 'name=breakdown')
    assert.include(effects.islandFragments![0], 'Monthly breakdown: 42')
    assert.notInclude(effects.islandFragments![0], 'Total revenue')
    assert.notProperty(effects, 'html')
  })

  test('an island-scoped call targeting the outer island returns its fragment with the untargeted inner tagged mode=static inside it', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'nested-islands')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: { island: { name: 'revenue' } } },
    ])

    assert.lengthOf(effects.islandFragments!, 1)
    const outerFragment = effects.islandFragments![0]
    assert.include(outerFragment, 'name=revenue')
    assert.include(outerFragment, 'Total revenue: 100')
    // The inner island's content is still evaluated (no way around Edge's
    // eager template evaluation), but its nested copy must be tagged
    // mode=static — that's what tells the client to freeze it in place
    // when morphFragment morphs the outer's fragment in.
    assert.match(outerFragment, /name=breakdown\|type=island\|[^\]]*mode=static/)
  })

  test('a normal, unrelated re-render tags both outer and inner mode=static by default', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    const { snapshot } = await mountAndGetSnapshot(livewire, ctx, 'nested-islands')

    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.match(effects.html!, /name=revenue\|type=island\|[^\]]*mode=static/)
    assert.match(effects.html!, /name=breakdown\|type=island\|[^\]]*mode=static/)
  })
})
