import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../../src/plugins/edge/plugin.js'
import { setupApp } from '../../helpers.js'
import { SupportIslands } from '../../../src/features/support_islands/support_islands.js'

/**
 * `wire:poll` has no server-side representation at all (it's a pure
 * client `setInterval` loop — `assets/livewire.js`'s `wire-poll.js`
 * directive) — a poll firing just calls `evaluateActionExpression` the
 * same way any other directive does, tagging the resulting call with
 * `metadata: {type: 'poll'}` alongside whatever the generic
 * `interceptAction` registry (island-scoping included) adds on top.
 * `RequestHandler` only ever looks at `metadata.island` — it doesn't
 * care what triggered the call — so a `wire:poll` living inside an
 * `@island(...)...@endisland` block is *already* scoped by the exact
 * same mechanism a click inside that island already is. These tests
 * simulate the call shape the client sends for that case; no server or
 * client code changed for this gap — see WIP.md.
 */
class RevenueDashboardComponent extends Component {
  revenue = 100
  visits = 5

  async render() {
    return this.view.renderRaw(`
      <div>
        @island('revenue')
          <div wire:poll.3s>Revenue: {{ revenue }}</div>
        @endisland

        @island('visits')
          <div>Visits: {{ visits }}</div>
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

function setup(app: any) {
  const livewire = new LivewireFactory(app).create()
  livewire.componentHook(SupportIslands)
  livewire.component('revenue-dashboard', RevenueDashboardComponent)
  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  bindViewToCtx(ctx, edge)
  return { livewire, ctx }
}

test.group('SupportIslands - wire:poll scoping', () => {
  test('a poll-triggered call (metadata.type=poll) scoped to an island returns only its fragment, not html', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    const snapshot = await mountAndGetSnapshot(livewire, ctx, 'revenue-dashboard')

    // Shape assets/livewire.js's wire-poll.js + supportIslands.js produce
    // together for a `wire:poll` element living inside `@island('revenue')`.
    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      {
        method: '$refresh',
        params: [],
        metadata: { type: 'poll', island: { name: 'revenue', mode: 'morph' } },
      },
    ])

    assert.property(effects, 'islandFragments')
    assert.include(effects.islandFragments![0], 'name=revenue')
    assert.include(effects.islandFragments![0], 'Revenue: 100')
    assert.notProperty(effects, 'html')
  })

  test("a poll scoped to one island doesn't unfreeze an unrelated non-always island in the same batch", async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const { livewire, ctx } = setup(app)
    const snapshot = await mountAndGetSnapshot(livewire, ctx, 'revenue-dashboard')

    // A mixed batch: the poll's own scoped call, plus something unrelated
    // that isn't scoped at all — forces `html` to still be sent, so we can
    // see how the *other* island (visits) is tagged inline.
    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      {
        method: '$refresh',
        params: [],
        metadata: { type: 'poll', island: { name: 'revenue', mode: 'morph' } },
      },
      { method: '$refresh', params: [], metadata: {} },
    ])

    assert.match(effects.html!, /name=revenue\|type=island\|[^\]]*mode=morph/)
    assert.match(effects.html!, /name=visits\|type=island\|[^\]]*mode=static/)
  })
})
