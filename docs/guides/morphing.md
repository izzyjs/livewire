# Morphing

When a Livewire component updates the browser's DOM, it does so in an intelligent way we call "morphing".

Rather than replacing entire HTML sections, Livewire dynamically compares the current HTML with the new HTML returned from the server, identifies the differences, and makes surgical changes to the DOM only in the places where changes are needed.

This has two big benefits:

- Things like event listeners, focus state, scroll position, and form input values are preserved across updates.
- Only the parts of the page that actually changed are touched, which keeps updates fast.

Under the hood, this port vendors [Alpine's morph plugin](https://alpinejs.dev/plugins/morph) directly into the client bundle (`packages/livewire/assets/livewire.js`) and drives it from `morph()`/`morphFragment()`, which call `Alpine.morph()`/`Alpine.morphBetween()` with the component's outgoing and incoming HTML.

## How morphing works

Take a `Todos` component:

```ts
// app/livewire/todos.ts
import { Component } from '@dabolus/adonisjs-livewire'

export default class Todos extends Component {
  todo = ''
  todos = ['first', 'second']

  add() {
    this.todos.push(this.todo)
    this.todo = ''
  }
}
```

```edge
<form wire:submit="add">
  <ul>
    @each((item, index) in todos)
      <li wire:key="{{ index }}">{{ item }}</li>
    @end
  </ul>

  <input wire:model="todo">
</form>
```

When this component first renders, its HTML looks something like this:

```html
<form wire:submit="add">
  <ul>
    <li>first</li>
    <li>second</li>
  </ul>

  <input wire:model="todo">
</form>
```

Now, imagine a user types "third" into the text input and presses "Enter". Livewire will re-render the component's template on the server with the new todo item added, resulting in the following HTML:

```html
<form wire:submit="add">
  <ul>
    <li>first</li>
    <li>second</li>
    <li>third</li>
  </ul>

  <input wire:model="todo">
</form>
```

When Livewire receives this new HTML, instead of replacing the entire DOM tree, it walks both trees side by side and finds that a new `<li>third</li>` needs to be appended to the `<ul>`. Every other element is left untouched, so the `<input>`'s value, focus state, and any Alpine component state elsewhere on the page survive the update.

## Morphing shortcomings

Because morphing works by comparing the previous and new HTML structurally, there are cases where it can get confused about what changed. Livewire ships a few mitigations for the most common ones.

### Inserting intermediate elements

Consider a `CreatePost` component:

```edge
<form wire:submit="save">
  <div>
    <input wire:model="title">
  </div>

  @if(errors.has('title'))
    <div>{{ errors.first('title') }}</div>
  @end

  <div>
    <button>Save</button>
  </div>
</form>
```

When validation fails, a new `<div>` appears in the middle of the template. Comparing the "before" and "after" HTML side-by-side, Livewire doesn't inherently know whether to change the existing `<div>` in-place, or insert the new `<div>` in the middle:

```html
<!-- Before -->
<div>
  <input>
</div>

<div>
  <button>Save</button>
</div>
```

```html
<!-- After -->
<div>
  <input>
</div>

<div>Error: title is required</div>

<div>
  <button>Save</button>
</div>
```

If Livewire guesses wrong and morphs the last `<div>` (the one containing the "Save" button) into the error message, instead of inserting a brand new element, the consequences can include:

- Event listeners attached to the "Save" button being lost
- Component or Alpine state being applied to the wrong element
- Nested components being reset or duplicated

### Internal look-ahead

To avoid the scenario above in simple cases, Livewire's morphing implementation does an additional look-ahead step: before changing an element, it peeks at subsequent siblings to see if one of them matches the incoming element more closely, and prefers inserting/removing elements over blindly morphing them out of place.

This look-ahead helps with straightforward cases, but it isn't foolproof for deeply nested or highly dynamic conditional blocks — which is what the next two mitigations are for.

### Wrapping conditionals

The most reliable fix — and the one this project's docs recommend — is to wrap conditional blocks in their own persistent element, so the number and position of top-level elements never changes between renders:

```edge
<form wire:submit="save">
  <div>
    <input wire:model="title">
  </div>

  <div>
    @if(errors.has('title'))
      <div>{{ errors.first('title') }}</div>
    @end
  </div>

  <div>
    <button>Save</button>
  </div>
</form>
```

Now the wrapping `<div>` is always present, whether or not the error message inside it is rendered, so morphing never has to guess whether an element was inserted or changed.

### Automatic Morph Comment Markers

At compile time, **adonisjs-livewire**'s Edge compiler automatically injects `<!--[if BLOCK]><![endif]-->` and `<!--[if ENDBLOCK]><![endif]-->` HTML comment markers around every `@if`, `@elseif`, `@else`, `@unless`, `@each`, and `@for` block.

These markers instruct the client-side morphing engine on the precise boundaries of dynamic sections and list items, preventing DOM confusion when inserting or removing elements.

If you ever need to disable automatic marker injection, configure `injectMorphMarkers: false` in `config/livewire.ts`:

```ts
// config/livewire.ts
import { defineConfig } from 'adonisjs-livewire'

export default defineConfig({
  injectMorphMarkers: false,
})
```

### Bypassing morphing with `wire:replace`

For elements where you'd rather Livewire skip diffing entirely and just swap the DOM outright, add [`wire:replace`](wire-replace) to the element:

```edge
<div wire:replace>
  @if(errors.has('title'))
    <div>{{ errors.first('title') }}</div>
  @end
</div>
```

`wire:replace` tells the morphing engine to replace all children of the element (or, with [`wire:replace.self`](wire-replace), the element itself) instead of attempting to morph the existing elements — trading granular diffing for a guaranteed-correct swap.

## See also

- [Hydration](hydration): how component state survives the dehydrate/hydrate cycle that produces the "before" and "after" HTML morphing compares
- [Components](components): how components render and re-render
- [wire:replace](wire-replace): bypass morphing for specific elements
