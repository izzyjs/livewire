# wire:show

The `wire:show` directive toggles an element's visibility using CSS (`display: none`) rather than removing the element from the DOM entirely. The element stays in the page but hidden, enabling smoother transitions without server round-trips.

This differs from `@if`, which removes elements from the DOM tree completely.

## Basic Usage

A common pattern is toggling a modal controlled by a Livewire [property](properties):

```edge
<div>
  <button x-on:click="$wire.showModal = true">New Post</button>

  <div wire:show="showModal">
    <form wire:submit="save">
      <textarea wire:model="content"></textarea>

      <button type="submit">Save Post</button>
    </form>
  </div>
</div>
```

Clicking "New Post" shows the modal instantly -- no server round-trip. After saving, the component sets `showModal` back to `false` and the modal hides.

You can also use Alpine data as the expression:

```edge
<div x-data="{ showDetails: false }">
  <button @click="showDetails = !showDetails">Toggle Details</button>

  <div wire:show="showDetails">
    <p>Detailed information section...</p>
  </div>
</div>
```

## Using Transitions

Since `wire:show` only toggles CSS `display`, Alpine's `x-transition` directives work alongside it for smooth show/hide animations:

```edge
<div>
  <button x-on:click="$wire.showModal = true">New Post</button>

  <div wire:show="showModal" x-transition.duration.500ms>
    <form wire:submit="save">
      <textarea wire:model="content"></textarea>
      <button type="submit">Save Post</button>
    </form>
  </div>
</div>
```

The `x-transition` classes above create a fade and scale effect on show/hide. See the [Alpine.js x-transition documentation](https://alpinejs.dev/directives/transition) for all available transition options.

## Reference

```edge
wire:show="expression"
```

The expression is evaluated as a boolean. Any Alpine or Livewire property that resolves to `true` or `false` works.
