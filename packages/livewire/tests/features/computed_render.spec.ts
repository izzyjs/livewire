import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../src/component.js'
import Livewire from '../../src/livewire.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../../src/features/support_decorators/support_decorators.js'
import { computed } from '../../src/decorators/index.js'
import { setupApp } from '../helpers.js'

class Detail extends Component {
  @computed()
  async detail() {
    return { screen: 'ok' as const, item: { name: 'Ada' } }
  }

  @computed()
  options() {
    return ['a', 'b']
  }

  async render() {
    return this.view.render('livewire/detail')
  }
}

const TEMPLATE = [
  '<div>',
  "@if(detail.screen === 'missing')",
  '  missing',
  "@elseif(detail.screen === 'failed')",
  '  failed',
  '@else',
  '  name:{{ detail.item.name }} count:{{ options.length }}',
  '@end',
  '</div>',
].join('\n')

test.group('Computed values in a rendered component', () => {
  test('a computed object is awaited in @if, @elseif and mustaches', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    const features = [...Livewire.FEATURES]
    cleanup(() => {
      Livewire.FEATURES = features
    })
    const livewire = new LivewireFactory(app).create()
    Livewire.FEATURES = [SupportDecorators]
    const edge = Edge.create({ cache: true }).use(edgePluginLivewire(app, livewire, '1.0.0'))
    edge.registerTemplate('livewire/detail', { template: TEMPLATE })
    const ctx = new HttpContextFactory().create()
    Object.defineProperty(ctx, 'view', {
      value: edge.createRenderer(),
      writable: true,
      configurable: true,
    })
    livewire.component('detail', Detail)

    const html = (await livewire.mount(ctx, 'detail'))!

    assert.include(html, 'name:Ada count:2')
    assert.notInclude(html, 'missing')
  })
})
