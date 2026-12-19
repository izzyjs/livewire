---
'adonisjs-livewire': patch
---

`@computed()` values are awaited wherever a template reads them: `@elseif`, `@let`, component props and slots too, not only `{{ }}`, `@if`, `@unless`, `@each`, `@for` and `@while`. The await now goes into the compiled template (every `state.name` read), so text that looks like a name is never touched and the value still runs only when read.
