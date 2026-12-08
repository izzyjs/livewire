# wire:ref

Refs in Livewire provide a way to name, then target an individual element or component inside Livewire. They are useful for dispatching events or streaming content to a specific element. They serve as a tidy alternative — but conceptually similar — to using classes or IDs to target elements.

Use-cases include:

- Targeting an element using `$refs`
- Dispatching an event to a specific element or component
- Streaming content to a specific element

## Accessing DOM elements

When `wire:ref` is added to an HTML element, it can be accessed via the `$refs` magic property.

`wire:ref` acts as an alias for Alpine's `x-ref` directive, so all `$refs` lookups work exactly the same way.

A character counter updating in real-time:

```edge
<div>
  <textarea
    wire:model="message"
    wire:ref="message"
  ></textarea>

  Characters: <span wire:ref="count">0</span>
</div>

<script>
  document.addEventListener('alpine:init', () => {
    const textarea = document.querySelector('[wire\\:ref="message"]')
    const count = document.querySelector('[wire\\:ref="count"]')

    textarea.addEventListener('input', (e) => {
      count.textContent = e.target.value.length
    })
  })
</script>
```

Focus an input on button click:

```edge
<div x-data>
  <input type="text" wire:ref="searchInput" placeholder="Search..." />

  <button @click="$refs.searchInput.focus()">
    Focus Search Input
  </button>
</div>
```

## Dispatching events

Refs help target specific elements or child components within Livewire's event system.

The client-side event dispatch system supports routing events to a specific ref. When the server dispatches an event with a ref target, the client resolves the ref and delivers the event only to that element:

```ts
// In your component class
import { BaseComponent } from '@anthropic/livewire'

export default class Modal extends BaseComponent {
  isOpen = false

  getListeners() {
    return {
      close: 'onClose',
    }
  }

  onClose() {
    this.isOpen = false
  }
}
```

```edge
{{-- Modal component --}}
<div wire:show="isOpen">
  {{ $slot }}
</div>
```

```edge
{{-- Parent component --}}
<div>
  <livewire:modal wire:ref="modal">
    <button wire:click="save">Save</button>
  </livewire:modal>
</div>
```

## Dynamic refs

Refs work in loops and other dynamic contexts. Each iteration can register a unique ref:

```edge
@each(user in users)
  <livewire:modal
    :wire:key="user.id"
    :wire:ref="'user-modal-' + user.id"
  >
    {{-- modal content --}}
  </livewire:modal>
@end
```

Dynamic refs are useful when you need to target a specific instance of a repeated component, for example to open a particular modal from a list.

## Scoping behavior

Refs are scoped to the current component. You can target any element within the component but not elements in other components on the page. If multiple elements share the same ref name within a component, the first one encountered is used.

## Reference

```edge
wire:ref="name"
```

This directive has no modifiers.
