# wire:offline

In real-time applications, providing visual feedback when a user's device loses internet connectivity can be valuable. For example, imagine a blogging platform where users might draft content without knowing that Livewire can't save it to the database.

Livewire offers the `wire:offline` directive. When added to an element inside a Livewire component, that element stays hidden by default and only becomes visible upon disconnection:

```edge
<div wire:offline>
  This device is currently offline.
</div>
```

The element automatically disappears once the network connection is restored.

## Toggling classes

The `.class` modifier enables adding a CSS class to an element when the user goes offline. The class is removed upon reconnection:

```edge
<div wire:offline.class="bg-red-300">
```

The `.remove` modifier lets you remove a class when a user loses connection. Here, `bg-green-300` is removed from the `<div>` during disconnection:

```edge
<div class="bg-green-300" wire:offline.class.remove="bg-green-300">
```

## Toggling attributes

The `.attr` modifier adds an HTML attribute during disconnection. This example disables a "Save" button while offline:

```edge
<button wire:offline.attr="disabled">Save</button>
```

## Reference

```edge
wire:offline
```

| Modifier | Description |
|---|---|
| `.class="class-name"` | Add a CSS class when offline |
| `.class.remove="class-name"` | Remove a CSS class when offline |
| `.attr="attribute"` | Add an HTML attribute when offline |
