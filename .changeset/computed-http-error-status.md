---
'adonisjs-livewire': patch
---

HTTP client errors (4xx) thrown while a component renders keep their class and status: from a `@computed()`, a method called in the template, an Edge component, or a child component. They used to reach the exception handler as a 500, because Edge rethrows template errors with the message only.
