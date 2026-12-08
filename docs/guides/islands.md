# Islands

> Covers the full official feature set: `@island`, `wire:click`/actions inside an island, `wire:island="name"` from outside, named-island groups, `.append`/`.prepend` modes, `lazy`/`defer` loading, `always`/`skip`, nested islands, and scoped `wire:poll`. One naming difference from the official directive: `@island` here always requires an explicit name (see below) — tracked alongside anything else worth noting in `packages/livewire/WIP.md`.

Islands let you mark a region of a component's template as independently re-renderable — when an action fires inside (or is scoped to) an island, only that fragment updates on the client, not the whole component.

## Basic Usage

Wrap any portion of your template with `@island(...)...@endisland`:

```ts
import { Component } from 'adonisjs-livewire'
import { computed } from 'adonisjs-livewire/decorators'
import Revenue from '#models/revenue'

export default class Dashboard extends Component {
  @computed()
  async revenue() {
    // Expensive calculation or query...
    return Revenue.yearToDate()
  }

  async render() {
    return this.view.render('livewire/dashboard')
  }
}
```

```edge
{{-- resources/views/livewire/dashboard.edge --}}
<div>
  @island('revenue')
    <div>
      Revenue: {{ revenue }}
      <button type="button" wire:click="$refresh">Refresh</button>
    </div>
  @endisland

  <div>
    <!-- Other content... -->
  </div>
</div>
```

Clicking "Refresh" re-renders only the island containing the revenue figure — the rest of the component's markup isn't touched on the client.

> Unlike the official directive, `@island` here always requires an explicit name — `@island('revenue')`, not a bare `@island`. Edge's tag parser (unlike Blade's) needs `(...)` to know a tag takes an argument at all. Use `@island('default')` if you'd otherwise leave it unnamed.

## Islands Don't Re-render On Unrelated Updates

By default, an island only updates when it's directly targeted — an action inside it, or one scoped to it via `wire:island`/`$wire.$island()`. If something *else* on the page triggers an update (another property changes, an unrelated action fires), the island's content on the client stays exactly as it was, even though the server did re-evaluate it.

```edge
<div>
  @island('revenue')
    <div>Revenue: {{ revenue }}</div>
  @endisland

  <button type="button" wire:click="incrementUnrelatedCounter">
    Do something else
  </button>
</div>
```

Clicking that button doesn't touch the revenue island's DOM, no matter what `revenue` evaluates to on that request.

### `always`: Opt Out Of The Freeze

Pass `{ always: true }` to make an island update on every re-render of the component, not just when directly targeted:

```edge
@island('revenue', { always: true })
  <div>Revenue: {{ revenue }}</div>
@endisland
```

Use this for data that must stay in sync with the rest of the component on every request — the trade-off is losing the "skip re-rendering what didn't change" benefit islands otherwise give you.

## Named Islands, Triggered From Elsewhere

Give an island a name and reference it from a `wire:island` attribute anywhere else in the component to scope that action's update to it:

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

`wire:island` works alongside any action directive (`wire:click`, `wire:submit`, etc), scoping that specific action's response to the named island instead of the whole component.

### Islands Sharing The Same Name Render As a Group

If more than one `@island(...)` block in the same component uses the same name, they're linked — triggering one via `wire:island` updates all of them together:

```edge
@island('revenue')
  <div class="sidebar">Revenue: {{ revenue }}</div>
@endisland

@island('revenue')
  <div class="header">Revenue: {{ revenue }}</div>
@endisland

<button type="button" wire:click="$refresh" wire:island="revenue">
  Refresh revenue
</button>
```

Both come back in the same response and update together.

## Append and Prepend Modes

Instead of replacing an island's content entirely, `.append`/`.prepend` add new content to the end/beginning — useful for infinite scroll or activity feeds:

```edge
<div>
  @island('feed')
    @each(activity in activities)
      <div wire:key="{{ activity.id }}">{{ activity.title }}</div>
    @end
  @endisland

  <button type="button" wire:click="loadMore" wire:island.append="feed">
    Load more
  </button>
</div>
```

Available modes: `wire:island.append` and `wire:island.prepend`. Without either, the default is `wire:island.morph` (implicit — content is diffed/replaced in place).

## Nested Islands

Islands can be nested inside each other:

```edge
@island('revenue')
  <div>
    Total revenue: {{ revenue }}

    @island('breakdown')
      <div>
        Monthly breakdown: {{ monthlyBreakdown }}
        <button type="button" wire:click="$refresh">Refresh breakdown</button>
      </div>
    @endisland

    <button type="button" wire:click="$refresh">Refresh revenue</button>
  </div>
@endisland
```

"Refresh revenue" updates only the outer island; "Refresh breakdown" updates only the inner one — each button's click is scoped to whichever island directly contains it, no `wire:island` attribute needed for either.

When the outer island re-renders, the inner one is skipped by default (same freeze [`always`/no-options islands already apply](#always-opt-out-of-the-freeze) to any unrelated update) — refreshing "revenue" doesn't touch "breakdown"'s content on the client, even though the outer's whole region morphs.

## Triggering Islands From JavaScript

`wire:island` only works alongside a Livewire action directive. From Alpine or plain JS, use `$wire.$island(name)`:

```edge
<button type="button" x-on:click="$wire.$island('feed').loadMore()">
  Load more
</button>
```

Pass `{ mode: 'append' }` (or `'prepend'`) as a second argument for the same effect as the `.append`/`.prepend` attribute modifiers:

```edge
<button type="button" x-on:click="$wire.$island('feed', { mode: 'append' }).loadMore()">
  Load more
</button>
```

Any `$wire` method works through `$island()`, including `$refresh()`, `$set()`, and `$toggle()`.

## Lazy and Defer Loading

An island can defer its own first render independently of the rest of the component — useful when one part of a page is expensive but the rest should show immediately.

`lazy` waits until the island scrolls into the viewport (an intersection observer, same trigger [component-level `@lazy()`](lazy) uses); `defer` loads right after the initial page load regardless of visibility. Both need a nested `@placeholder`/`@endplaceholder` block for the loading state — it falls back to an empty `<div></div>` if omitted:

```edge
<div>
  @island('revenue', { lazy: true })
    @placeholder
      <div class="animate-pulse">Loading revenue…</div>
    @endplaceholder

    <div>Revenue: {{ revenue }}</div>
  @endisland
</div>
```

```edge
@island('revenue', { defer: true })
  @placeholder
    <div class="animate-pulse">Loading…</div>
  @endplaceholder

  <div>Revenue: {{ revenue }}</div>
@endisland
```

> Options are a JS object, not Blade's named-argument syntax — `@island('revenue', { lazy: true })`, matching how `@livewire('name', params, { lazy: true })` already takes its options.

Once loaded, the island keeps rendering its real content on every later re-render of the component too — the loaded state persists across requests, it isn't re-shown as a placeholder just because something else on the page updated.

Unlike [component-level lazy loading](lazy), an island lives inside the same component's DOM tree rather than being a separate component with its own snapshot — so there's no separate "mount" request. Loading is just a normal `wire:island`-scoped call, fired by the placeholder's `x-intersect`/`x-init`: `$wire.$island('revenue').$refresh()`. Note the `.$refresh()` — `$wire.$island(name)` on its own only stashes island-scoping metadata for the *next* action call and returns `$wire`, it does not dispatch a request by itself; the server responds with that one island's real content the same way any other island-scoped call does.

`@computed()` values backing lazy/defer islands are evaluated only when the island's real content renders. Placeholder renders do not pay that cost; the value remains memoized once read during a request.

### `skip`: No Auto-Trigger

`{ skip: true }` uses the same placeholder mechanism as `lazy`/`defer`, but without an automatic trigger — the island stays on its placeholder until something inside it (or a `wire:island`-scoped action anywhere else) explicitly loads it:

```edge
@island('revenue', { skip: true })
  @placeholder
    <button type="button" wire:click="$refresh">Load revenue</button>
  @endplaceholder

  <div>Revenue: {{ revenue }}</div>
@endisland
```

The button doesn't need a `wire:island` attribute — anything inside a `@placeholder` is already inside that island's own fragment, so its actions are scoped to it automatically, the same way clicks inside already-loaded island content are.

## Polling An Island

`wire:poll` placed inside an `@island` scopes the poll to just that island — the rest of the component doesn't re-render on that interval:

```edge
@island('revenue')
  <div wire:poll.3s>
    Revenue: {{ revenue }}
  </div>
@endisland
```

No special syntax needed — `wire:poll` triggers an action the same way any directive does, and it inherits island-scoping the same way a click inside the island already does: any action originating from inside an `@island` block is scoped to it automatically.

## Considerations

While islands provide powerful isolation, keep the following in mind.

### Data Scope

Islands have access to the component's properties and computed properties, same as the rest of the template. Unlike the official directive — which extracts an island's markup into its own compiled template and, as a result, can't see `@php`-declared local variables or the surrounding `@foreach`/`@if`'s loop variable — this port compiles `@island(...)...@endisland` inline as part of the same Edge render function as everything around it. So loop and conditional variables from an enclosing `@each`/`@if` **are** visible inside an island here, and `@each`/`@if` can wrap an `@island` (or sit inside one) without restriction:

```edge
@each(activity in activities)
  <div wire:key="{{ activity.id }}">
    @island(`activity-${activity.id}`)
      {{ activity.title }}
    @endisland
  </div>
@end
```

### State Synchronization

Island-scoped requests and whole-component requests can both be in flight at the same time, and both can mutate the same component state. If more than one request is in flight simultaneously, the last response to land wins — whichever memo/state it carries overwrites what an earlier-firing (but later-arriving) request already applied. Keep this in mind for actions that mutate shared state from inside an island while the rest of the component can also be updating it.

### When To Use Islands

Islands pay off most for:

- Expensive computations or queries that shouldn't block the initial page load (pair with `lazy`/`defer`)
- Independent regions with their own interactions (a feed, a widget) that don't need to affect the rest of the component
- Updates that should touch only a portion of the UI (polling a stat, refreshing a chart)
- Large components where re-rendering the whole thing on every action is a measurable bottleneck

They're not necessary for static content, tightly coupled UI, or components that already render quickly as a whole.

## See Also

- [Nesting Components](understanding-nesting): an alternative approach using real child components
- [Lazy Loading](lazy): defer loading of expensive content component-wide
- [Computed Properties](computed-properties): memoize expensive island content
- [`@island`](directive-island): the tag's parameters and options reference
