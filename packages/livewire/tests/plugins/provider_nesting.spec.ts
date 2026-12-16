import { test } from '@japa/runner'
import edge from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../src/component.js'
import { lazy } from '../../src/decorators/index.js'
import { setupApp, setupFakeAdonisProject } from '../helpers.js'

class Counter extends Component {
  count = 0
  async render() {
    return this.view.renderRaw('<div>count {{ count }}</div>')
  }
}

@lazy()
class Chart extends Component {
  async placeholder() {
    return '<div>skeleton</div>'
  }
  async render() {
    return this.view.renderRaw('<div>chart</div>')
  }
}

class Page extends Component {
  stamp = 0
  refresh() {
    this.stamp++
  }
  async render() {
    return this.view.renderRaw(`
      <div>
        <p>stamp {{ stamp }}</p>
        <livewire:nesting-counter :key="'counter'" />
        <livewire:nesting-chart :key="'chart'" />
        <livewire:nesting-counter />
      </div>
    `)
  }
}

function snapshotOf(html: string, name: string) {
  for (const match of html.matchAll(/wire:snapshot="([^"]+)"/g)) {
    const snapshot = JSON.parse(match[1].replace(/&quot;/g, '"'))
    if (snapshot.memo.name === name) return snapshot
  }
  throw new Error(`no snapshot for ${name}`)
}

test.group('Livewire provider | nested components', (group) => {
  group.each.timeout(10_000)

  test('a keyed child survives a parent re-render, lazy or not', async ({ assert, cleanup }) => {
    await setupFakeAdonisProject()
    const { app } = await setupApp([
      { file: () => import('../../providers/livewire_provider.js'), environment: ['web', 'test'] },
    ])
    cleanup(() => app.terminate())

    const livewire = await app.container.make('livewire')
    livewire.component('nesting-page', Page)
    livewire.component('nesting-counter', Counter)
    livewire.component('nesting-chart', Chart)

    const ctx = new HttpContextFactory().create()
    Object.defineProperty(ctx, 'view', { value: edge.createRenderer(), configurable: true })

    const html = (await livewire.mount(ctx, 'nesting-page'))!
    const page = snapshotOf(html, 'nesting-page')
    // The first nesting-counter snapshot is the keyed one; the unkeyed one
    // comes after it and must not break the keyed bookkeeping.
    const counterId = snapshotOf(html, 'nesting-counter').memo.id
    const chartId = snapshotOf(html, 'nesting-chart').memo.id

    assert.deepEqual(Object.keys(page.memo.children).sort(), ['chart', 'counter'])
    // The client reads each child's key from its root element.
    assert.include(html, `wire:key="counter"`)
    assert.include(html, `wire:key="chart"`)

    // Before each request the client rewrites the parent's memo.children from
    // the DOM (getEncodedSnapshotWithLatestChildrenMergedIn in the client
    // bundle); the checksum must still verify.
    const encoded = JSON.stringify(page).replace(
      /"children":\{[^}]*\}/,
      `"children":${JSON.stringify({ chart: ['section', chartId], counter: ['div', counterId] })}`
    )
    assert.notEqual(encoded, JSON.stringify(page))

    const [, effects] = await livewire.update(ctx, JSON.parse(encoded), {}, [
      { method: 'refresh', params: [] },
    ])
    const rendered = String(effects.html)

    assert.include(rendered, 'stamp 1')
    assert.include(
      rendered,
      `wire:id="${counterId}" wire:name="nesting-counter" wire:key="counter"`
    )
    assert.include(rendered, `wire:id="${chartId}" wire:name="nesting-chart" wire:key="chart"`)
    assert.notInclude(rendered, 'skeleton')
    // Only the unkeyed child is mounted again.
    assert.lengthOf(rendered.match(/count 0/g) ?? [], 1)
  })
})
