export type {
  LivewireComponentBrowser,
  LivewireComponentName,
  LivewirePage,
  LivewireRouteUrl,
} from './browser/types.js'

import type { PluginFn } from '@japa/runner/types'
import { livewirePageDecorator } from './browser/page_decorator.js'
import { loadBrowserClient } from './browser/browser_client.js'

/** Component contracts augmented by generated `.adonisjs/livewire` declarations. */
export interface LivewireComponents {}

/** Route contracts retained for generated declaration compatibility. */
export interface LivewireRoutes {}

type JapaBrowserTest = {
  context: Record<string, unknown>
  setup(callback: (test: JapaBrowserTest) => void): unknown
}

type JapaBrowserGroup = {
  each: { setup(callback: (test: JapaBrowserTest) => void): unknown }
}

type JapaBrowserSuite = {
  onGroup(callback: (group: JapaBrowserGroup) => void): unknown
  onTest(callback: (test: JapaBrowserTest) => void): unknown
}

export { BrowserLivewireComponent, getLivewireComponent } from './browser/component.js'

/**
 * Adds `page.livewire()` to pages created by Japa's browser client.
 */
export function livewireBrowser(): PluginFn {
  return async (japa) => {
    const { decoratorsCollection } = await loadBrowserClient()
    decoratorsCollection.register(livewirePageDecorator)

    const assertBrowserContext = (test: { context: Record<string, unknown> }) => {
      if (!('browserContext' in test.context) || !('visit' in test.context)) {
        throw new Error(
          'Install @japa/browser-client and configure browserClient() before livewireBrowser() in the Japa plugins array'
        )
      }
    }

    const runner = (
      japa as unknown as {
        runner: { onSuite(callback: (suite: JapaBrowserSuite) => void): unknown }
      }
    ).runner
    runner.onSuite((suite) => {
      suite.onGroup((group) => group.each.setup(assertBrowserContext))
      suite.onTest((test) => test.setup(assertBrowserContext))
    })
  }
}
