import { type Constructor } from '../../types.js'
import { type BaseComponent } from '../../base_component.js'
import { Slot } from './slot.js'
import { PlaceholderSlot } from './placeholder_slot.js'

/** PHP parity: HandlesSlots trait */
export function HandlesSlots<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    #slotsForSkippedChildRenders: string[] = []
    #slots: Array<Slot | PlaceholderSlot> = []

    /**
     * Parent concerns — recording a hijacked child's slots so this
     * component's own dehydrate can still report them for morphing.
     */
    getSlotsForSkippedChildRenders(): string[] {
      return this.#slotsForSkippedChildRenders
    }

    withChildSlots(slots: Record<string, string>, childId: string): void {
      for (const [name] of Object.entries(slots)) {
        this.#slotsForSkippedChildRenders.push(
          new PlaceholderSlot(name, childId, this.getId()).toHtml()
        )
      }
    }

    /**
     * Child concerns — the slots this component itself was given by its
     * parent, exposed to its own template via SupportSlots.render().
     */
    getSlots(): Array<Slot | PlaceholderSlot> {
      return this.#slots
    }

    withSlots(slots: Record<string, string>, parent: { getId(): string } | null): this {
      const parentId = parent && typeof parent.getId === 'function' ? parent.getId() : null
      for (const [name, content] of Object.entries(slots)) {
        this.#slots.push(new Slot(name, content, this.getId(), parentId))
      }
      return this
    }

    withPlaceholderSlots(
      slots: Array<{ name: string; componentId: string; parentId: string | null }>
    ): this {
      for (const s of slots) {
        this.#slots.push(new PlaceholderSlot(s.name, s.componentId, s.parentId))
      }
      return this
    }

    withHydratedSlots(
      slots: Array<{ name: string; content: string; componentId: string; parentId: string | null }>
    ): this {
      for (const s of slots) {
        this.#slots.push(new Slot(s.name, s.content, s.componentId, s.parentId))
      }
      return this
    }
  }
}
