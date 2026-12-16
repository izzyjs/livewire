# Lazy Loading

Lazy loading defers initial component rendering and data fetching until after the initial page payload has loaded or until the component scrolls into the user's viewport. Two strategies are available: `lazy` (load when the component scrolls into view) and `defer` (load immediately after the initial page finishes loading, regardless of scroll position).

## Basic Example

Imagine a `revenue-chart` component that runs a slow database query in `mount()`:

```ts
import { Component } from 'adonisjs-livewire'
import Transaction from '#models/transaction'

export default class RevenueChart extends Component {
  amount = 0

  async mount() {
    // Slow database query...
    this.amount = await Transaction.monthToDateSum('amount')
  }

  async render() {
    return this.view.render('livewire/revenue_chart')
  }
}
```

Enable lazy loading by adding the `lazy` attribute to the component tag in an Edge template:

```edge
<livewire:revenue-chart lazy />
```

> Lazy and deferred component updates are isolated by default — when a lazy component hydrates, it's sent to the server as its own network request, separate from other components updating in the same tick. See [Bundling multiple lazy components](#bundling-multiple-lazy-components) below to change that.

## Rendering Placeholder HTML

While a lazy component is loading, Livewire displays a placeholder in its place. By default, if no placeholder is defined, Livewire renders an empty `<div></div>`.

### Using the `placeholder()` method

Define a `placeholder()` method on the component class returning an HTML string:

```ts
import { Component } from 'adonisjs-livewire'
import Transaction from '#models/transaction'

export default class RevenueChart extends Component {
  amount = 0

  async mount() {
    // Slow database query...
    this.amount = await Transaction.monthToDateSum('amount')
  }

  placeholder() {
    return `
      <div class="animate-pulse p-6 bg-gray-100 rounded-lg">
        <p class="text-gray-500">Loading revenue chart...</p>
      </div>
    `
  }

  async render() {
    return this.view.render('livewire/revenue_chart')
  }
}
```

For more complex loaders (such as skeletons), render a view instead of returning a raw string. Any parameters passed to the lazy component are forwarded as `params` to `placeholder()`:

```ts
async placeholder(params: Record<string, any> = {}) {
  return this.view.render('livewire/placeholders/skeleton', params)
}
```

> The placeholder and the real component render should share the same root element type — if the placeholder's root is a `div`, the component's rendered root should be a `div` too, since Livewire swaps one for the other in place. With different root tags the browser replaces the element, and the child loses its key: the next time the parent re-renders, it is mounted again and shows the placeholder.
>
> To keep a lazy child loaded when its parent re-renders, give it a key: `<livewire:stats :key="'stats'" />`. A child without a key is mounted again on every parent render.

### Global Placeholder Configuration

Configure a global fallback placeholder view in `config/livewire.ts`, used whenever a component doesn't define its own `placeholder()`:

```ts
import { defineConfig } from 'adonisjs-livewire'

export default defineConfig({
  componentPlaceholder: 'components/lazy_placeholder',
})
```

## Loading Immediately After Page Load

By default, a `lazy` component doesn't fully load until it enters the browser's viewport. To load it immediately after the page finishes loading instead — without waiting for scroll — use `defer` in place of `lazy`:

```edge
<livewire:revenue-chart defer />
```

`lazy="on-load"` is accepted as an alias with the same behavior:

```edge
<livewire:revenue-chart lazy="on-load" />
```

## Passing Parameters to Lazy Components

Parameters passed to lazy components in Edge templates are preserved and passed to the component's `mount()` method once the full component hydrates:

```edge
<livewire:user-analytics userId="42" period="monthly" lazy />
```

```ts
import { Component } from 'adonisjs-livewire'

export default class UserAnalytics extends Component {
  async mount({ userId, period }: { userId: string; period: string }) {
    // Received when the component actually loads
  }
}
```

Unlike a normal component mount, a lazy component's initial params have to be serialized and temporarily stored client-side (base64-encoded in the placeholder's snapshot) until the real mount runs. If you pass a Lucid model instance, it's serialized down to its identifying data and re-queried from the database on the follow-up request rather than kept in memory — this should not cause behavioral differences in most apps.

## Enforcing Lazy or Defer by Default

To force every usage of a component to lazy-load or defer regardless of the template tag, decorate the class with `@lazy()` or `@defer()`:

```ts
import { Component } from 'adonisjs-livewire'
import { lazy } from 'adonisjs-livewire/decorators'

@lazy()
export default class RevenueChart extends Component {
  async render() {
    return this.view.render('livewire/revenue_chart')
  }
}
```

```ts
import { Component } from 'adonisjs-livewire'
import { defer } from 'adonisjs-livewire/decorators'

@defer()
export default class RevenueChart extends Component {
  async render() {
    return this.view.render('livewire/revenue_chart')
  }
}
```

Both decorators accept an optional `shouldIsolate` boolean (default `true`) as their first argument — pass `false` to bundle the component with sibling lazy/deferred components instead of isolating it, the same effect as the `.bundle` tag modifier below. `@lazy()`/`@defer()` also accept a second `{ bundle?: boolean }` options argument for shape-parity with Livewire's PHP attributes, but only the first boolean argument currently drives isolation in this port — pass `false` directly rather than relying on `{ bundle: true }`.

Override a class-level default per usage with a `:`-prefixed dynamic attribute:

```edge
{{-- Disable lazy loading for this one usage --}}
<livewire:revenue-chart :lazy="false" />

{{-- Disable deferred loading for this one usage --}}
<livewire:revenue-chart :defer="false" />
```

## Bundling Multiple Lazy Components

By default, each lazy or deferred component on a page makes its own independent network request when it loads. If a page has many of them, bundle them into a single network request to reduce server overhead.

### Using the `.bundle` tag modifier

Append `.bundle` to the `lazy` or `defer` attribute:

```edge
<livewire:revenue-chart lazy.bundle />
<livewire:user-stats lazy.bundle />
```

```edge
<livewire:revenue-chart defer.bundle />
```

If there are ten components on the page using `.bundle`, all ten hydration requests are sent to the server together as one request instead of ten.

### Using the decorator

Pass `false` as the decorator's first argument:

```ts
@lazy(false)
export default class RevenueChart extends Component {
  // ...
}
```

### When to Use Bundling

Use bundling when:
- There are many (5+) lazy or deferred components on a single page
- The components are similar in complexity and load time
- Reducing server overhead and HTTP connection count matters more than per-component responsiveness

Avoid bundling when:
- Components have vastly different load times (a slow one blocks the fast ones in the same batch)
- Components should appear as soon as they're individually ready
- Only a few lazy components are on the page

## Default Placeholder View

See [Global Placeholder Configuration](#global-placeholder-configuration) above — `config/livewire.ts`'s `componentPlaceholder` option sets the fallback placeholder view used by every component that doesn't define its own `placeholder()`.

## Disabling Lazy Loading for Tests

When unit testing a lazy component (or a page with nested lazy components), you usually want to assert against the fully rendered output rather than the placeholder. Call `.withoutLazyLoading()` on the `Livewire` facade before `.test()`:

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'
import RevenueChart from '#app/livewire/revenue_chart'

test.group('RevenueChart Component', () => {
  test('renders the full component, bypassing the placeholder', async () => {
    await Livewire.withoutLazyLoading()
      .test(RevenueChart)
      .assertSee('Revenue Chart Data')
  })
})
```

Without `.withoutLazyLoading()`, `Livewire.test()` mounts the component the same way a real request would — the lazy component renders its placeholder and only mounts for real once the client fires the follow-up `__lazyLoad` call, so a plain `.test()` call on a lazy component won't see its real render output.

## Full-Page Lazy Loading

You can chain `.lazy()` or `.defer()` directly onto full-page routes registered with `router.livewire(...)`:

```ts
import router from '@adonisjs/core/services/router'

// Load when scrolled into view (x-intersect)
router.livewire('/analytics', 'analytics').lazy()

// Load immediately on page initialization (x-init)
router.livewire('/dashboard', 'dashboard').defer()

// Bundle with other concurrent requests (disable isolation)
router.livewire('/revenue', 'revenue-chart').lazy({ isolate: false })
```

When a user visits a lazy full-page route, the server returns the initial layout and the component's `placeholder()` HTML immediately, and Livewire mounts the full component asynchronously as soon as the client triggers the intersection or init event.
