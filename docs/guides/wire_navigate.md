# wire:navigate

The `wire:navigate` directive enables single-page application (SPA) style navigation for anchor (`<a>`) links. Instead of a full browser page reload, Livewire fetches the target page in the background and swaps the current page's URL, `<title>`, and `<body>` contents — resulting in faster, smoother transitions.

## Basic Usage

```edge
<a href="/dashboard" wire:navigate>Dashboard</a>
<a href="/posts" wire:navigate>Posts</a>
<a href="/users" wire:navigate>Users</a>
```

Only same-origin links are handled by `wire:navigate`. External links, links with a `target` other than `_self`, download links, and non-HTTP URLs (`mailto:`, `tel:`, etc.) fall back to default browser behavior.

For the full guide on SPA navigation — including redirects, JavaScript hooks, script evaluation, and the progress bar — see [Navigate](navigate).

## Styling Active Links with `data-current`

Livewire automatically adds a `data-current` attribute to any `wire:navigate` link whose `href` matches the current page URL. The attribute is added and removed as users navigate between pages, so you can style active nav links with CSS or Tailwind without any extra directive:

```edge
<nav wire:navigate>
  <a href="/dashboard" class="data-current:font-bold data-current:text-zinc-800">Dashboard</a>
  <a href="/posts" class="data-current:font-bold data-current:text-zinc-800">Posts</a>
  <a href="/users" class="data-current:font-bold data-current:text-zinc-800">Users</a>
</nav>
```

Or with plain CSS:

```css
[data-current] {
  font-weight: bold;
  color: #18181b;
}
```

To disable `data-current` on a specific link while keeping `wire:navigate`, add `wire:current.ignore`:

```edge
<a href="/posts" wire:navigate wire:current.ignore>Posts</a>
```

> Using `data-current` directly is the simplest approach. If you need class names that aren't expressible as CSS data-attribute selectors, see [`wire:current`](wire-current) for an alternative directive-based syntax.

## Prefetching Pages on Hover

By default, Livewire uses a gentle prefetch strategy: it starts fetching the page when the user presses down on the mouse button, and the time between press and lift is often enough to load the page.

For a more aggressive approach, add the `.hover` modifier to prefetch the page after the user hovers over the link for 60 milliseconds:

```edge
<a href="/posts" wire:navigate.hover>Posts</a>
```

> **Prefetching on hover increases server usage.** Not all users click a link they hover over, so `.hover` may request pages that are never used. Livewire mitigates this by waiting 60 ms before prefetching.

## See Also

- [Navigate](navigate): complete guide to SPA navigation
- [wire:current](wire-current): highlight the currently active navigation link
- [@persist](directive-persist): persist elements across page navigations

## Reference

```edge
wire:navigate
```

### Modifiers

| Modifier | Description |
| --- | --- |
| `.hover` | Prefetches the page when the user hovers over the link |
