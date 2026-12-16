import { Decorator } from '../support_decorators/decorator.js'
import { CannotUpdateLockedPropertyException } from './cannot_update_locked_property_exception.js'

export default class Locked extends Decorator {
  constructor(public name: string) {
    super()
  }

  async update(propertyName: string, fullPath: string = propertyName, _newValue?: unknown) {
    // `owner.id` writes into `owner` just as much as `owner` does
    const root = (fullPath || propertyName).split('.')[0]
    if (propertyName === this.name || root === this.name) {
      throw new CannotUpdateLockedPropertyException(this.name)
    }
  }
}
