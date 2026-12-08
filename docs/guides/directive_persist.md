# @persist

The `@persist` directive preserves a DOM element across [`wire:navigate`](wire-navigate) page transitions instead of destroying and recreating it — an audio player keeps playing, a chat widget keeps its state, an expensive third-party widget doesn't reinitialize.

## Basic usage

Wrap an element with `@persist` and give it a unique key to preserve it across page visits:

```edge
@persist('player')
  <audio src="{{ episode.file }}" controls></audio>
@endpersist
```

When navigating to a new page that also contains a persisted element with the same key, Livewire reuses the existing DOM element instead of creating a new one. For an audio player, this means playback continues uninterrupted.

> `@persist` only works when navigation is handled by `wire:navigate`. A regular full page load always recreates the DOM — there's no persistence mechanism outside `wire:navigate`'s client-side page swap.

## Common use cases

**Audio/video players**

```edge
@persist('podcast-player')
  <audio src="{{ episode.audioUrl }}" controls></audio>
@endpersist
```

**Chat widgets**

```edge
@persist('support-chat')
  <div id="chat-widget">
    <!-- Chat interface... -->
  </div>
@endpersist
```

**Third-party widgets**

```edge
@persist('analytics-widget')
  <div id="analytics-dashboard">
    <!-- Complex widget that's expensive to initialize... -->
  </div>
@endpersist
```

## Placement in layouts

Persisted elements should typically be placed outside Livewire components, commonly in your main layout — the point is for the element to exist, under the same key, across every page it should survive navigating between:

```edge
{{-- resources/views/layouts/main.edge --}}
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <title>{{ title ?? 'My App' }}</title>

    @livewireStyles
  </head>
  <body>
    <main>
      {{{ await $slots.main() }}}
    </main>

    @persist('player')
      <audio src="{{ episode.file }}" controls></audio>
    @endpersist

    @livewireScripts
  </body>
</html>
```

## Preserving scroll position

For scrollable persisted elements, add `wire:navigate:scroll` to maintain scroll position across navigations:

```edge
@persist('scrollable-list')
  <div class="overflow-y-scroll" wire:navigate:scroll>
    <!-- Scrollable content... -->
  </div>
@endpersist
```

## Active link highlighting

Inside persisted elements, use [`wire:current`](wire-current) instead of server-side conditionals to highlight active links — a persisted nav bar isn't re-rendered on every visit, so it can't rely on the server telling it which link is active:

```edge
@persist('navigation')
  <nav>
    <a href="/dashboard" wire:navigate wire:current="font-bold">Dashboard</a>
    <a href="/posts" wire:navigate wire:current="font-bold">Posts</a>
    <a href="/users" wire:navigate wire:current="font-bold">Users</a>
  </nav>
@endpersist
```

## How it works

`@persist` only emits markup — it compiles to `<div x-persist="key">...</div>` wrapping its content. The actual behavior is handled entirely client-side, the same way `wire:transition` hooks into the View Transitions API without any server involvement. When navigating with `wire:navigate`:

1. Livewire looks for elements with matching `x-persist` keys on both the current and destination page.
2. If found, the existing DOM node is moved into its place on the new page instead of a new one being rendered.
3. The element's state, event listeners, and Alpine data are preserved, since it's the same node — not a re-created one.

## Dynamic keys

The key is a normal Edge expression, so it can reference a variable instead of a string literal:

```edge
@persist(playerKey)
  <audio src="{{ episode.file }}" controls></audio>
@endpersist
```

## Reference

```edge
@persist(key)
  <!-- Content -->
@endpersist
```

| Parameter | Type     | Default    | Description                                                       |
| --------- | -------- | ---------- | ------------------------------------------------------------------|
| `key`     | `string` | *required* | A unique key identifying the element to persist across navigations |

## Related

- [`wire:navigate`](wire-navigate): the SPA-style page transitions `@persist` depends on.
- [`wire:current`](wire-current): highlights active links inside persisted navigation without server round-trips.
- [`wire:transition`](wire-transition): animates a DOM morph; a different concern from `@persist` keeping an element's identity across navigation.
