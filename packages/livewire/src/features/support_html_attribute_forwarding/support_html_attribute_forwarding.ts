import ComponentHook from '../../component_hook.js'
import { AttributeBag } from './attribute_bag.js'
import type ComponentContext from '../../component_context.js'

/** PHP parity: SupportHtmlAttributeForwarding */
export class SupportHtmlAttributeForwarding extends ComponentHook {
  async render(view: any) {
    const attributes = this.component.getHtmlAttributes()
    view.share({ attributes: new AttributeBag(attributes) })
  }

  async hydrate(memo: Record<string, any>) {
    const attributes = memo.attributes ?? {}
    if (Object.keys(attributes).length > 0) {
      this.component.withHtmlAttributes(attributes)
    }
  }

  async dehydrate(context: ComponentContext) {
    const attributes = this.component.getHtmlAttributes()
    if (Object.keys(attributes).length > 0) {
      context.addMemo('attributes', attributes)
    }
  }
}
