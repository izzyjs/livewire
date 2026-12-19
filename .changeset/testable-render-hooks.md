---
'adonisjs-livewire': patch
---

`Livewire.test()` runs the features' render hooks around each render, as a real request does: a `@computed()` value is shared with the template (it rendered as the method before), and render callbacks see the HTML.
