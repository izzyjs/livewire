/// <reference path="./japa_browser.type_shims.d.ts" />

import type {
  LivewireComponentBrowser,
  LivewireComponentName,
} from '../../src/plugins/japa/browser.js'
import type { Page } from 'playwright'

declare module '../../src/plugins/japa/browser.js' {
  interface LivewireComponents {
    counter: {
      props: { count: number }
      methods: { reset: [start: number] }
      events: { refreshed: { source: string } }
    }
    dashboard: {
      props: { title: string }
      methods: { refresh: [] }
      events: {}
    }
  }
}

declare const page: Page

type Equal<Left, Right> =
  (<T>() => T extends Left ? 1 : 2) extends <T>() => T extends Right ? 1 : 2 ? true : false
type Expect<Value extends true> = Value

async function acceptsOnlyTheComponentContract() {
  const rootComponent = await page.livewire()
  type RootComponentIsBroad = Expect<Equal<typeof rootComponent, LivewireComponentBrowser>>
  await rootComponent.call('any-server-method', { arbitrary: true })
  await rootComponent.set('any-property', 'any-value')
  await rootComponent.dispatch('any-event', { any: 'payload' })
  const unknownValue: unknown = await rootComponent.get('any-property')
  const rootId: string = rootComponent.id
  const rootName: string = rootComponent.name
  const counter = await page.livewire('counter')

  await counter.call('reset', 1)
  await counter.set('count', 2)
  await counter.dispatch('refreshed', { source: 'test' })
  const count: number = await counter.get('count')
  await counter.assertSet('count', count)

  // @ts-expect-error method is not public
  await counter.call('missing')
  // @ts-expect-error count is number
  await counter.set('count', 'two')
  // @ts-expect-error event payload is typed
  await counter.dispatch('refreshed', { source: 2 })

  void (null as unknown as RootComponentIsBroad)
  void unknownValue
  void rootId
  void rootName
}

void acceptsOnlyTheComponentContract
