# Teleport (`x-teleport`)

**adonisjs-livewire** supports DOM element teleportation using Alpine.js's built-in `x-teleport` directive. Teleportation allows you to render HTML markup within a Livewire component template while dynamically placing the rendered DOM elements in another section of the document (such as appending a modal dialog directly to `<body>`) — solving z-index/`overflow` stacking-context problems that nested dialogs otherwise run into.

## Basic Usage

To teleport content, wrap your HTML markup in a `<template>` tag decorated with `x-teleport="<CSS-selector>"`:

```edge
<div>
  <button wire:click="$toggle('showModal')">Open Modal</button>

  @if(showModal)
    <template x-teleport="body">
      <div class="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
        <div class="bg-white p-6 rounded-lg shadow-xl max-w-md w-full">
          <h2 class="text-xl font-bold">Modal Title</h2>
          <p class="mt-2 text-gray-600">Modal content rendered outside component root...</p>
          <button wire:click="$toggle('showModal')" class="mt-4 btn btn-secondary">
            Close
          </button>
        </div>
      </div>
    </template>
  @endif
</div>
```

When `showModal` evaluates to `true`, Alpine teleports the `<template>` contents directly into the `<body>` element while maintaining Livewire event listeners and state binding. At runtime, the teleported markup is moved right before the closing `</body>` tag:

```html
<body>
  <!-- ... -->

  <div class="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
    <div class="bg-white p-6 rounded-lg shadow-xl max-w-md w-full">
      ...
    </div>
  </div>
</body>
```

> The selector passed to `x-teleport` can be any string you would normally pass into `document.querySelector()`.

> ⚠️ Teleporting only works with a **single root element** — make sure the `<template>` wraps exactly one element.

> ⚠️ Only teleport HTML **outside** your components. Teleporting to `<body>` (or another element outside the component) works fine; teleporting to another element *inside* the same component is not supported.

## Teleporting to Custom Target Selectors

Pass any valid CSS selector string to `x-teleport`:

```edge
{{-- Target element elsewhere in layout --}}
<div id="slideover-container"></div>

{{-- Inside Livewire Component --}}
<template x-teleport="#slideover-container">
  <div class="slideover-panel">
    <h3>Slideover Content</h3>
  </div>
</template>
```

## The `@teleport` shorthand

Writing `<template x-teleport="...">` by hand works everywhere, but this project also ships a `@teleport('<selector>') ... @endteleport` Edge tag that expands to exactly the same markup:

```edge
@teleport('body')
  <div class="modal">...</div>
@endteleport
```

See [`@teleport`](directive-teleport) for the full writeup of that tag — the two constraints above (single root element, target outside the component) apply to it identically, since it compiles down to the same `<template x-teleport="...">` shape described on this page.

## Livewire Morphing & Navigation Integration

Livewire's DOM morphing engine and SPA navigation client automatically handle teleported elements:

1. **DOM Morphing**: When Livewire updates component state, DOM diffing correctly updates teleported elements without breaking their teleport target location.
2. **SPA Navigation (`wire:navigate`)**: When navigating between pages using `wire:navigate`, Livewire cleans up or re-homes teleported elements seamlessly without leaving orphan DOM nodes on the page.
