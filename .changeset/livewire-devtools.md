---
'adonisjs-livewire': minor
---

Add devtools that catch rendering problems the server cannot see:

- The dev server checks pages, Livewire updates and templates, and prints what it finds in the terminal, with the template line.
- A panel on your pages lists the issues live, the updates each component made (including elements Livewire had to replace), and the components on the page.
- `node ace livewire:doctor` checks the whole app for CI and agents.
- The `adonisjs-livewire/vite` plugin checks templates on save and shows errors in Vite's overlay.

It reports Edge tags printed as text, ids that change on every render, `@each` without `wire:key`, duplicate ids and failing updates.
