/*
 * The hook the request handler reports lifecycle timings to. It is null unless the devtools
 * are on, so the handler pays one null check per component and nothing else.
 */
import type { HttpContext } from '@adonisjs/core/http'

export type LifecyclePhase = 'mount' | 'hydrate' | 'update' | 'call' | 'render' | 'dehydrate'

export interface LifecycleRecord {
  /** Component name, e.g. `activities`. */
  name: string
  /** wire:id */
  id: string
  /** `mount` for a first render, `update` for a request from the browser. */
  kind: 'mount' | 'update'
  /** Milliseconds spent in each phase. */
  phases: Partial<Record<LifecyclePhase, number>>
  total: number
}

export const lifecycle: {
  record: ((ctx: HttpContext, record: LifecycleRecord) => void) | null
} = { record: null }

/** Times consecutive phases: `lap('hydrate')` books the time since the previous lap. */
export class PhaseClock {
  readonly phases: Partial<Record<LifecyclePhase, number>> = {}
  #start = performance.now()
  #last = this.#start

  lap(phase: LifecyclePhase) {
    const now = performance.now()
    this.phases[phase] = (this.phases[phase] ?? 0) + (now - this.#last)
    this.#last = now
  }

  /** Starts the next phase from now, without booking the time in between. */
  skip() {
    this.#last = performance.now()
  }

  get total() {
    return this.#last - this.#start
  }
}
