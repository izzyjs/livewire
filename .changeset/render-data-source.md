---
'adonisjs-livewire': patch
---

Edge language server: go-to-definition on a template variable that comes from `render()` data lands on the key in `this.view.render(view, data)` instead of on the generated typings. The contract records where each key is written (`renderDataSource`) and the plug-in emits it as a `// @source` comment, which edge-volar 0.1.5 follows.
