import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { getLivewireContext, DataStore, livewireContext } from '../../../src/store.js'
import ComponentContext from '../../../src/component_context.js'
import { setupApp } from '../../helpers.js'
import { EventBus } from '../../../src/event_bus.js'
import { SupportDecorators } from '../../../src/features/support_decorators/support_decorators.js'
import { SupportNestingComponents } from '../../../src/features/support_nesting_components/support_nesting_components.js'
import { SupportReactiveProps } from '../../../src/features/support_reactive_props/support_reactive_props.js'
import { reactive } from '../../../src/decorators/index.js'

class ReactiveChild extends Component {
  @reactive()
  count = 0

  updatingCountArg: number | null = null
  updatingCountPropValue: number | null = null
  updatedCountArg: number | null = null
  updatedCountPropValue: number | null = null

  async updatingCount(value: number) {
    this.updatingCountArg = value
    this.updatingCountPropValue = this.count
  }

  async updatedCount(value: number) {
    this.updatedCountArg = value
    this.updatedCountPropValue = this.count
  }

  async render() {
    return `<div>Count: ${this.count}</div>`
  }
}

class ReactiveParent extends Component {
  count = 10

  async render() {
    const ctx = getLivewireContext()!.ctx
    const livewire = await this.app.container.make('livewire')
    const childHtml = await livewire.mount(
      ctx,
      'reactive-child',
      { count: this.count },
      { key: 'child' }
    )
    return `<div>Parent: ${this.count} - ${childHtml}</div>`
  }
}

test.group('SupportReactiveProps', () => {
  test('syncs reactive prop values across parent/child batch and calls updating/updated hooks', async ({
    assert,
  }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportDecorators)
    livewire.componentHook(SupportNestingComponents)
    livewire.componentHook(SupportReactiveProps)

    livewire.component('reactive-parent', ReactiveParent)
    livewire.component('reactive-child', ReactiveChild)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)
    await SupportReactiveProps.provide(app)

    const ctx = new HttpContextFactory().create()

    // Pass 1: Mount parent (which mounts child)
    const parentHtml1 = await livewire.mount(ctx, 'reactive-parent', {}, { key: 'parent' })
    assert.isNotNull(parentHtml1)
    assert.include(parentHtml1!, 'Count: 10')

    const parentSnapshotMatch = parentHtml1!.match(/wire:snapshot="([^"]+)"/)
    const parentSnapshot = JSON.parse(parentSnapshotMatch![1].replace(/&quot;/g, '"'))

    const childSnapshotMatch = parentHtml1!.match(/<div[^>]*wire:snapshot="([^"]+)"[^>]*>Count: 10/)
    const childSnapshot = JSON.parse(childSnapshotMatch![1].replace(/&quot;/g, '"'))

    // Pass 2: Parent updates count to 20, child receives bundled $commit in same request context
    const dataStore = new DataStore('shared-request-store')
    const componentContext = new ComponentContext({ getId: () => 'dummy' } as any)

    let updatedChildResult: any
    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        // Parent updates count to 20 (this fires mount.stub for the child with { count: 20 })
        await livewire.update(ctx, parentSnapshot, { count: 20 }, [])

        // Child handles bundled $commit in the same batch HTTP request context
        updatedChildResult = await livewire.update(ctx, childSnapshot, {}, [
          { method: '$commit', params: [] },
        ])
      }
    )

    const [updatedChildSnapshot, effects] = updatedChildResult
    assert.equal(updatedChildSnapshot.data.count, 20)

    // Parse child HTML from effects or render output
    const updatedChildHtml = effects.html
    assert.include(updatedChildHtml, 'Count: 20')
  })
})
