import type { Decorator } from '@japa/browser-client/types'
import { getLivewireComponent, type LivewireComponentOptions } from './component.js'
import type { LivewireComponentName } from './types.js'

export const livewirePageDecorator: Decorator = {
  page(page) {
    const livewire = (name?: string, options?: LivewireComponentOptions) =>
      name === undefined
        ? getLivewireComponent(page)
        : getLivewireComponent(page, name as LivewireComponentName, options)

    page.livewire = livewire as typeof page.livewire
  },
}
