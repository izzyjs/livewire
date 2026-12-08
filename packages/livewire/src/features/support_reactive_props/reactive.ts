import { Decorator } from '../support_decorators/decorator.js'
import { getLivewireContext } from '../../store.js'
import { SupportReactiveProps } from './support_reactive_props.js'
import { CannotMutateReactivePropException } from './cannot_mutate_reactive_prop_exception.js'
import type ComponentContext from '../../component_context.js'

/**
 * PHP parity: Livewire\Attributes\Reactive / BaseReactive
 *
 * Marks a public property as receiving live updates from the parent
 * component's currently-passed value on every subsequent render — not just
 * at initial mount. One-way: parent → child. See
 * support_reactive_props.ts for the cross-component sync mechanism; this
 * class only owns the per-property bookkeeping (memo.props, mutation
 * guard).
 */
export default class Reactive extends Decorator {
  constructor(public name: string) {
    super()
  }

  async mount() {
    this.storePush('reactiveProps', this.name)
  }

  async hydrate() {
    const ctx = getLivewireContext()?.ctx
    if (ctx && SupportReactiveProps.hasPassedInProps(ctx, this.component.getId())) {
      const id = this.component.getId()
      const newValue = SupportReactiveProps.getPassedInProp(ctx, id, this.name)
      const currentValue = (this.component as any)[this.name]

      if (JSON.stringify(currentValue) !== JSON.stringify(newValue)) {
        ;(this.component as any)[this.name] = newValue

        this.storePush('pendingReactiveUpdates', {
          property: this.name,
          oldValue: currentValue,
          newValue,
        })
      }
    }

    this.storeSet(
      'originalValueHash:' + this.name,
      JSON.stringify((this.component as any)[this.name])
    )
  }

  async dehydrate(context: ComponentContext) {
    if (getLivewireContext() && this.storeHas('originalValueHash:' + this.name)) {
      const originalValueHash = this.storeGet('originalValueHash:' + this.name)
      if (originalValueHash !== JSON.stringify((this.component as any)[this.name])) {
        throw new CannotMutateReactivePropException(this.component.getName(), this.name)
      }
    }

    context.pushMemo('props', this.name)
  }
}
