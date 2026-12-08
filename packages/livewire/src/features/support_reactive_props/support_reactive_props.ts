import type { ApplicationService } from '@adonisjs/core/types'
import type { HttpContext } from '@adonisjs/core/http'
import ComponentHook from '../../component_hook.js'
import { EventBus } from '../../event_bus.js'
import { getLivewireContext } from '../../store.js'
import { type Component } from '../../component.js'
import type ComponentContext from '../../component_context.js'
import { ucfirst } from '../../utils/string.js'

/**
 * Request-scoped, not module-static: unlike PHP's `static::$pendingChildParams`
 * (safe there — one process per request, or reset via 'flush-state' on
 * persistent runtimes), Node is one long-lived process serving concurrent
 * requests. Keying by the actual HttpContext object (shared across every
 * entry of one /livewire/update batch, see providers/livewire_provider.ts's
 * `components` for-loop) gives the same request-scoping without leaking
 * across concurrent requests — and needs no manual reset, the WeakMap
 * entry is GC'd once ctx is.
 */
const pendingChildParamsByRequest = new WeakMap<HttpContext, Record<string, Record<string, any>>>()

/**
 * PHP parity: SupportReactiveProps
 *
 * Registered as BOTH a global EventBus listener (static provide(), for the
 * 'mount.stub' hijack event SupportNestingComponents already fires) AND a
 * per-component Feature (for the ordering trick below).
 */
export class SupportReactiveProps extends ComponentHook {
  static hasPassedInProps(ctx: HttpContext, id: string): boolean {
    return !!pendingChildParamsByRequest.get(ctx)?.[id]
  }

  static getPassedInProp(ctx: HttpContext, id: string, name: string): any {
    return pendingChildParamsByRequest.get(ctx)?.[id]?.[name]
  }

  /**
   * Runs as a per-component Feature. Registered in providers/livewire_provider.ts's
   * FEATURES array AFTER SupportDecorators — RequestHandler.trigger() iterates
   * `features` in array order (request_handler.ts:54), so by the time THIS
   * hydrate() runs, SupportDecorators.hydrate() has already run every
   * Reactive.hydrate(), which already applied the new value onto the
   * component and queued the updating/updated firing via store(component).
   * This is the port's substitute for PHP's `after('hydrate', ...)` — see
   * the design doc for why eventBus.after() doesn't give the same ordering
   * here.
   */
  async hydrate(_memo: Record<string, any>, _context: ComponentContext) {
    const updates = this.storeGet('pendingReactiveUpdates', []) as Array<{
      property: string
      oldValue: any
      newValue: any
    }>
    if (updates.length === 0) return

    for (const { property, oldValue, newValue } of updates) {
      // Mirrors request_handler.ts:184-192 / :224-232's updating*/updated*
      // firing, inline — RequestHandler.updateProperties isn't reachable
      // from a Feature (protected, different class), and it's a small
      // enough snippet that duplicating it beats exposing new API surface
      // for one caller.
      ;(this.component as any)[property] = oldValue // restore old so updating* sees the transition

      if (typeof (this.component as any)['updating'] === 'function') {
        await (this.component as any)['updating'](property, newValue)
      }
      const updatingPropMethod = `updating${ucfirst(property)}`
      if (typeof (this.component as any)[updatingPropMethod] === 'function') {
        await (this.component as any)[updatingPropMethod](newValue)
      }

      ;(this.component as any)[property] = newValue

      await this.app.container
        .make(EventBus)
        .then((bus) => bus.trigger('update', this.component, property, property, newValue))

      if (typeof (this.component as any)['updated'] === 'function') {
        await (this.component as any)['updated'](property, newValue)
      }
      const updatedPropMethod = `updated${ucfirst(property)}`
      if (typeof (this.component as any)[updatedPropMethod] === 'function') {
        await (this.component as any)[updatedPropMethod](newValue)
      }
    }
  }

  static async provide(app: ApplicationService) {
    const eventBus = await app.container.make(EventBus)

    eventBus.on(
      'mount.stub',
      (
        _tag: string,
        childId: string,
        params: Record<string, any>,
        _parent: Component | null,
        _key: string | null
      ) => {
        // No ctx parameter on this event — grab it from the currently-active
        // ALS context, which IS populated here: 'mount.stub' fires
        // synchronously from inside SupportNestingComponents's 'pre-mount'
        // handler, itself called from RequestHandler.mount() while the
        // PARENT's own livewireContext.run(...) is still on the stack.
        const ctx = getLivewireContext()?.ctx
        if (!ctx) return

        if (!pendingChildParamsByRequest.has(ctx)) {
          pendingChildParamsByRequest.set(ctx, {})
        }
        pendingChildParamsByRequest.get(ctx)![childId] = params
      }
    )
  }
}
