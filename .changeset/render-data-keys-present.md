---
'adonisjs-livewire': patch
---

Edge language server: a `render()` key only some branches pass is typed as present again. Templates guard those keys with a discriminant the branches also pass (`screen: 'ok'` vs `screen: 'missing'`), which the generated code cannot narrow on, so 2.4.2's `| undefined` reported every guarded use.
