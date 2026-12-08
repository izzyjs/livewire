import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import { setupApp } from '../../helpers.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { LivewireFactory } from '../../../factories/livewire_factory.js'

test.group('RequestHandler.mount() params partitioning', () => {
  test('partitions params into props vs htmlAttributes while excluding @event and wire: attrs', async ({
    assert,
    cleanup,
  }) => {
    let capturedProps: any = null
    let capturedHtmlAttrs: any = null

    class MountTestComponent extends Component {
      count: number = 0

      async render() {
        capturedProps = { count: this.count }
        capturedHtmlAttrs = this.getHtmlAttributes()
        return Promise.resolve('<div></div>')
      }
    }

    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const livewire = new LivewireFactory(app).create()
    livewire.component('mount-test-comp', MountTestComponent)

    const ctx = new HttpContextFactory().create()
    await livewire.mount(ctx, 'mount-test-comp', {
      'count': 5,
      'class': 'border-b',
      'id': 'card-1',
      '@click': 'doSomething',
      'wire:model': 'title',
    })

    assert.equal(capturedProps.count, 5)
    assert.deepEqual(capturedHtmlAttrs, { class: 'border-b', id: 'card-1' })
  })
})
