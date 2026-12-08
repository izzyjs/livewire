# wire:bind

The `wire:bind` directive dynamically binds HTML attributes to component properties or Alpine expressions. Unlike Edge's `@attr` syntax, `wire:bind` updates the attribute reactively on the client without requiring a full server round-trip.

If you are familiar with Alpine's `:attr` shorthand (`x-bind`), the two are essentially the same under the hood — `wire:bind` uses the same mechanism.

## Basic Usage

```edge
<input wire:model="message" wire:bind:class="message.length > 240 && 'text-red-500'">
```

As the user types, `wire:bind:class` reacts to the message length and applies the class instantly on the client.

## Common Use Cases

### Binding Styles

```edge
<div wire:bind:style="{ 'color': textColor, 'font-size': fontSize + 'px' }">
  Styled text
</div>
```

### Binding `href`

```edge
<a wire:bind:href="url">Dynamic link</a>
```

### Binding `disabled` State

```edge
<button wire:bind:disabled="isArchived">Delete</button>
```

### Binding `data-*` Attributes

```edge
<div wire:bind:data-count="count">...</div>
```

## Reference

```edge
wire:bind:{attribute}="expression"
```

Replace `{attribute}` with any valid HTML attribute name (e.g. `class`, `style`, `href`, `disabled`, `data-*`).

This directive has no modifiers.
