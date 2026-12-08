import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { SupportSlots } from '../../../src/features/support_slots/support_slots.js'
import { setupApp } from '../../helpers.js'
import { EventBus } from '../../../src/event_bus.js'
import { SupportNestingComponents } from '../../../src/features/support_nesting_components/support_nesting_components.js'
import { getLivewireContext } from '../../../src/store.js'

class SlotRenderProbe extends Component {
  async render() {
    return Promise.resolve('<div>{{ slots.get("footer").toHtml() }}</div>')
  }
}

test.group('SupportSlots', () => {
  test('render() shares slot/slots view variables', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.componentHook(SupportSlots)
    livewire.component('slot-render-probe', SlotRenderProbe)

    const ctx = new HttpContextFactory().create()
    const html = await livewire.mount(ctx, 'slot-render-probe', {}, {}, { footer: 'Footer!' })

    assert.include(html, 'Footer!')
  })

  test('dehydrate() reports slotFragments for skipped-child slots', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportNestingComponents)
    livewire.componentHook(SupportSlots)

    class ChildProbe extends Component {
      async render() {
        return Promise.resolve('<div>child content</div>')
      }
    }

    class ParentProbe extends Component {
      async render() {
        const ctx = getLivewireContext()!.ctx
        const livewireInstance = await this.app.container.make('livewire')
        const childHtml = await livewireInstance.mount(
          ctx,
          'child-probe',
          {},
          { key: 'child-key' },
          { footer: 'Child Footer Content' }
        )
        return `<div>${childHtml}</div>`
      }
    }

    livewire.component('parent-probe', ParentProbe)
    livewire.component('child-probe', ChildProbe)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)
    await SupportSlots.provide(app)

    const ctx = new HttpContextFactory().create()
    const html1 = await livewire.mount(ctx, 'parent-probe')
    const snapshotMatch = html1!.match(/wire:snapshot="([^"]+)"/)
    const snapshot = JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))

    // Second pass: child render is hijacked and SupportSlots dehydrates parent's skipped child slots
    const [, effects] = await livewire.update(ctx, snapshot, {}, [])

    assert.property(effects, 'slotFragments')
    assert.lengthOf(effects.slotFragments, 1)
    assert.include(effects.slotFragments[0], 'mode=skip')
    assert.include(effects.slotFragments[0], 'name=footer')
  })
})
