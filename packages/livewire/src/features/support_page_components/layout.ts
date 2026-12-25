import { store } from '../../store.js'
import { Decorator } from '../support_decorators/decorator.js'

const LAYOUT_TEMPLATE =
  '@component(__livewireLayoutName, __livewireLayoutProps)\n{{{ __livewirePageHtml }}}\n@end'

export default class Layout extends Decorator {
  get classLevel() {
    return true
  }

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

  /**
   * The page HTML is already rendered output (it may hold text typed by a
   * user), so it goes in as data, never as template source: concatenating
   * it into the template would run any `{{ }}` it contains on the server.
   * The template itself is constant, so Edge compiles it once.
   */
  async wrap(view: any, html: string): Promise<string> {
    return await view.renderRaw(LAYOUT_TEMPLATE, {
      __livewireLayoutName: this.name.replaceAll('.', '/'),
      __livewireLayoutProps: this.props,
      __livewirePageHtml: html,
    })
  }
}
