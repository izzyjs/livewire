import type { ApplicationService } from '@adonisjs/core/types'
import ComponentHook from '../../component_hook.js'
import { EventBus } from '../../event_bus.js'
import { store } from '../../store.js'
import type { Component } from '../../component.js'
import type ComponentContext from '../../component_context.js'

type Hijack = { hijacked: boolean; html: string | null }

const REQUEST_SCOPED_STORE_KEY = Object.freeze({})

/**
 * Tracks parent/child component relationships across a request: which child
 * tag/ID belongs to which parent (keyed by wire:key), skips re-mounting a
 * child unchanged since the parent's previous render, and skips rendering a
 * child the parent removed since its last render.
 * PHP parity: SupportNestingComponents
 */
export class SupportNestingComponents extends ComponentHook {
  /**
   * PHP parity: SupportNestingComponents::hydrate
   */
  async hydrate(memo: Record<string, any>) {
    const children = memo.children ?? {}
    this.storeSet('previousChildren', children)

    const removedChildren =
      store(REQUEST_SCOPED_STORE_KEY as unknown as Component).get('removedChildren') ?? {}
    const myId = this.component.getId()

    if (myId in removedChildren) {
      this.component.skipRender()

      const next = { ...removedChildren }
      delete next[myId]
      store(REQUEST_SCOPED_STORE_KEY as unknown as Component).set('removedChildren', next)
    }
  }

  /**
   * PHP parity: SupportNestingComponents::dehydrate
   */
  async dehydrate(context: ComponentContext) {
    if (this.component.shouldSkipRender()) {
      this.storeSet('children', this.storeGet('previousChildren', {}))
    }

    const previous = store(this.component).has('previousChildren')
      ? store(this.component).get('previousChildren')
      : {}
    const current = store(this.component).has('children')
      ? store(this.component).get('children')
      : {}

    const removedChildren =
      store(REQUEST_SCOPED_STORE_KEY as unknown as Component).get('removedChildren') ?? {}
    const nextRemoved = { ...removedChildren }

    for (const [key, child] of Object.entries(previous)) {
      if (!(key in current)) {
        nextRemoved[(child as [string, string])[1]] = true
      }
    }

    store(REQUEST_SCOPED_STORE_KEY as unknown as Component).set('removedChildren', nextRemoved)

    context.addMemo('children', this.storeGet('children', {}))
  }

  static async provide(app: ApplicationService) {
    const eventBus = await app.container.make(EventBus)

    eventBus.on(
      'pre-mount',
      async (
        name: string,
        params: Record<string, any>,
        key: string | null,
        parent: Component | null,
        hijack: Hijack,
        slots: Record<string, string> = {}
      ) => {
        if (!parent || key === null) return

        const previous = store(parent).has('previousChildren')
          ? store(parent).get('previousChildren')
          : {}
        if (!(key in previous)) return

        const [tag, childId] = previous[key]

        store(parent).push('children', [tag, childId], key)

        const mountStubFinish = await eventBus.trigger(
          'mount.stub',
          tag,
          childId,
          params,
          parent,
          key,
          slots
        )

        hijack.hijacked = true
        hijack.html = await mountStubFinish(
          `<${tag} wire:id="${childId}" wire:name="${name}" wire:key="${key}"></${tag}>`
        )
      }
    )

    eventBus.on(
      'mount',
      (
        component: Component,
        _params: Record<string, any>,
        key: string | null,
        parent: Component | null
      ) => {
        return async (html: string) => {
          if (parent) {
            const tagMatch = html.match(/<([a-zA-Z0-9-]*)/)
            const tag = tagMatch ? tagMatch[1] : 'div'
            store(parent).push('children', [tag, component.getId()], key ?? undefined)
          }
          return html
        }
      }
    )
  }
}
