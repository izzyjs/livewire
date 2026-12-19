---
'adonisjs-livewire': minor
---

Editor support: locals passed to `this.view.render(view, locals)` in `render()` are inferred again, and only add names. A property, method or `@computed()` keeps its own type and go-to even when `render()` passes a local with that name; a local of another type is reported by the codegen and shown as deprecated in the template. Each render call is a case of a union, with literal `screen: 'ok'` / `failed: true` values kept, so templates narrow on them. The contract gains `renderLocals` and `localConflicts`.
