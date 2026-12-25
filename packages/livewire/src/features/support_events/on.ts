import { store } from '../../store.js'
import { Decorator } from '../support_decorators/decorator.js'

function getNestedProperty(obj: any, path: string): any {
  if (!obj || typeof obj !== 'object') return undefined
  const parts = path.split('.')
  let current = obj
  for (const part of parts) {
    if (current === null || current === undefined) return undefined
    if (typeof current === 'object' && part in current) {
      current = current[part]
    } else {
      return undefined
    }
  }
  return current
}

export default class On extends Decorator {
  constructor(
    public name: string,
    public event: string
  ) {
    super()
  }

  async boot() {
    let resolvedName = this.name
    if (resolvedName && resolvedName.includes('{')) {
      resolvedName = resolvedName.replace(/\{([a-zA-Z0-9_$.]+)\}/g, (_, propKey) => {
        const val = getNestedProperty(this.component, propKey)
        return val !== undefined && val !== null ? String(val) : ''
      })
    }

    store(this.component).push('listeners', {
      name: resolvedName,
      event: this.event,
      ...(this.depth && { depth: this.depth }),
    })
  }
}
