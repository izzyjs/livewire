# @defer

`@defer()` is `@lazy()`'s sibling: the component renders a placeholder on the initial page load, then a follow-up request fetches the real content — same placeholder/isolate/bundle mechanics as [lazy loading](lazy). The only difference is *when* that follow-up request fires:

| | Fires when… | Use for |
| :--- | :--- | :--- |
| `@lazy()` | the component scrolls into the viewport | below-the-fold content |
| `@defer()` | the initial page load finishes, regardless of scroll position | above-the-fold content that's just slow to compute |

## Usage

Same tag attributes lazy loading already supports, just with `defer` instead of `lazy`:

```edge
<livewire:revenue-chart defer />
<livewire:revenue-chart defer.bundle />
```

Or force it at the class level with `@defer()`, so every instance defers regardless of what the template tag says:

```ts
import { Component, defer } from 'adonisjs-livewire'

@defer()
export default class RevenueChart extends Component {
  amount = 0

  async mount() {
    this.amount = await Transaction.monthToDate().sum('amount')
  }

  async render() {
    return this.view.render('livewire/revenue_chart')
  }
}
```

`@defer()` takes the same arguments as `@lazy()` — `isolate` (default `true`) and an options object with `bundle` — to control whether the deferred fetch batches with other deferred/lazy components loading around the same time:

```ts
@defer(true, { bundle: true })
export default class RevenueChart extends Component {
  // ...
}
```

## Placeholders

Deferred components use the exact same placeholder resolution as lazy ones — a `placeholder()` method on the component, falling back to the global `componentPlaceholder` config, falling back to an empty `<div></div>`. See [Lazy Loading § Placeholders](lazy#using-the-placeholder-method) for the full rundown.

One caveat carries over directly from real Livewire: **the placeholder's root element and the real component's root element must be the same tag.** If the placeholder renders a `<div>`, the hydrated component's root must also be a `<div>` — the client swaps content in place, not the wrapping element.

## When to use

Reach for `@defer()` when:

- The component runs slow operations (database queries, API calls) that would otherwise delay the initial page render
- The component is always visible on initial page load — if it's below the fold, use [`@lazy()`](lazy) instead
- You want to improve perceived performance by showing the rest of the page immediately

## Testing

Same as lazy: `Livewire.test()` disables deferred loading automatically, so components mount synchronously in tests without needing to simulate a page-load event.

## Reference

```ts
defer(shouldIsolate: boolean = true, options?: { bundle?: boolean })
```

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `shouldIsolate` | `boolean` | `true` | Whether the deferred fetch runs in its own isolated request. Pass `false` to opt into bundling instead of `{ bundle: true }`. |
| `options.bundle` | `boolean` | `undefined` | Batch this component's deferred fetch together with other deferred/lazy components loading around the same time. |
