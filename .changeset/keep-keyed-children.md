---
'adonisjs-livewire': patch
---

Keyed child components now keep their state when the parent re-renders, lazy ones included.

- The `EventBus` was bound in `boot()`, after the features' `provide()` had already run in `register()`. The nesting, slots and reactive-props listeners went to a throwaway bus and never fired in a real app, so every child was mounted again on each parent update, and a `@lazy()` child went back to its placeholder.
- The checksum no longer covers `memo.children`. The client rewrites it from the DOM before every request, as in Livewire.
- A keyed child gets `wire:key` on its root element, so the client sends its key back.
- Only keyed children are tracked. A parent with both keyed and unkeyed children no longer throws `push is not a function`.

A lazy placeholder must use the same root tag as the component (e.g. both `<div>`). Otherwise the browser replaces the element when it loads and the child is mounted again.
