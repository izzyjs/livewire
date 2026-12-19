---
'adonisjs-livewire': patch
---

Edge language server: `render()` data now comes only from `this.view.render(view, data)` (another object's `render(a, b)` no longer leaks into the template state and overrides class fields), and a key only some `render()` branches pass is typed `| undefined`.
