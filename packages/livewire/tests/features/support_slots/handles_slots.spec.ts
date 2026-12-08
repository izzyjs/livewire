import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import { setupApp } from '../../helpers.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

class SlotTestComponent extends Component {
  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('HandlesSlots (composed into Component)', () => {
  test('withSlots() stores slots readable via getSlots()', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new SlotTestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })

    component.withSlots({ footer: 'Footer content' }, null)

    const slots = component.getSlots()
    assert.lengthOf(slots, 1)
    assert.equal(slots[0].getName(), 'footer')
    assert.equal((slots[0] as any).content, 'Footer content')
  })

  test('withSlots() records the parent id when a parent is passed', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new SlotTestComponent({ ctx, app, router, id: 'comp-1', name: 'test' })
    const parent = new SlotTestComponent({ ctx, app, router, id: 'parent-1', name: 'parent' })

    component.withSlots({ default: 'x' }, parent)

    assert.equal(component.getSlots()[0].getParentId(), 'parent-1')
  })

  test('withChildSlots() records skipped-child slots for the PARENT to report', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const parent = new SlotTestComponent({ ctx, app, router, id: 'parent-1', name: 'parent' })

    parent.withChildSlots({ footer: 'Footer for hijacked child' }, 'child-1')

    const recorded = parent.getSlotsForSkippedChildRenders()
    assert.lengthOf(recorded, 1)
    assert.isString(recorded[0])
  })
})
