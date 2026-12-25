import { Decorator } from '../support_decorators/decorator.js'

export default class Lazy extends Decorator {
  get classLevel() {
    return true
  }

  constructor(
    public isolate: boolean = true,
    public bundle?: boolean
  ) {
    super()
  }
}
