# wire:current

The `wire:current` directive enables detection and styling of the currently active link on a page.

## Basic Usage

A navbar with three links, each using `wire:current` to apply highlight classes when the URL matches:

```edge
<nav>
  <a href="/dashboard" wire:navigate wire:current="font-bold text-zinc-800">Dashboard</a>
  <a href="/posts" wire:navigate wire:current="font-bold text-zinc-800">Posts</a>
  <a href="/users" wire:navigate wire:current="font-bold text-zinc-800">Users</a>
</nav>
```

When visiting `/posts`, that link receives the `font-bold text-zinc-800` classes. `wire:current` works out of the box with `wire:navigate` links and page changes — it automatically adds a `data-current` attribute to matching links alongside the specified classes.

You can also style active links with plain CSS or Tailwind's `data-current:` variant using the `data-current` attribute instead of (or alongside) the class list:

```edge
<a href="/dashboard" wire:navigate data-current="true" class="text-zinc-400 data-[current]:font-bold data-[current]:text-zinc-800">
  Dashboard
</a>
```

## Exact Matching

By default, `wire:current` uses partial matching — a link pointing to `/posts` also activates on `/posts/1`. To restrict to an exact URL match, use the `.exact` modifier:

```edge
<nav>
  <a href="/" wire:navigate wire:current.exact="font-bold">Dashboard</a>
</nav>
```

This prevents the Dashboard link from highlighting when visiting `/posts`.

## Strict Matching

By default, `wire:current` removes trailing slashes before comparison so `/posts` and `/posts/` are treated as equal. The `.strict` modifier forces strict string comparison including trailing slashes:

```edge
<nav>
  <a href="/posts/" wire:navigate wire:current.strict="font-bold">Posts</a>
</nav>
```

## Troubleshooting

If `wire:current` fails to detect the current link, verify:

- At least one Livewire component exists on the page, or `@livewireScripts` is hardcoded in the layout
- The link element has an `href` attribute

## Reference

### Directive Syntax

```
wire:current="classes"
```

### Modifiers

| Modifier | Description |
|----------|-------------|
| `.exact` | Uses exact path matching instead of partial matching |
| `.strict` | Forces strict path comparison including trailing slashes |
