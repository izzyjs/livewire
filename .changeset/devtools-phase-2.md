---
'adonisjs-livewire': minor
---

Devtools: see what the server did for each request, and change the page from the panel.

- The Timeline and Overview show the time each component spent in each phase (hydrate, update, call, render, dehydrate) and the Lucid queries of the request, with slow queries and likely N+1 flagged. Bound values are hidden unless `devtools.queries.bindings` is on.
- An inspector (Ctrl/Cmd+Shift+X) shows the Edge templates and Livewire components under the pointer and opens them in your editor. The dev server marks each component template with `data-dev-src`.
- Component data can be edited from the Components tab, through `$wire.set()`. Locked properties and synthesized values are read-only.
- The new `livewire/recreated-element` rule reports elements an update replaced while they were open, focused or held a typed value.
- An Accessibility tab runs axe-core (from your `node_modules`) on the page.
- `livewire/unstable-id` no longer fires when a filter shows other `wire:key` rows.

None of it runs while the devtools are off.
