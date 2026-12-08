# wire:dirty

Livewire supports real-time updates beyond traditional form submissions. Forms with unsaved input are considered "dirty" until a network request synchronizes state with the server.

The `wire:dirty` directive lets you display visual indicators or apply custom CSS classes when client-side form values differ from the last server-side snapshot.

## Basic usage

Add `wire:dirty` to an element so it only appears when the component's client-side state has diverged from the server-side state:

```edge
<form wire:submit="save">
  <input type="text" wire:model="title" />

  <button type="submit">Save</button>

  <div wire:dirty>Unsaved changes...</div>
</form>
```

By default, non-input elements with `wire:dirty` are hidden (`display: none`) and automatically shown when the form state becomes dirty. After a commit (server round-trip) completes, the dirty indicator hides again.

### Removing elements

The `.remove` modifier reverses the default behavior: the element is shown by default and hidden when the state becomes dirty.

```edge
<button type="submit">
  <span wire:dirty.remove>Saved</span>
  <span wire:dirty>Unsaved changes...</span>
</button>
```

## Targeting property updates

Use `wire:target` alongside `wire:dirty` to restrict the dirty indicator to specific properties. This is useful when a component has multiple fields but you only want to flag certain ones:

```edge
<input type="text" wire:model.live.blur="title" />
<input type="text" wire:model.live.blur="slug" />

<span wire:dirty wire:target="title" class="text-xs text-amber-600">
  Title has unsaved changes.
</span>
```

You can target multiple properties by providing a comma-separated list or an array:

```edge
<span wire:dirty wire:target="title, slug">
  Title or slug has unsaved changes.
</span>
```

## Toggling classes

Use `.class` to toggle CSS classes on the element itself rather than showing/hiding a separate element:

```edge
<input
  type="text"
  wire:model="email"
  wire:dirty.class="border-amber-500 bg-amber-50"
  class="border border-gray-300 rounded p-2"
/>
```

When the user edits the input value, the `border-amber-500` and `bg-amber-50` classes are applied automatically until the next commit.

## Setting attributes

Use `.attr` to set an arbitrary HTML attribute when the state becomes dirty:

```edge
<button type="submit" wire:dirty.attr="disabled">Save</button>
```

## Using the $dirty expression

Livewire exposes a `$dirty` magic property that you can use with `wire:show` or in Alpine expressions for more granular control over dirty state.

### Check if the entire component is dirty

```edge
<div wire:show="$dirty">
  You have unsaved changes.
</div>
```

### Check if a specific property is dirty

Pass a property name to `$dirty()` to check only that property:

```edge
<div wire:show="$dirty('title')">
  Title has been modified.
</div>
```

This also works for nested properties:

```edge
<div wire:show="$dirty('user.name')">
  User name has been modified.
</div>
```

### Conditional logic based on dirty state

Inside Alpine expressions, call `$wire.$dirty()` to use the dirty state in conditional logic:

```edge
<div x-data>
  <button
    type="submit"
    :disabled="!$wire.$dirty('title')"
    class="bg-blue-500 text-white px-4 py-2 disabled:opacity-50"
  >
    Save
  </button>
</div>
```

## Reference

| Directive | Description |
|---|---|
| `wire:dirty` | Show element when component state is dirty |
| `wire:dirty` `wire:target="property"` | Show element only when specified property is dirty |

### Modifiers

| Modifier | Description |
|---|---|
| `.remove` | Reverse behavior: show by default, hide when dirty |
| `.class="class-name"` | Toggle CSS class(es) when dirty |
| `.attr="attribute"` | Set an HTML attribute when dirty |

### $dirty expression

| Expression | Description |
|---|---|
| `$dirty` | `true` if any tracked property has changed |
| `$dirty('property')` | `true` if the specified property has changed |
| `$dirty(['title', 'description'])` | `true` if any property in the array has changed |
