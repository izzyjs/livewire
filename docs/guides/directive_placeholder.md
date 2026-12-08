# @placeholder

`@placeholder` displays custom content while a lazy/deferred island is loading.

## Basic usage with lazy components

Real Livewire's `@placeholder` also covers component-level lazy loading directly in a view-based component's own file. This port's components are always class-based, so the equivalent there is the `placeholder()` method — not this Edge tag:

```ts
import { Component, lazy } from 'adonisjs-livewire'
import Transaction from '#models/transaction'

@lazy()
export default class Revenue extends Component {
  amount = 0

  async mount() {
    // Slow database query...
    this.amount = await Transaction.monthToDate().sum('amount')
  }

  placeholder() {
    return `
      <div>
        <!-- Loading spinner -->
        <svg class="animate-spin h-5 w-5">...</svg>
      </div>
    `
  }

  async render() {
    return this.view.render('livewire/revenue')
  }
}
```

See [Lazy Loading § Placeholders](lazy#using-the-placeholder-method) for the full rundown — the `placeholder()` method, the global `componentPlaceholder` config fallback, and passing mount parameters through.

> ⚠️ **Matching root element types.** The placeholder and the real content must share the same root element type. If the placeholder's root is a `<div>`, the loaded content's root must also be a `<div>` — the client swaps content in place, not the wrapping element.

## Usage with islands

Inside an `@island(...)` block, `@placeholder` works as this Edge tag — no `placeholder()` method involved, since the island isn't a separate component:

```edge
@island('revenue', { lazy: true })
  @placeholder
    <div class="animate-pulse">
      <div class="h-32 bg-gray-200 rounded"></div>
    </div>
  @endplaceholder

  <div>
    Revenue: {{ revenue }}
    <button type="button" wire:click="$refresh">Refresh</button>
  </div>
@endisland
```

The placeholder appears while the island is loading, then gets replaced with the actual content.

`@placeholder`/`@endplaceholder` only does anything as a direct child of an `@island(...)` block that opts into `lazy`, `defer`, or `skip`. Without one of those options, the island renders its real content immediately and any `@placeholder` inside it is simply never shown. Omitting it entirely isn't an error either — it falls back to an empty `<div></div>` until the real content loads.

An action placed inside `@placeholder` (a button to manually trigger a `skip` island, for example) is automatically scoped to the island it belongs to — no `wire:island` attribute needed, the same way actions inside the island's already-loaded content are:

```edge
@island('revenue', { skip: true })
  @placeholder
    <button type="button" wire:click="$refresh">Load revenue</button>
  @endplaceholder

  <div>Revenue: {{ revenue }}</div>
@endisland
```

## Skeleton placeholders

Placeholders are ideal for skeleton loaders that match your content's layout:

```edge
@island('post', { lazy: true })
  @placeholder
    <div class="space-y-4">
      <div class="h-4 bg-gray-200 rounded w-3/4"></div>
      <div class="h-4 bg-gray-200 rounded"></div>
      <div class="h-4 bg-gray-200 rounded w-5/6"></div>
    </div>
  @endplaceholder

  <div>
    <h2>{{ post.title }}</h2>
    <p>{{ post.content }}</p>
  </div>
@endisland
```

## Learn more

- [Lazy Loading](lazy): component-level lazy loading and the `placeholder()` method.
- [Islands § Lazy and Defer Loading](islands#lazy-and-defer-loading): `lazy`/`defer`/`skip`, where `@placeholder` fits in.
- [`@island`](directive-island): the tag `@placeholder` nests inside.
