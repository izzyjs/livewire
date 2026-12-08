# wire:replace

Livewire's DOM diffing is useful for updating existing elements on your page, but occasionally you may need to force some elements to render from scratch to reset internal state.

In these cases, you can use the `wire:replace` directive to instruct Livewire to skip DOM diffing on the children of an element, and instead completely replace the content with the new elements from the server.

This is most useful when working with third-party JavaScript libraries and custom web components, or when element re-use could cause problems by keeping stale state.

## Basic Usage

Add `wire:replace` to an element whose children should be fully replaced on every Livewire update rather than morphed:

```edge
<div wire:replace>
  {{-- This custom element has its own internal state that must reset on each render --}}
  <json-viewer>{{ jsonEncode(someProperty) }}</json-viewer>
</div>
```

When Livewire updates the component, elements marked with `wire:replace` bypass DOM morph diffing -- their `innerHTML` is swapped directly from the new server snapshot.

## `wire:replace.self`

By default `wire:replace` replaces only the element's **children**. Add the `.self` modifier to replace the element itself as well (using `outerHTML` swap):

```edge
<div x-data="{ open: false }" wire:replace.self>
  {{-- The Alpine "open" state is reset to false on each render --}}
</div>
```

This is useful when you need the wrapping element itself to be fresh on every update, for example to reset Alpine or other client-side state bound to that element.

## Reference

```edge
wire:replace[.self]
```

### Modifiers

| Modifier | Description                                                        |
| -------- | ------------------------------------------------------------------ |
| `.self`  | Replace the element itself and all children instead of just children |
