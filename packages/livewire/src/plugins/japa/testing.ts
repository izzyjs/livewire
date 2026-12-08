import type { PluginFn } from '@japa/runner/types'
import type { ApplicationService } from '@adonisjs/core/types'
import { TestContext } from '@japa/runner/core'
import type Livewire from '../../livewire.js'

/**
 * Japa plugin to add Livewire component testing support
 *
 * This plugin exposes the real `Livewire` singleton instance as a `livewire`
 * testing helper in the test context, allowing direct component testing
 * similar to PHP Livewire's `Livewire::test()`.
 *
 * @example
 * ```ts
 * // tests/bootstrap.ts
 * import { livewireTesting } from 'adonisjs-livewire/plugins/japa/testing'
 *
 * export const plugins: Config['plugins'] = [
 *   livewireTesting(app),
 * ]
 * ```
 *
 * @example
 * ```ts
 * // tests/unit/counter.spec.ts
 * import Counter from '#livewire/counter'
 *
 * test('can increment count', async ({ livewire }) => {
 *   await livewire
 *     .test(Counter, {})
 *     .call('increment')
 *     .assertSet('count', 1)
 * })
 * ```
 */
export function livewireTesting(app: ApplicationService): PluginFn {
  return async function () {
    let livewire: Livewire | undefined
    let resolutionError: unknown

    try {
      livewire = await app.container.make('livewire')
    } catch (error) {
      // Resolution can fail for two very different reasons: (1) the "livewire"
      // binding was never registered on this app (e.g. specs that don't need
      // `context.livewire` and never registered the provider) — this is the
      // expected, harmless case — or (2) a genuine bug surfaced while resolving
      // it (LivewireProvider.boot() reads livewire.js from disk, resolves
      // "app"/"router", imports modules — any of that can throw for real
      // reasons). Don't crash plugin registration for every test file either
      // way; defer to actual `context.livewire` access below, but keep the
      // original error so case (2) isn't misreported as case (1).
      resolutionError = error
    }

    TestContext.getter(
      'livewire',
      function () {
        if (!livewire) {
          const isMissingBinding =
            resolutionError instanceof Error &&
            /Cannot resolve binding ["']?livewire["']? from the container/.test(
              resolutionError.message
            )

          const message = isMissingBinding
            ? 'Cannot access "context.livewire": the "livewire" binding is not registered on ' +
              'the container. Register the Livewire provider before using this test helper.'
            : 'Cannot access "context.livewire": resolving the "livewire" binding from the ' +
              'container failed. See the "cause" of this error for the original failure.'

          throw new Error(message, { cause: resolutionError })
        }

        return livewire
      },
      true
    )
  }
}

/**
 * Augment the Japa TestContext to include the real Livewire instance
 */
declare module '@japa/runner/core' {
  interface TestContext {
    livewire: Livewire
  }
}
