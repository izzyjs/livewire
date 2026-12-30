---
'adonisjs-livewire': patch
---

Security hardening of client input on `/livewire/update`: the verified snapshot data is no longer changed during hydration, classes without a synthesizer are sent as plain JSON, pagination methods called from the browser only accept page properties and the page is always an integer of at least 1, and `limits.maxSize` is now enforced.

`limits.maxComponents` is now unset by default and enforced only when configured. Page navigation from the browser runs the `updating*` / `updated*` hooks.
