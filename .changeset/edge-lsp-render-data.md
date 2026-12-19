---
'adonisjs-livewire': patch
---

Edge language server plug-in: extract template variables passed to `this.view.render(..., data)` inside `render()` and merge them into `LivewireState` (overriding same-named class fields while keeping `LivewireProps` typed from the class).
