import type { Locator, Page } from 'playwright'
import type {
  LivewireComponentBrowser,
  LivewireComponentName,
  LivewireContract,
  livewireComponentBrand,
} from './types.js'
import {
  assertDontSee,
  assertEqual,
  assertHasError,
  assertNoErrors,
  assertNotEqual,
  assertSee,
  getComponentErrors,
  getComponentState,
  isLoading,
  performAction,
  waitForDispatchedEvent,
} from './assertions.js'

declare const window: {
  Livewire?: { initialRenderIsFinished?: boolean }
}

export type LivewireComponentOptions = { id?: string }

type ResolvedComponent = {
  id: string
  name: string
  root: Locator
}

export class BrowserLivewireComponent<C extends string> implements LivewireComponentBrowser<C> {
  declare readonly [livewireComponentBrand]?: C

  constructor(
    readonly page: Page,
    readonly root: Locator,
    readonly id: string,
    readonly name: C
  ) {}

  async call<M extends keyof LivewireContract<C>['methods'] & string>(
    method: M,
    ...args: LivewireContract<C>['methods'][M] extends readonly unknown[]
      ? LivewireContract<C>['methods'][M]
      : never
  ): Promise<unknown> {
    return performAction(this.page, this.id, 'call', [method, ...args])
  }

  async set<P extends keyof LivewireContract<C>['props'] & string>(
    property: P,
    value: LivewireContract<C>['props'][P]
  ): Promise<void> {
    await performAction(this.page, this.id, 'set', [property, value])
  }

  async dispatch<E extends keyof LivewireContract<C>['events'] & string>(
    event: E,
    payload: LivewireContract<C>['events'][E]
  ): Promise<void> {
    await performAction(this.page, this.id, 'dispatch', [event, payload])
  }

  async refresh(): Promise<void> {
    await performAction(this.page, this.id, 'refresh', [])
  }

  async get<P extends keyof LivewireContract<C>['props'] & string>(
    property: P
  ): Promise<LivewireContract<C>['props'][P]> {
    return getComponentState(this.page, this.id, property) as Promise<
      LivewireContract<C>['props'][P]
    >
  }

  async assertSet<P extends keyof LivewireContract<C>['props'] & string>(
    property: P,
    value: LivewireContract<C>['props'][P]
  ): Promise<this> {
    assertEqual(
      await this.get(property),
      value,
      `Property "${property}" does not match expected value`
    )
    return this
  }

  async assertNotSet<P extends keyof LivewireContract<C>['props'] & string>(
    property: P,
    value: LivewireContract<C>['props'][P]
  ): Promise<this> {
    assertNotEqual(
      await this.get(property),
      value,
      `Property "${property}" should not match expected value`
    )
    return this
  }

  async assertSee(value: string): Promise<this> {
    await assertSee(this.root, value)
    return this
  }

  async assertDontSee(value: string): Promise<this> {
    await assertDontSee(this.root, value)
    return this
  }

  async assertDispatched<E extends keyof LivewireContract<C>['events'] & string>(
    event: E,
    payload?: LivewireContract<C>['events'][E]
  ): Promise<this> {
    await waitForDispatchedEvent(this.page, this.id, event, payload)
    return this
  }

  async assertHasError(key?: string): Promise<this> {
    assertHasError(await getComponentErrors(this.page, this.id), key)
    return this
  }

  async assertNoErrors(): Promise<this> {
    assertNoErrors(await getComponentErrors(this.page, this.id))
    return this
  }

  async assertLoading(): Promise<this> {
    if (!(await isLoading(this.root))) throw new Error('Component is not loading')
    return this
  }

  async assertNotLoading(): Promise<this> {
    if (await isLoading(this.root)) throw new Error('Component is loading')
    return this
  }
}

export function getLivewireComponent(page: Page): Promise<BrowserLivewireComponent<string>>
export function getLivewireComponent<C extends LivewireComponentName>(
  page: Page,
  name: C,
  options?: LivewireComponentOptions
): Promise<BrowserLivewireComponent<C>>
export function getLivewireComponent(
  page: Page,
  name: string,
  options?: LivewireComponentOptions
): Promise<BrowserLivewireComponent<LivewireComponentName>>
export async function getLivewireComponent(
  page: Page,
  name?: string,
  options: LivewireComponentOptions = {}
): Promise<BrowserLivewireComponent<string>> {
  await page.waitForFunction(() => window.Livewire?.initialRenderIsFinished === true)

  const component = await resolveComponent(page, name, options)
  return new BrowserLivewireComponent(
    page,
    component.root,
    component.id,
    component.name as LivewireComponentName
  )
}

async function resolveComponent(
  page: Page,
  name: string | undefined,
  options: LivewireComponentOptions
): Promise<ResolvedComponent> {
  const roots = page.locator('[wire\\:id]')
  if (name === undefined) {
    const root = roots.nth(0)
    const id = await root.getAttribute('wire:id')
    const rootName = await resolveComponentName(root)

    if (id === null || rootName === null) {
      throw new Error('Unable to find Livewire root component')
    }

    return { root, id, name: rootName }
  }

  const components = await Promise.all(
    Array.from({ length: await roots.count() }, async (_, index) => {
      const root = roots.nth(index)
      return {
        root,
        id: await root.getAttribute('wire:id'),
        name: await resolveComponentName(root),
      }
    })
  )
  const matches = components.filter(
    (component): component is ResolvedComponent =>
      component.id !== null &&
      component.name !== null &&
      component.name === name &&
      (options.id === undefined || component.id === options.id)
  )

  if (matches.length === 1) {
    return matches[0]
  }

  const target = [name, options.id && `id ${options.id}`].filter(Boolean).join(' with ')
  if (matches.length === 0) {
    const candidates = components
      .filter(
        (component): component is ResolvedComponent =>
          component.id !== null && component.name !== null
      )
      .map((component) => `${component.name} (${component.id})`)
      .join(', ')
    throw new Error(
      `Unable to find Livewire component${target ? ` ${target}` : ''}; known candidates: ${candidates || 'none'}`
    )
  }

  throw new Error(
    `Livewire component${target ? ` ${target}` : ''} is ambiguous; candidate ids: ${matches
      .map((component) => component.id)
      .join(', ')}`
  )
}

async function resolveComponentName(root: Locator): Promise<string | null> {
  const snapshot = await root.getAttribute('wire:snapshot')

  if (snapshot !== null) {
    try {
      const parsed: unknown = JSON.parse(snapshot)
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'memo' in parsed &&
        typeof parsed.memo === 'object' &&
        parsed.memo !== null &&
        'name' in parsed.memo &&
        typeof parsed.memo.name === 'string'
      ) {
        return parsed.memo.name
      }
    } catch {
      // A malformed snapshot is not a resolvable component identity.
    }
  }

  // Nested mount stubs may not carry a snapshot yet, but retain wire:name.
  return root.getAttribute('wire:name')
}
