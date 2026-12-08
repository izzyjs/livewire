import type { ApplicationService } from '@adonisjs/core/types'
import ComponentHook from '../../component_hook.js'
import { EventBus } from '../../event_bus.js'
import { SlotProxy } from './slot_proxy.js'
import type ComponentContext from '../../component_context.js'
import type { Slot } from './slot.js'
import type { PlaceholderSlot } from './placeholder_slot.js'

/** PHP parity: SupportSlots */
export class SupportSlots extends ComponentHook {
  async render(view: any) {
    const proxy = new SlotProxy(this.component, this.component.getSlots())
    view.share({ slot: proxy, slots: proxy })
  }

  async renderIsland(_name: string, view: any) {
    const proxy = new SlotProxy(this.component, this.component.getSlots())
    view.share({ slot: proxy, slots: proxy })
  }

  async hydrate(memo: Record<string, any>) {
    const slotMemo: any[] = memo.slots ?? []
    const hydrated = slotMemo.filter((s) => 'content' in s)
    const placeholders = slotMemo.filter((s) => !('content' in s))

    if (hydrated.length) this.component.withHydratedSlots(hydrated)
    if (placeholders.length) this.component.withPlaceholderSlots(placeholders)
  }

  async dehydrate(context: ComponentContext) {
    const skipped = this.component.getSlotsForSkippedChildRenders()
    if (skipped.length) {
      context.addEffect('slotFragments', skipped)
    }

    const slots = this.component.getSlots()
    if (slots.length) {
      const slotMemo = slots.map((s: Slot | PlaceholderSlot) => {
        const entry: any = {
          name: s.getName(),
          componentId: s.getComponentId(),
          parentId: s.getParentId(),
        }
        if (this.component.shouldSkipRender() && 'content' in s) {
          entry.content = (s as Slot).content
        }
        return entry
      })
      context.addMemo('slots', slotMemo)
    }
  }

  static async provide(app: ApplicationService) {
    const eventBus = await app.container.make(EventBus)

    eventBus.on(
      'mount.stub',
      (
        _tag: string,
        childId: string,
        _params: Record<string, any>,
        parent: any,
        _key: string | null,
        slots: Record<string, string>
      ) => {
        if (parent && typeof parent.withChildSlots === 'function') {
          parent.withChildSlots(slots, childId)
        }
      }
    )
  }
}
