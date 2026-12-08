import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../../src/component.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { store, getLivewireContext, DataStore, livewireContext } from '../../../src/store.js'
import ComponentContext from '../../../src/component_context.js'
import { setupApp } from '../../helpers.js'
import { EventBus } from '../../../src/event_bus.js'
import { SupportNestingComponents } from '../../../src/features/support_nesting_components/support_nesting_components.js'

let childMountCount = 0

class ChildComponent extends Component {
  async mount() {
    childMountCount++
  }
  async render() {
    return Promise.resolve('<div>child</div>')
  }
}

class ParentComponent extends Component {
  async render() {
    const ctx = getLivewireContext()!.ctx
    const livewire = await this.app.container.make('livewire')
    const childHtml = await livewire.mount(ctx, 'child-component', {}, { key: 'only-child' })
    return `<div>${childHtml}</div>`
  }
}

test.group('SupportNestingComponents', (group) => {
  group.each.setup(() => {
    childMountCount = 0
  })

  test('registers a mounted child under its parent', async ({ assert }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportNestingComponents)

    livewire.component('parent-registers', ParentComponent)
    livewire.component('child-component', ChildComponent)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)

    let capturedChildren: any = null
    eventBus.on(
      'mount',
      (component: Component, _params: any, _key: any, parent: Component | null) => {
        return async (html: string) => {
          if (component.getName() === 'child-component' && parent) {
            capturedChildren = store(parent).get('children')
          }
          return html
        }
      }
    )

    const ctx = new HttpContextFactory().create()
    await livewire.mount(ctx, 'parent-registers')

    assert.isNotNull(capturedChildren)
    assert.deepEqual(capturedChildren['only-child'], [
      'div',
      (capturedChildren['only-child'] as any)[1],
    ])
  })

  test('reuses a previously-rendered child instead of re-mounting it on a second parent render', async ({
    assert,
  }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportNestingComponents)

    livewire.component('parent-reuses', ParentComponent)
    livewire.component('child-component', ChildComponent)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)

    const ctx = new HttpContextFactory().create()
    const html1 = await livewire.mount(ctx, 'parent-reuses')
    assert.equal(childMountCount, 1)

    // Extract snapshot from first mount
    const snapshotMatch = html1!.match(/wire:snapshot="([^"]+)"/)
    assert.isNotNull(snapshotMatch)
    const snapshot = JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))

    // Trigger update on parent snapshot (which re-renders parent)
    await livewire.update(ctx, snapshot, {}, [])
    assert.equal(childMountCount, 1)
  })

  test("a child removed from the parent's render skips its own next render", async ({ assert }) => {
    const { app } = await setupApp()

    let showChild = true
    let childRenderCount = 0

    class DynamicChild extends Component {
      async render() {
        childRenderCount++
        return Promise.resolve('<div>child content</div>')
      }
    }

    class DynamicParent extends Component {
      async render() {
        const ctx = getLivewireContext()!.ctx
        const livewire = await this.app.container.make('livewire')
        let childHtml = ''
        if (showChild) {
          childHtml = (await livewire.mount(ctx, 'dynamic-child', {}, { key: 'dynamic-key' })) || ''
        }
        return `<div>${childHtml}</div>`
      }
    }

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportNestingComponents)

    livewire.component('dynamic-parent', DynamicParent)
    livewire.component('dynamic-child', DynamicChild)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)

    const ctx = new HttpContextFactory().create()

    // Pass 1: Parent renders WITH child
    const parentHtml1 = await livewire.mount(ctx, 'dynamic-parent')
    assert.equal(childRenderCount, 1)

    // Capture child ID from HTML (second wire:id in output)
    const allIds = Array.from(parentHtml1!.matchAll(/wire:id="([^"]+)"/g), (m) => m[1])
    assert.lengthOf(allIds, 2)
    const childId = allIds[1]

    // Create a snapshot for the child component so we can hydrate it later
    const childSnapshot: any = {
      data: {},
      memo: {
        id: childId,
        name: 'dynamic-child',
        path: '',
        method: 'GET',
        children: {},
        scripts: [],
        assets: [],
        errors: {},
        locale: 'en',
      },
    }
    childSnapshot.checksum = (livewire as any).checksum.generate(childSnapshot)

    // Pass 2 & 3 in same request context: Parent re-renders WITHOUT child, then child hydrates
    showChild = false
    const parentSnapshotMatch = parentHtml1!.match(/wire:snapshot="([^"]+)"/)
    const parentSnapshot = JSON.parse(parentSnapshotMatch![1].replace(/&quot;/g, '"'))

    const dataStore = new DataStore('shared-request-store')
    const componentContext = new ComponentContext({ getId: () => 'dummy' } as any)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        await livewire.update(ctx, parentSnapshot, {}, [])
        await livewire.update(ctx, childSnapshot, {}, [])
      }
    )

    assert.equal(childRenderCount, 1)
  })

  test('a hijacked (unchanged) child mount fires mount.stub with its slots', async ({ assert }) => {
    const { app } = await setupApp()

    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire', () => livewire)
    livewire.componentHook(SupportNestingComponents)

    class ParentWithSlotsProbe extends Component {
      async render() {
        const ctx = getLivewireContext()!.ctx
        const livewireInstance = await this.app.container.make('livewire')
        const childHtml = await livewireInstance.mount(
          ctx,
          'child-component',
          {},
          { key: 'only-child' },
          { default: 'Passed slot' }
        )
        return `<div>${childHtml}</div>`
      }
    }

    livewire.component('parent-with-slots-probe', ParentWithSlotsProbe)
    livewire.component('child-component', ChildComponent)

    const eventBus = new EventBus()
    app.container.singleton(EventBus, () => eventBus)
    await SupportNestingComponents.provide(app)

    let capturedStubArgs: any[] | null = null
    eventBus.on('mount.stub', (...args: any[]) => {
      capturedStubArgs = args
    })

    const ctx = new HttpContextFactory().create()
    const html1 = await livewire.mount(ctx, 'parent-with-slots-probe')
    const snapshotMatch = html1!.match(/wire:snapshot="([^"]+)"/)
    const snapshot = JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))

    // Second pass: child render is hijacked
    await livewire.update(ctx, snapshot, {}, [])

    assert.isNotNull(capturedStubArgs)
    assert.equal(capturedStubArgs![0], 'div')
    assert.equal(capturedStubArgs![4], 'only-child')
    assert.deepEqual(capturedStubArgs![5], { default: 'Passed slot' })
  })
})
