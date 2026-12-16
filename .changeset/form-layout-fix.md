---
'adonisjs-livewire': patch
---

Fix two problems found after 2.2.2:

- `@form()` properties can be updated from the browser again. 2.2.2 refused any property that was not an own property of the component, and `@form()` declares its property as an accessor on the class, so a login with a Form Object failed with `UnsafeClientInputException` (HTTP 500).
- `@layout()` no longer compiles the page HTML as template source. The rendered page now goes into the layout as data, so `{{ }}` typed by a user (a title, a name) is printed, not run on the server. The layout template is now constant, so Edge compiles it once instead of on every request. `placeholder()` output that already went through Edge is not compiled a second time either.
