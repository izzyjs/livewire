# @teleport

Renders content in one place in the template but moves the actual DOM element to a different target on the page — useful for nested modals/dialogs, where a parent's `z-index` and overflow rules would otherwise clip or misposition a child dialog. Teleporting the dialog markup to `<body>` makes it a sibling of the parent instead of a descendant, sidestepping the stacking-context problem entirely.

```edge
<div>
  <!-- Modal -->
  <div x-data="{ open: false }">
    <button @click="open = !open">Toggle Modal</button>

    @teleport('body')
      <div x-show="open">
        Modal contents...
      </div>
    @endteleport
  </div>
</div>
```

At runtime, the teleported markup is moved to right before the closing `</body>` tag:

```html
<body>
  <!-- ... -->

  <div x-show="open">
    Modal contents...
  </div>
</body>
```

The argument is any CSS selector — the same string you'd pass to `document.querySelector()`.

> ⚠️ Teleporting only works with a **single root element**. Make sure `@teleport`/`@endteleport` wraps exactly one element.

> ⚠️ Only teleport HTML **outside** your components. Teleporting to `<body>` (or another element outside the component) works fine; teleporting to another element *inside* the same component is not supported.

## Equivalent raw syntax

`@teleport` is sugar over Alpine's native `x-teleport`, which this project has supported since before this tag existed — both produce identical output:

```edge
<template x-teleport="body">
  <div class="modal">...</div>
</template>
```

Reach for whichever you'd rather write; there's no behavior difference. See [Teleport (`x-teleport`)](teleport) for more on how teleported elements interact with Livewire's morphing and `wire:navigate`.
