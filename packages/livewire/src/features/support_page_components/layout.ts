import { store } from '../../store.js'
import { Decorator } from '../support_decorators/decorator.js'

export default class Layout extends Decorator {
  constructor(
    public name: string = 'components/layouts/main',
    public props: Record<string, any> = {}
  ) {
    super()
  }

  async boot() {
    store(this.component).push('layout', {
      name: this.name,
      props: this.props,
    })
  }

  async wrap(view: any, html: string): Promise<string> {
    const layoutName = this.name.replaceAll('.', '/')
    const layoutProps = this.props
    return await view.renderRaw(`@component(layoutName, layoutProps)\n${html}\n@end`, {
      layoutProps,
      layoutName,
    })
  }
}
