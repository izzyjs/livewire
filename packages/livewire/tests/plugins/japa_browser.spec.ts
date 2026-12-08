import { test } from '@japa/runner'
import { getLivewireComponent } from '../../src/plugins/japa/browser/component.js'
import { livewirePageDecorator } from '../../src/plugins/japa/browser/page_decorator.js'
import { livewireBrowser } from '../../src/plugins/japa/browser.js'
import { loadBrowserClient } from '../../src/plugins/japa/browser/browser_client.js'

type ComponentRoot = { id: string; name?: string; snapshot?: string }

function mountedComponent(id: string, name: string): ComponentRoot {
  return {
    id,
    snapshot: JSON.stringify({ data: {}, memo: { id, name }, checksum: 'test-checksum' }),
  }
}

function fakePage(roots: ComponentRoot[]) {
  let waitedForInitialRender = false

  return {
    async waitForFunction(_callback: () => boolean) {
      waitedForInitialRender = true
    },
    locator(selector: string) {
      if (selector !== '[wire\\:id]') {
        throw new Error(`Unexpected locator selector: ${selector}`)
      }

      return {
        async count() {
          return roots.length
        },
        nth(index: number) {
          const root = roots[index]
          return {
            async getAttribute(attribute: 'wire:id' | 'wire:name' | 'wire:snapshot') {
              if (attribute === 'wire:id') return root.id
              if (attribute === 'wire:name') return root.name ?? null
              return root.snapshot ?? null
            },
          }
        },
      }
    },
    get waitedForInitialRender() {
      return waitedForInitialRender
    },
  }
}

test.group('Japa browser plugin', () => {
  test('resolves the route root component without a name', async ({ assert }) => {
    const page = fakePage([
      { id: 'page-root', name: 'dashboard' },
      { id: 'nested-counter', name: 'counter' },
    ])

    const component = await getLivewireComponent(page as never)

    assert.isTrue(page.waitedForInitialRender)
    assert.equal(component.id, 'page-root')
    assert.equal(component.name, 'dashboard')
  })

  test('waits for the initial Livewire render before resolving a component', async ({ assert }) => {
    const page = fakePage([{ id: 'one', name: 'counter' }])

    const component = await getLivewireComponent(page as never, 'counter')

    assert.isTrue(page.waitedForInitialRender)
    assert.equal(component.id, 'one')
    assert.equal(component.name, 'counter')
  })

  test('rejects ambiguous repeated component name with candidate ids', async ({ assert }) => {
    const page = fakePage([
      { id: 'one', name: 'counter' },
      { id: 'two', name: 'counter' },
    ])

    await assert.rejects(() => getLivewireComponent(page as never, 'counter'), /one, two/)
  })

  test('reports known candidates when a named component is missing', async ({ assert }) => {
    const page = fakePage([
      { id: 'page-root', name: 'dashboard' },
      { id: 'one', name: 'counter' },
    ])

    await assert.rejects(
      () => getLivewireComponent(page as never, 'profile'),
      /known candidates: dashboard \(page-root\), counter \(one\)/
    )
  })

  test('fails explicitly when browserClient was not configured first', async ({ assert }) => {
    let suiteCallback: ((suite: any) => void) | undefined
    const plugin = livewireBrowser()
    await plugin({
      runner: {
        onSuite(callback: (suite: any) => void) {
          suiteCallback = callback
        },
      },
    } as never)

    let testCallback: ((test: any) => void) | undefined
    suiteCallback?.({
      onGroup() {},
      onTest(callback: (test: any) => void) {
        testCallback = callback
      },
    })
    let setupCallback: ((test: any) => void) | undefined
    testCallback?.({
      setup(callback: (test: any) => void) {
        setupCallback = callback
      },
    })

    assert.throws(
      () => setupCallback?.({ context: {} }),
      /configure browserClient\(\) before livewireBrowser\(\)/
    )
  })

  test('reports a clear optional package import error and retains its cause', async ({
    assert,
  }) => {
    const importError = new Error('Cannot find package @japa/browser-client')

    try {
      await loadBrowserClient(async () => Promise.reject(importError))
      assert.fail('Expected the optional package import to fail')
    } catch (error) {
      assert.match(
        (error as Error).message,
        /Unable to load optional @japa\/browser-client\. Install @japa\/browser-client/
      )
      assert.equal((error as Error & { cause?: unknown }).cause, importError)
    }
  })

  test('resolves a repeated component name by its Livewire id', async ({ assert }) => {
    const page = fakePage([
      { id: 'one', name: 'counter' },
      { id: 'two', name: 'counter' },
    ])

    const component = await getLivewireComponent(page as never, 'counter', { id: 'two' })

    assert.equal(component.id, 'two')
  })

  test('decorates pages with a named component resolver', async ({ assert }) => {
    const page = fakePage([{ id: 'one', name: 'counter' }])

    livewirePageDecorator.page!(page as never, null as never, {} as never)
    const decoratedPage = page as unknown as {
      livewire(name: string): Promise<{ id: string; name: string }>
    }
    const component = await decoratedPage.livewire('counter')

    assert.equal(component.id, 'one')
    assert.equal(component.name, 'counter')
  })

  test('resolves normal Livewire mount markup through the page decorator', async ({ assert }) => {
    const page = fakePage([
      mountedComponent('page-root', 'dashboard'),
      mountedComponent('nested-counter', 'counter'),
    ])

    livewirePageDecorator.page!(page as never, null as never, {} as never)
    const decoratedPage = page as unknown as {
      livewire(): Promise<{ id: string; name: string }>
      livewire(name: string): Promise<{ id: string; name: string }>
    }

    const root = await decoratedPage.livewire()
    const counter = await decoratedPage.livewire('counter')

    assert.equal(root.id, 'page-root')
    assert.equal(root.name, 'dashboard')
    assert.equal(counter.id, 'nested-counter')
    assert.equal(counter.name, 'counter')
  })
})
