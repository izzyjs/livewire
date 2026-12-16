---
'adonisjs-livewire': patch
---

Security: a component's HTML is no longer compiled by Edge a second time. `mount()` and `update()` ran the output of `render()` through `renderRaw()` again even when Edge had already rendered it (`this.view.render()` / `this.view.renderRaw()`), so `{{ }}` that reached the page through component data (a name typed by a user, for example) was executed on the server, and a value such as `{{ a.b.c }}` broke the page. Edge output is now used as rendered; a `render()` that returns template source without calling the view is still compiled, once. The "render" hooks also run once on mount instead of twice, and `Livewire.test()` follows the same rule.
