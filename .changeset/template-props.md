---
'adonisjs-livewire': minor
---

Editor support: `@computed()` methods are typed in templates as their awaited value, and go-to opens the method. What `render()` passes to `this.view.render(view, data)` is no longer inferred into the template: the template declares it with `{{-- @ts export interface Props {...} --}}` (edge-volar 0.2), and `edge-volar-adonis` checks the render call against it. The contract drops `renderData` and `renderDataSource` and gains `computed`.
