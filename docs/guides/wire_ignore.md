# wire:ignore

The `wire:ignore` directive instructs Livewire's DOM morphing engine to skip morphing an element and its children during component re-renders. This is essential when integrating third-party JavaScript libraries (such as Chart.js, Flatpickr, Select2, or Quill) that mutate the DOM directly.

## Basic Usage

Add `wire:ignore` to the container element managed by a third-party library:

```edge
<div wire:ignore>
  <input type="text" id="datepicker" wire:model="date" />
</div>

<script>
  flatpickr('#datepicker')
</script>
```

When Livewire updates component HTML, elements with `wire:ignore` are preserved in place without being overwritten by server DOM diffing.

## Modifiers

### `wire:ignore.self`

Ignore changes to the container element itself while continuing to morph child elements:

```edge
<div wire:ignore.self class="select-container">
  <select wire:model="category">
    @each(cat in categories)
      <option value="{{ cat.id }}">{{ cat.name }}</option>
    @end
  </select>
</div>
```

### `wire:ignore.children`

The inverse: keep morphing the container element itself, but ignore all of its children (useful when a third-party library only manages the inner contents, not the wrapper).
