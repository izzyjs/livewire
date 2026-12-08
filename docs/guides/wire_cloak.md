# wire:cloak

The `wire:cloak` directive hides elements during page load until Livewire fully initializes. It prevents a "flash of unstyled content" (FOUC) that can happen when the page renders before Livewire initializes.

## Basic usage

To apply it, add the directive to any element you want hidden during page load:

```edge
<div wire:cloak>
  This content will be hidden until Livewire is fully loaded
</div>
```

### Dynamic content

This directive is especially helpful for preventing users from seeing uninitialized dynamic content, such as elements toggled with `wire:show`.

```edge
<div>
  <div wire:show="starred" wire:cloak>
    <!-- Yellow star icon -->
  </div>

  <div wire:show="!starred" wire:cloak>
    <!-- Gray star icon -->
  </div>
</div>
```

Without `wire:cloak`, both icons would display before Livewire initializes. With it, both elements stay hidden until initialization completes.

## Reference

```edge
wire:cloak
```

The directive has no modifiers.
