---
'adonisjs-livewire': minor
---

Edge language server plug-in: through its `edgeLsp` field, the Edge language server (edge-volar) types each Livewire template by its component, checks `wire:*` directives against the component's methods and properties and completes them. The contract in `.adonisjs/livewire/components.json` now records the template each component renders (`view`).
