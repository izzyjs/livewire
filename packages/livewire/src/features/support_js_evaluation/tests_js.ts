import { AssertionError } from 'node:assert'
import { type Constructor } from '../../types.js'
import { type BaseTestable } from '../support_testing/base_testable.js'

/**
 * Provides JS-evaluation assertion methods for testing components
 * Equivalent to PHP's TestsJs trait
 */
export function TestsJs<TConstructor extends Constructor<BaseTestable>>(Base: TConstructor) {
  return class extends Base {
    /**
     * Assert that a specific JS expression was queued via $this->js()
     *
     * @example
     * test.assertJs("alert('hello')")
     */
    assertJs(code: string): this {
      const dispatched = this.#getDispatchedJs()
      const test = dispatched.some((entry) => entry.expression === code)

      if (!test) {
        throw new AssertionError({
          message: `Failed asserting that JS expression [${code}] was dispatched.`,
          actual: dispatched,
          expected: code,
          operator: 'assertJs',
        })
      }

      return this
    }

    /**
     * Assert that no JS expression was queued
     *
     * @example
     * test.assertNoJs()
     */
    assertNoJs(): this {
      const dispatched = this.#getDispatchedJs()

      if (dispatched.length > 0) {
        throw new AssertionError({
          message: `Failed asserting that no JS was dispatched.`,
          actual: dispatched,
          expected: [],
          operator: 'assertNoJs',
        })
      }

      return this
    }

    #getDispatchedJs(): Array<{ expression: string; params: unknown[] }> {
      const effects = this.state.getEffects()
      return effects.xjs ?? []
    }
  }
}

export interface TestsJs {
  assertJs(code: string): this
  assertNoJs(): this
}
