# Loading States

When a user interacts with your Livewire components, providing visual feedback during network requests is essential for a good user experience. **adonisjs-livewire** automatically adds a `data-loading` attribute to any element that triggers a network request, making it easy to style loading states with plain CSS or Tailwind.

> Livewire also provides the [`wire:loading`](wire-loading) directive for toggling elements during requests. While `wire:loading` is simpler for basic show/hide scenarios, it has more limitations (requiring `wire:target` for specificity, doesn't compose as well with events dispatched across components, etc.). For most use cases, prefer the `data-loading` selectors demonstrated in this guide.

## Basic Usage

Livewire automatically adds a `data-loading` attribute to any element that triggers a network request. This lets you style loading states directly with CSS or Tailwind, without reaching for `wire:loading` directives at all. Here's a button using `wire:click`:

```edge
<button wire:click="save" class="data-loading:opacity-50">
  Save Changes
</button>
```

When the button is clicked and the request is in-flight, it automatically becomes semi-transparent thanks to the `data-loading` attribute being present on the element.

## How It Works

The `data-loading` attribute is automatically added to elements that trigger network requests, including:

- Actions: `wire:click="save"`
- Form submissions: `wire:submit="create"`
- Property updates: `wire:model.live="search"`
- Events: `wire:click="$dispatch('refresh')"`

Importantly, the attribute is added even when dispatching events that are handled by other components:

```edge
<button wire:click="$dispatch('refresh-stats')">
  Refresh
</button>
```

Even though the event is picked up by a different component, the button that dispatched it still receives the `data-loading` attribute for the duration of the request.

## Styling with Tailwind

Tailwind v4 and above provides powerful selectors for working with the `data-loading` attribute.

### Basic Styling

Use Tailwind's `data-loading:` variant to apply styles while an element is loading:

```edge
<button wire:click="save" class="data-loading:opacity-50">
  Save
</button>
```

### Showing Elements During Loading

To show an element only while loading is active, use the `not-data-loading:hidden` variant:

```edge
<button wire:click="save">
  Save
</button>
<span class="not-data-loading:hidden">
  Saving...
</span>
```

This is preferred over `hidden data-loading:block` because it works regardless of the element's display type (flex, inline, grid, etc.).

### Styling Children

```edge
<button wire:click="save">
  <span class="in-data-loading:hidden">Save</span>
  <span class="not-in-data-loading:hidden">Saving...</span>
</button>
```

> The `in-data-loading:` variant triggers if **any** ancestor element (no matter how far up the tree) has the `data-loading` attribute. This can lead to unexpected behavior if you have nested loading states.

### Styling Parents

Style parent elements when they contain a child with `data-loading` using the `has-data-loading:` variant:

```edge
<div class="has-data-loading:opacity-50">
  <button wire:click="save">Save</button>
</div>
```

When the button is clicked, the entire parent `div` becomes semi-transparent.

### Styling Siblings

Style sibling elements with Tailwind's `peer` utility and the `peer-data-loading:` variant:

```edge
<div>
  <button wire:click="save" class="peer">
    Save
  </button>
  <span class="peer-data-loading:opacity-50">
    Saving...
  </span>
</div>
```

### Complex Selectors

For more advanced needs, use arbitrary variants to target specific elements:

```edge
<!-- Style all direct children when loading -->
<div class="[&[data-loading]>*]:opacity-50" wire:click="save">
  <span>Child 1</span>
  <span>Child 2</span>
</div>

<!-- Style specific descendant elements -->
<button class="[&[data-loading]_.icon]:animate-spin" wire:click="save">
  <svg class="icon"><!-- spinner --></svg>
  Save
</button>
```

Learn more about state variants and arbitrary selectors in the Tailwind CSS documentation.

## Advantages Over `wire:loading`

The `data-loading` attribute approach offers several advantages over the [`wire:loading`](wire-loading) directive:

1. **No targeting needed** — unlike `wire:loading`, which often requires `wire:target` to specify which action to respond to, `data-loading` is automatically scoped to the element that triggered the request.
2. **More elegant styling** — Tailwind's variant system gives a cleaner, more declarative way to style loading states directly in your markup.
3. **Works with events** — the attribute is added even when dispatching events handled by other components, which is difficult to achieve with `wire:loading` alone.
4. **Better composition** — styling with Tailwind variants composes more naturally with other utility classes and states.

> The `in-data-loading:`, `has-data-loading:`, `peer-data-loading:`, and `not-data-loading:` variants require Tailwind CSS v4 or above. If you're on an earlier version of Tailwind, target the `data-loading` attribute with the plain `data-loading:` variant, or with standard CSS.

## Using with Plain CSS

If you're not using Tailwind, target the `data-loading` attribute with standard CSS:

```css
[data-loading] {
  opacity: 0.5;
}

button[data-loading] {
  background-color: #ccc;
}
```

You can also style child elements:

```css
[data-loading] .loading-text {
  display: inline;
}

[data-loading] .default-text {
  display: none;
}
```

## See Also

- [wire:loading](wire-loading): show and hide elements during requests, with delay thresholds and display modifiers
- [wire:submit](wire-submit): automatic form disabling during submission
- [Actions](actions): display feedback while an action is processing
- [Forms](forms): indicate form submission progress
- [Lazy Loading](lazy): loading states for lazily-rendered components
