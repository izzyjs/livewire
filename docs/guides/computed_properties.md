# Computed Properties (`@computed`)

Computed properties are derived values, similar to a getter on a model — read them like a normal property. They pair naturally with a component's regular properties: instead of recomputing a derived value inline everywhere it's needed, you define it once and reference it by name.

`@computed()` values are lazy thenables. Edge awaits them when a template expression reads them; values unused by false branches or untouched lazy islands are not evaluated. Each value remains memoized after its first read in a request.

## Defining Computed Properties

Decorate an **async method** on your component class with `@computed()`:

```ts
import { Component, computed } from 'adonisjs-livewire'

export default class UserProfile extends Component {
  firstName = 'Alice'
  lastName = 'Smith'

  @computed()
  async fullName() {
    return `${this.firstName} ${this.lastName}`
  }

  async render() {
    return this.view.render('livewire/user_profile')
  }
}
```

> ⚠️ **Important syntax note**: `@computed()` must decorate a standard **async method** (`async fullName()`), **not** a JavaScript `get` accessor (`get fullName()`). Using a `get` accessor will fail silently — the decorator checks that the property is a function before calling it, and a getter's return value never satisfies that check.

## Accessing Computed Properties in Edge Templates

Unlike a normal component property, a computed property isn't read off `this` in the template. The decorator resolves the method's return value once and shares it with the Edge view under the method's own name, so you reference it as if it were a simple variable — no `this.` prefix, no parentheses:

```edge
<div>
  <h1>User: {{ fullName }}</h1>
</div>
```

## How the Per-Request Cache Works

Every `@computed()` decorator instance keeps its own request-scoped cache. The first time the decorator resolves the property for a render, it awaits the decorated method and stores the result; that stored value is what gets shared with the view. If the same component instance renders again later in the same request lifecycle, the cached value is reused instead of re-running the method.

```ts
export default class Invoice extends Component {
  items = [
    { name: 'Item A', price: 50 },
    { name: 'Item B', price: 100 },
  ]

  @computed()
  async total() {
    return this.items.reduce((sum, item) => sum + item.price, 0)
  }
}
```

> ⚠️ **The cache only covers what's shared with the view — not direct method calls.** `@computed()` doesn't wrap or replace the method on your class; `fullName()` is still a perfectly ordinary async method. Calling it yourself from another action or lifecycle hook (`await this.total()`) invokes it exactly as written and does **not** go through the decorator's cache. The memoization only applies to the value the decorator resolves for the template.

## Busting the Cache Mid-Request

If underlying data changes partway through a request and you need the template to reflect the new value on the next render, clear the decorator's cache. The decorator instance is reachable through the component's own decorator list:

```ts
import { Decorator } from 'adonisjs-livewire'
import Computed from 'adonisjs-livewire/features/support_computed/computed'

export default class PostIndex extends Component {
  @computed()
  async posts() {
    return this.ctx.auth.user!.related('posts').query()
  }

  async createPost(data: { title: string }) {
    await this.ctx.auth.user!.related('posts').create(data)

    const decorator = this.getDecorators().find(
      (d): d is Computed => d instanceof Computed && d.method === 'posts'
    )
    decorator?.clearCache()
  }
}
```

After `createPost` runs, clearing the cache means the next time `posts` is shared with the view it re-runs the query instead of returning a stale, already-cached list.

## Renaming Computed Properties

By default, the computed property is exposed to templates using the method's name. To expose it under a different name, pass the custom name as an argument to `@computed('alias')`:

```ts
import { Component, computed } from 'adonisjs-livewire'

export default class Cart extends Component {
  items: any[] = []

  @computed('cartTotal')
  async calculateTotal() {
    return this.items.reduce((sum, item) => sum + item.price, 0)
  }
}
```

In your Edge template, reference the custom alias:

```edge
<p>Total: ${{ cartTotal }}</p>
```

## Caching Beyond a Single Request

`@computed()` accepts options to preserve computed values across requests or application-wide:

### Component-Level Persistence (`persist: true`)

Use `persist: true` to cache the computed value across multiple action requests for the same component instance:

```ts
import { Component } from 'adonisjs-livewire'
import { computed } from 'adonisjs-livewire/decorators'

export default class Cart extends Component {
  @computed({ persist: true })
  async userDiscounts() {
    // Computed on initial mount and preserved in snapshot memo across updates
    return await this.fetchDiscountsFromApi()
  }
}
```

### Application-Wide Caching (`cache: true`)

Use `cache: true` with optional `key` and `seconds` (TTL) to share cached results across all component instances:

```ts
import { Component } from 'adonisjs-livewire'
import { computed } from 'adonisjs-livewire/decorators'

export default class Dashboard extends Component {
  // Cached across all components for 1 hour (3600s)
  @computed({ cache: true, key: 'global-site-stats', seconds: 3600 })
  async siteStats() {
    return await this.calculateExpensiveGlobalStats()
  }
}
```

### Clearing the Cache (`forgetComputed()`)

You can bust the cached value programmatically using `this.forgetComputed()` (or the `this.clearComputed()` alias) directly inside your component methods:

```ts
export default class Dashboard extends Component {
  @computed({ cache: true, key: 'global-site-stats', seconds: 3600 })
  async siteStats() {
    return await this.calculateExpensiveGlobalStats()
  }

  async refreshStats() {
    // Bust the cache for siteStats (both request memo and cache store)
    await this.forgetComputed('siteStats')
  }

  async refreshAll() {
    // Bust all @computed properties on this component
    await this.forgetComputed()
  }
}
```

> **Note:** `forgetComputed()` validates at runtime that the passed property name exists and is decorated with `@computed()`. If invoked on a non-computed property or non-existent name, it throws a descriptive error.

## When to Use Computed Properties

Computed properties are most useful when:

- **Conditionally accessing expensive data**: a computed property only referenced inside a false `@if` branch or an untouched lazy island never runs; Edge only awaits it when the template actually reaches that point.
- **The same derived value is read from more than one place in a single render**: for example, both the template and a `mount()` check. Reusing the property avoids duplicating the derivation logic (though remember: only the value shared with the view is cached, per the note above).
- **A value is naturally derived from other properties**, and keeping that derivation next to the properties it depends on is clearer than recomputing it inline everywhere it's used.

## Restrictions & Exceptions

### Cannot Call Directly as an Action

Computed methods cannot be invoked directly as client action targets from `wire:click` or `$wire.call()`. If a client attempts to trigger a computed method directly as an action, **adonisjs-livewire** throws a `CannotCallComputedDirectlyException`:

```edge
{{-- ❌ Invalid: Attempting to call a computed method as an action --}}
<button wire:click="fullName">Click Me</button>
```

## See Also

- [Properties](properties): how regular component properties work.
- [Actions](actions): the request cycle a computed property's cache is scoped to.
- [Islands](islands): lazily-loaded fragments, including the known limitation that a computed property backing one still runs eagerly (see the callout at the top of this page).
- [Components](components): accessing computed properties from within component templates.
