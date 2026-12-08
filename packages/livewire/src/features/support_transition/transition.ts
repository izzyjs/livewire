import { Decorator } from '../support_decorators/decorator.js'

/**
 * PHP parity: Livewire\Attributes\Transition
 *
 * Configures the View Transition used for the DOM morph that follows
 * this specific action - see support_transition.ts for how the actual
 * effect gets built and shipped to the client. Scoped to its own method
 * only, same as the pre-existing Json decorator's call() hook - it
 * checks the method name it's given rather than assuming (unlike the
 * older Renderless decorator's call(), which doesn't check at all).
 */
export default class Transition extends Decorator {
  constructor(
    public name: string,
    public type?: string,
    public skip?: boolean
  ) {
    super()
  }

  async call(method: string) {
    if (method !== this.name) return

    if (this.skip) {
      this.storeSet('transitionOptions', { skip: true })
    } else {
      this.storeSet('transitionOptions', this.type ? { type: this.type } : {})
    }
  }
}
