import { Slot } from './slot.js'
import type { Component } from '../../component.js'

/**
 * Looks up a named slot for the current component's template — falls back
 * to an empty Slot when the name wasn't passed in (matches PHP's
 * `$slots->get($name) ?? new Slot(...)`).
 * PHP parity: SlotProxy
 */
export class SlotProxy {
  constructor(
    protected component: Component,
    protected slots: Array<Slot | { getName(): string; toHtml(): string }>
  ) {}

  find(name: string) {
    return this.slots.find((s) => s.getName() === name) ?? null
  }

  get(name: string = 'default'): Slot {
    const found = this.find(name)
    if (found) return found as Slot
    return new Slot(name, '', this.component.getId())
  }

  has(name: string): boolean {
    return this.find(name) !== null
  }

  toString(): string {
    return this.get('default').toHtml()
  }
}
