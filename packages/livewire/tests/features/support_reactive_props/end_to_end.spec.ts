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
import { CannotMutateReactivePropException } from '../../../src/features/support_reactive_props/cannot_mutate_reactive_prop_exception.js'

class E2EChildComponent extends Component {
  @reactive()
  count = 0

  async tryMutate() {
    this.count = 999
  }

  async render() {
    return `<div id="child">Child Count: ${this.count}</div>`
  }
}

class E2EParentComponent extends Component {
  count = 0

  async render() {
    const ctx = getLivewireContext()!.ctx
    const livewire = await this.app.container.make('livewire')
    const childHtml = await livewire.mount(
      ctx,
      'e2e-child',
      { count: this.count },
      { key: 'child' }
    )
    return `<div id="parent">Parent Count: ${this.count} - ${childHtml}</div>`
  }
}

test.group('SupportReactiveProps - End-to-End', () => {
  test('end-to-end flow: parent update syncs to child on bundled $commit', async ({ assert }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportDecorators)
    livewire.componentHook(SupportNestingComponents)
    livewire.componentHook(SupportReactiveProps)

    livewire.component('e2e-parent', E2EParentComponent)
    livewire.component('e2e-child', E2EChildComponent)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)
    await SupportReactiveProps.provide(app)

    const ctx = new HttpContextFactory().create()

    // 1. Initial mount of parent (count = 0)
    const parentHtml1 = await livewire.mount(ctx, 'e2e-parent', {}, { key: 'parent' })
    assert.isNotNull(parentHtml1)
    assert.include(parentHtml1!, 'Parent Count: 0')
    assert.include(parentHtml1!, 'Child Count: 0')

    const matches = [...parentHtml1!.matchAll(/wire:snapshot="([^"]+)"/g)]
    assert.lengthOf(matches, 2)

    const parentSnapshot = JSON.parse(matches[0][1].replace(/&quot;/g, '"'))
    const childSnapshot = JSON.parse(matches[1][1].replace(/&quot;/g, '"'))

    // 2. Parent action updates count to 5 & re-renders; child receives bundled $commit in same request
    const dataStore = new DataStore('shared-request-store')
    const componentContext = new ComponentContext({ getId: () => 'dummy' } as any)

    let updatedChildResult: any
    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        // Parent updates count to 5 (dispatches mount.stub for child with count = 5)
        await livewire.update(ctx, parentSnapshot, { count: 5 }, [])

        // Child handles bundled $commit in same HTTP request batch
        updatedChildResult = await livewire.update(ctx, childSnapshot, {}, [
          { method: '$commit', params: [] },
        ])
      }
    )

    const [updatedChildSnapshot, effects] = updatedChildResult
    assert.equal(updatedChildSnapshot.data.count, 5)
    assert.include(effects.html, 'Child Count: 5')
  })

  test('end-to-end flow: direct mutation attempt by child throws exception', async ({ assert }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportDecorators)
    livewire.componentHook(SupportNestingComponents)
    livewire.componentHook(SupportReactiveProps)

    livewire.component('e2e-parent', E2EParentComponent)
    livewire.component('e2e-child', E2EChildComponent)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)
    await SupportReactiveProps.provide(app)

    const ctx = new HttpContextFactory().create()

    const parentHtml = await livewire.mount(ctx, 'e2e-parent', {}, { key: 'parent' })
    const matches = [...parentHtml!.matchAll(/wire:snapshot="([^"]+)"/g)]
    const childSnapshot = JSON.parse(matches[1][1].replace(/&quot;/g, '"'))

    const dataStore = new DataStore('shared-request-store')
    const componentContext = new ComponentContext({ getId: () => 'dummy' } as any)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        await assert.rejects(
          () => livewire.update(ctx, childSnapshot, {}, [{ method: 'tryMutate', params: [] }]),
          CannotMutateReactivePropException
        )
      }
    )
  })
})
