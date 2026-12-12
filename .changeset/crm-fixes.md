---
'adonisjs-livewire': patch
---

Fix unbalanced morph markers when components or block tags are nested inside `@if`/`@each`, add a `gotoPage()` alias to `WithPagination`, keep validation errors in the error bag when calling actions from `livewire.test()`, and make `livewire.actingAs()` actually authenticate the request context.
