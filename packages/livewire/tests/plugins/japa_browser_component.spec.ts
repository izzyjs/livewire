import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import { chromium } from 'playwright'
import { BrowserLivewireComponent } from '../../src/plugins/japa/browser/component.js'

type RuntimeComponent = {
  call(method: string, ...args: unknown[]): Promise<unknown>
  set(property: string, value: unknown): Promise<void>
  dispatch(event: string, payload: unknown): Promise<void>
  refresh(): Promise<void>
  get(property: string): Promise<unknown>
  assertSet(property: string, value: unknown): Promise<RuntimeComponent>
  assertNotSet(property: string, value: unknown): Promise<RuntimeComponent>
  assertSee(value: string): Promise<RuntimeComponent>
  assertDontSee(value: string): Promise<RuntimeComponent>
  assertDispatched(event: string, payload?: unknown): Promise<RuntimeComponent>
  assertHasError(key?: string): Promise<RuntimeComponent>
  assertNoErrors(): Promise<RuntimeComponent>
  assertLoading(): Promise<RuntimeComponent>
  assertNotLoading(): Promise<RuntimeComponent>
}

type ClientWire = {
  $on(event: string, callback: () => void): unknown
  $dispatch(event: string, payload: unknown): void
}

type ClientLivewire = {
  start(): void
  find(id: string): ClientWire
}

function fakeLivewirePage(
  options: {
    state?: Record<string, unknown>
    errors?: Record<string, unknown>
    text?: string
    loading?: boolean
    timerDelay?: number
    actionError?: Error
  } = {}
) {
  const calls: unknown[][] = []
  let commitHook:
    | ((commit: { component: { id: string }; succeed: (callback: () => void) => void }) => void)
    | undefined
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  const state = { count: 0, ...options.state }

  const finishCommit = () => {
    calls.push(['commit', 'other'])
    commitHook?.({
      component: { id: 'other' },
      succeed: (callback) => callback(),
    })
    calls.push(['commit', 'counter'])
    commitHook?.({
      component: { id: 'counter' },
      succeed: (callback) => callback(),
    })
  }

  const wire = {
    async $call(method: string, ...args: unknown[]) {
      calls.push(['$call', 'counter', method, args])
      if (options.actionError) throw options.actionError
      finishCommit()
    },
    async $set(property: string, value: unknown) {
      calls.push(['$set', 'counter', property, value])
      state[property] = value
      finishCommit()
    },
    $dispatch(event: string, payload: unknown) {
      calls.push(['$dispatch', 'counter', event, payload])
      finishCommit()
    },
    async $refresh() {
      calls.push(['$refresh', 'counter'])
      finishCommit()
    },
    $get(property: string) {
      calls.push(['$get', 'counter', property])
      return state[property]
    },
    get $errors() {
      calls.push(['$errors', 'counter'])
      return { messages: () => options.errors ?? {} }
    },
    $on(event: string, callback: (payload: unknown) => void) {
      calls.push(['$on', 'counter', event])
      const eventListeners = listeners.get(event) ?? new Set()
      eventListeners.add(callback)
      listeners.set(event, eventListeners)
      return () => {
        calls.push(['$off', 'counter', event])
        eventListeners.delete(callback)
      }
    },
  }

  const root = {
    async getAttribute(attribute: string) {
      return attribute === 'wire:loading' && options.loading ? '' : null
    },
    async isVisible() {
      return true
    },
    getByText(value: string) {
      return {
        async count() {
          return options.text?.includes(value) ? 1 : 0
        },
      }
    },
    locator(selector: string) {
      if (selector !== '[wire\\:loading]')
        throw new Error(`Unexpected locator selector: ${selector}`)
      return {
        async count() {
          return options.loading ? 1 : 0
        },
        nth() {
          return {
            async isVisible() {
              return options.loading ?? false
            },
          }
        },
      }
    },
  }

  const livewire = {
    find(id: string) {
      calls.push(['find', id])
      return wire
    },
    hook(name: string, callback: typeof commitHook) {
      calls.push(['hook', name])
      commitHook = callback
      return () => {
        calls.push(['unhook', name])
        commitHook = undefined
      }
    },
  }

  return {
    calls,
    root,
    emit(event: string, payload: unknown) {
      listeners.get(event)?.forEach((listener) => listener(payload))
    },
    async evaluate<T, Arg>(callback: (arg: Arg) => T, argument: Arg): Promise<Awaited<T>> {
      calls.push(['evaluate', callback.toString()])
      const browserGlobal = globalThis as unknown as { window?: unknown }
      const previousWindow = browserGlobal.window
      const previousSetTimeout = globalThis.setTimeout
      browserGlobal.window = { Livewire: livewire }
      if (options.timerDelay !== undefined) {
        globalThis.setTimeout = ((fn, _timeout, ...args) =>
          previousSetTimeout(fn, options.timerDelay, ...args)) as typeof setTimeout
      }

      try {
        return await callback(argument)
      } finally {
        browserGlobal.window = previousWindow
        globalThis.setTimeout = previousSetTimeout
      }
    },
  }
}

function browserComponent(page: ReturnType<typeof fakeLivewirePage>): RuntimeComponent {
  return new BrowserLivewireComponent(
    page as never,
    page.root as never,
    'counter',
    'counter' as never
  ) as unknown as RuntimeComponent
}

test('client $wire.$on returns a listener cleanup function', async ({ assert }) => {
  let browser: import('playwright').Browser
  try {
    browser = await chromium.launch({ headless: true })
  } catch {
    return
  }

  try {
    const page = await browser.newPage()
    await page.addInitScript(() => {
      ;(globalThis as unknown as { livewireScriptConfig: object }).livewireScriptConfig = {}
    })
    await page.setContent(
      '<div wire:id="counter" wire:snapshot="{&quot;data&quot;:{},&quot;memo&quot;:{&quot;name&quot;:&quot;counter&quot;}}" wire:effects="{}"></div>'
    )
    await page.addScriptTag({
      path: fileURLToPath(new URL('../../assets/livewire.js', import.meta.url)),
    })

    const result = await page.evaluate(() => {
      const livewire = (globalThis as unknown as { Livewire: ClientLivewire }).Livewire
      livewire.start()

      let calls = 0
      const wire = livewire.find('counter')
      const remove = wire.$on('saved', () => calls++)
      wire.$dispatch('saved', { id: 1 })
      if (typeof remove === 'function') remove()
      wire.$dispatch('saved', { id: 2 })

      return { calls, removeType: typeof remove }
    })

    assert.equal(result.removeType, 'function')
    assert.equal(result.calls, 1)
  } finally {
    await browser.close()
  }
}).timeout(15_000)

test('waits for the matching component commit after call before reading state', async ({
  assert,
}) => {
  const page = fakeLivewirePage()
  const component = browserComponent(page)

  await component.call('increment')

  assert.containSubset(page.calls, [
    ['find', 'counter'],
    ['hook', 'commit'],
    ['$call', 'counter', 'increment', []],
    ['unhook', 'commit'],
  ])
  assert.isBelow(
    page.calls.findIndex(([type]) => type === 'hook'),
    page.calls.findIndex(([type]) => type === '$call')
  )
  assert.deepEqual(
    page.calls.filter(([type]) => type === 'commit'),
    [
      ['commit', 'other'],
      ['commit', 'counter'],
    ]
  )
  assert.isTrue(
    page.calls.some(([type, source]) => type === 'evaluate' && String(source).includes('$call'))
  )
})

test('evaluates Livewire actions and reads component state by id', async ({ assert }) => {
  const page = fakeLivewirePage()
  const component = browserComponent(page)

  await component.set('count', 2)
  await component.dispatch('saved', { id: 1 })
  await component.refresh()
  assert.equal(await component.get('count'), 2)

  assert.containSubset(page.calls, [
    ['$set', 'counter', 'count', 2],
    ['$dispatch', 'counter', 'saved', { id: 1 }],
    ['$refresh', 'counter'],
    ['$get', 'counter', 'count'],
  ])
  assert.isTrue(
    page.calls.some(([type, source]) => type === 'evaluate' && String(source).includes('$set'))
  )
  assert.isTrue(
    page.calls.some(([type, source]) => type === 'evaluate' && String(source).includes('$dispatch'))
  )
  assert.isTrue(
    page.calls.some(([type, source]) => type === 'evaluate' && String(source).includes('$refresh'))
  )
})

test('reports action and selector context while retaining the server error cause', async ({
  assert,
}) => {
  const serverError = new Error('Server exploded')
  const page = fakeLivewirePage({ actionError: serverError })
  const component = browserComponent(page)

  try {
    await component.call('save', { draft: true })
    assert.fail('Expected Livewire action to fail')
  } catch (error) {
    assert.match((error as Error).message, /call\("save"\)/)
    assert.match((error as Error).message, /\[wire:id="counter"\]/)
    assert.equal((error as Error & { cause?: unknown }).cause, serverError)
  }
})

test('asserts state, rendered text, errors, and loading within the component root', async ({
  assert,
}) => {
  const page = fakeLivewirePage({
    state: { count: 2 },
    errors: { count: ['must be positive'] },
    text: 'Count: 2',
    loading: true,
  })
  const component = browserComponent(page)

  await component.assertSet('count', 2)
  await component.assertNotSet('count', 0)
  await component.assertSee('Count: 2')
  await component.assertDontSee('Missing')
  await component.assertHasError('count')
  await component.assertLoading()

  assert.containSubset(page.calls, [
    ['$get', 'counter', 'count'],
    ['$errors', 'counter'],
  ])
})

test('waits for a component event and removes its temporary listener', async ({ assert }) => {
  const page = fakeLivewirePage()
  const component = browserComponent(page)

  const dispatched = component.assertDispatched('saved', { id: 1 })
  page.emit('saved', { id: 1 })
  await dispatched

  assert.containSubset(page.calls, [
    ['$on', 'counter', 'saved'],
    ['$off', 'counter', 'saved'],
  ])
})

test('removes the temporary event listener when the assertion times out', async ({ assert }) => {
  const page = fakeLivewirePage({ timerDelay: 1 })
  const component = browserComponent(page)

  await assert.rejects(() => component.assertDispatched('saved'), /Timed out waiting/)

  assert.containSubset(page.calls, [
    ['$on', 'counter', 'saved'],
    ['$off', 'counter', 'saved'],
  ])
})

test('matches dispatched object payloads regardless of property insertion order', async () => {
  const page = fakeLivewirePage()
  const component = browserComponent(page)

  const dispatched = component.assertDispatched('saved', {
    id: 1,
    metadata: { source: 'editor', version: 2 },
  })
  page.emit('saved', {
    metadata: { version: 2, source: 'editor' },
    id: 1,
  })

  await dispatched
})

test('reports absent errors and loading states', async () => {
  const page = fakeLivewirePage({ state: { count: 2 }, text: 'Count: 2' })
  const component = browserComponent(page)

  await component.assertNoErrors()
  await component.assertNotLoading()
})
