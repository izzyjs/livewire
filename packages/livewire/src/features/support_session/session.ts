import { Decorator } from '../support_decorators/decorator.js'

/**
 * PHP parity: Livewire\Attributes\Session
 *
 * Persists a property's value in the user's session across requests -
 * private per-user state that doesn't need to show up in the URL (unlike
 * `@url()`, its closest sibling here). On mount, the property is
 * hydrated from the session if a value is already stored there; every
 * subsequent update writes the new value back.
 *
 * Real Livewire supports a dynamic key with property placeholders (e.g.
 * `'search-{author.id}'`); this implements the same `{propertyName}`
 * interpolation, resolved against the component's own top-level
 * properties (no nested-path support like PHP's dot access).
 */
export default class Session extends Decorator {
  constructor(
    public name: string,
    public key: string | null = null
  ) {
    super()
  }

  private resolveKey(): string {
    const template = this.key ?? `${this.component.getName()}.${this.name}`
    return template.replace(/\{(\w+)\}/g, (_match, propertyName) => {
      const value = (this.component as any)[propertyName]
      return value === undefined || value === null ? '' : String(value)
    })
  }

  async mount() {
    const session = this.component.ctx.session
    if (!session) return

    const key = this.resolveKey()
    if (session.has(key)) {
      ;(this.component as any)[this.name] = session.get(key)
    }
  }

  async update(propertyName: string, _fullPath: string, newValue: any) {
    if (propertyName !== this.name) return

    const session = this.component.ctx.session
    if (!session) return

    session.put(this.resolveKey(), newValue)
  }
}
