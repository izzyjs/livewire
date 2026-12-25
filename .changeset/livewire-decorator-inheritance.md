---
"adonisjs-livewire": minor
---

Fixes decorators being lost on subclasses of components and Form Objects. **These changes are breaking for code that relied on the old behaviour.**

- Subclasses now inherit parent decorators (`@validate`, `@locked`, `@on`, `@computed`, `@layout`, `@title`, etc.). Redeclaring the same decorator for the same member (or on the class) replaces the parent's.
- Where parent and child compete for the same `@on` event, `@computed` name, `@modelable` or `@lazy`/`@defer`, the most derived class wins, even on a different member.
- `Form.validate()` now uses the form's `rules()` (previously ignored), falling back to `@validate`, and throws when the form has neither (previously returned unvalidated data).
- `@renderless()` now skips rendering only for the decorated method (previously for every action of the component).
- `@form()` on a subclass no longer adds the property to the parent class's forms.
- A successful `Form.validate()` now clears all of the form's errors (previously only those of schema fields).
