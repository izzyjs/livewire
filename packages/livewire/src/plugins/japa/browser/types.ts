import type { Page } from 'playwright'
import type { LivewireComponents } from '../browser.js'

export type LivewireComponentName = keyof LivewireComponents & string

export declare const livewireComponentBrand: unique symbol

export type LivewireRouteUrl<C extends LivewireComponentName> = string & {
  readonly [livewireComponentBrand]: C
}

export type LivewirePage<C extends LivewireComponentName> = Page & {
  readonly [livewireComponentBrand]?: C
}

export type LivewireContract<C extends string> = C extends LivewireComponentName
  ? LivewireComponents[C]
  : {
      props: Record<string, unknown>
      methods: Record<string, readonly unknown[]>
      events: Record<string, unknown>
    }

export interface LivewireComponentBrowser<C extends string = string> {
  readonly [livewireComponentBrand]?: C
  readonly id: string
  readonly name: C
  call<M extends keyof LivewireContract<C>['methods'] & string>(
    method: M,
    ...args: LivewireContract<C>['methods'][M] extends readonly unknown[]
      ? LivewireContract<C>['methods'][M]
      : never
  ): Promise<unknown>
  set<P extends keyof LivewireContract<C>['props'] & string>(
    property: P,
    value: LivewireContract<C>['props'][P]
  ): Promise<void>
  dispatch<E extends keyof LivewireContract<C>['events'] & string>(
    event: E,
    payload: LivewireContract<C>['events'][E]
  ): Promise<void>
  refresh(): Promise<void>
  get<P extends keyof LivewireContract<C>['props'] & string>(
    property: P
  ): Promise<LivewireContract<C>['props'][P]>
  assertSet<P extends keyof LivewireContract<C>['props'] & string>(
    property: P,
    value: LivewireContract<C>['props'][P]
  ): Promise<this>
  assertNotSet<P extends keyof LivewireContract<C>['props'] & string>(
    property: P,
    value: LivewireContract<C>['props'][P]
  ): Promise<this>
  assertSee(value: string): Promise<this>
  assertDontSee(value: string): Promise<this>
  assertDispatched<E extends keyof LivewireContract<C>['events'] & string>(
    event: E,
    payload?: LivewireContract<C>['events'][E]
  ): Promise<this>
  assertHasError(key?: string): Promise<this>
  assertNoErrors(): Promise<this>
  assertLoading(): Promise<this>
  assertNotLoading(): Promise<this>
}

declare module 'playwright' {
  interface Page {
    livewire(): Promise<LivewireComponentBrowser<string>>
    livewire<C extends LivewireComponentName>(
      name: C,
      options?: { id?: string }
    ): Promise<LivewireComponentBrowser<C>>
  }
}
