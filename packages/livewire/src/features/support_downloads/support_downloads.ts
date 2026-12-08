import ComponentHook from '../../component_hook.js'
import { store } from '../../store.js'
import type ComponentContext from '../../component_context.js'

/**
 * Reads whatever `HandlesDownloads.download()` staged in the component's
 * store and turns it into the `download` effect the vendored client script
 * knows how to consume. Mirrors SupportRedirects's store-then-dehydrate
 * shape.
 */
export class SupportDownloads extends ComponentHook {
  async dehydrate(context: ComponentContext) {
    const s = store(this.component)
    if (!s.has('download')) return

    context.addEffect('download', s.get('download'))
  }
}
