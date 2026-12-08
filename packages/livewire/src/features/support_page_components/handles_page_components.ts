import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'

export function HandlesPageComponents<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {}
}
