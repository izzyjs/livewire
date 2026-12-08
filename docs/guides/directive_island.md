# @island

The `@island` tag creates isolated regions within a component that update independently, without re-rendering the entire component.

## Basic usage

Wrap any portion of your template with `@island(...)...@endisland` to create an isolated region:

```ts
import { Component } from 'adonisjs-livewire'
import { computed } from 'adonisjs-livewire/decorators'
import Revenue from '#models/revenue'

export default class Dashboard extends Component {
  @computed()
  async revenue() {
    return Revenue.yearToDate()
  }

  async render() {
    return this.view.render('livewire/dashboard')
  }
}
```

```edge
<div>
  @island('revenue')
    <div>
      Revenue: {{ revenue }}
      <button type="button" wire:click="$refresh">Refresh</button>
    </div>
  @endisland
</div>
```

When the "Refresh" button is clicked, only the island re-renders — the rest of the component remains untouched.

## Lazy loading islands

Defer an island's initial render until after the page loads using the `lazy` option:

```edge
@island('revenue', { lazy: true })
  <div>Revenue: {{ revenue }}</div>
@endisland
```

The island displays a loading state initially, then fetches its content in a separate request.

### Lazy vs deferred

By default, `lazy` waits until the island is visible in the viewport. Use `defer` to load immediately after page load instead:

```edge
{{-- Waits for the viewport --}}
@island('revenue', { lazy: true })
  <div>Revenue: {{ revenue }}</div>
@endisland

{{-- Loads right after the page finishes loading, regardless of scroll position --}}
@island('revenue', { defer: true })
  <div>Revenue: {{ revenue }}</div>
@endisland
```

## Custom loading states

Use `@placeholder` to customize what displays while loading:

```edge
@island('revenue', { lazy: true })
  @placeholder
    <div class="animate-pulse">Loading revenue…</div>
  @endplaceholder

  <div>Revenue: {{ revenue }}</div>
@endisland
```

See [`@placeholder`](directive-placeholder) for more, including the `skip` option (loads on-demand instead of automatically).

## Named islands

Islands always take a name here (see [Reference](#reference) for why) — reuse it from a `wire:island` attribute anywhere else in the component to scope that action's update to it:

```edge
<div>
  @island('revenue')
    <div>Revenue: {{ revenue }}</div>
  @endisland

  <button type="button" wire:click="$refresh" wire:island="revenue">
    Refresh revenue
  </button>
</div>
```

`wire:island` scopes updates to specific islands.

## Why use islands?

Islands provide performance isolation without the overhead of creating separate child components, managing props, or dealing with component communication.

Use islands when:

- You want to isolate expensive computations
- You need independent update regions within one component
- You want simpler architecture than nested components

[Learn more about islands →](islands)

## Reference

```edge
@island(name, { lazy?: boolean, defer?: boolean, skip?: boolean, always?: boolean })
  <!-- content -->
@endisland
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | *(required)* | Names the island, for targeting with `wire:island`/`$wire.$island()`. Real Livewire's `$name` is optional (`?string`, default `null`); here it's always required — Edge's tag parser (unlike Blade's) needs `(...)` to know a tag takes an argument at all, so a bare `@island` isn't valid. Use `@island('default')` if you don't need more than one. |
| `lazy` | `boolean` | `false` | Defer rendering until the island is visible in the viewport. |
| `defer` | `boolean` | `false` | Load immediately after page load instead of waiting for viewport visibility. |
| `skip` | `boolean` | `false` | Same placeholder mechanism as `lazy`/`defer`, but with no automatic trigger — stays on its placeholder until explicitly loaded. |
| `always` | `boolean` | `false` | Re-render on every update of the component, opting out of the default "only updates when directly targeted" behavior. |

## Related

- [Islands](islands): the full guide: `always`, `.append`/`.prepend` modes, nesting, scoped `wire:poll`, named-island groups, and the `$wire.$island()` JavaScript API.
- [`@placeholder`](directive-placeholder): the loading-state tag used above.
