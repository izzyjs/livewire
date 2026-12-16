---
'adonisjs-livewire': patch
---

Security: requests from the browser can no longer reach a component's internals.

- Update paths that walk into a prototype (`__proto__`, `constructor`, `prototype`) are refused; before, `{"__proto__.x": 1}` polluted the component class for the whole process.
- Only methods declared by the component's own classes (and mixins such as `WithPagination`), plus the magic actions (`$refresh`, `$set`, `$toggle`, `$sync`, `$commit`, `__dispatch`, `__lazyLoad`, uploads), are callable. Framework methods (`setViewPath`, `__setRouter`, `redirect`, ...) and lifecycle hooks (`mount`, `hydrate*`, `updated*`, ...) are not.
- Framework fields (`viewPath`, `ctx`, `app`, `__id`, ...) cannot be written by an update.
- Which synthesizer hydrates an update, and with which metadata (model class, primary key), now comes only from the signed snapshot. A `[value, { s: 'mdl', model, key }]` tuple sent by the browser no longer loads an arbitrary database row.
- `@locked` now also covers nested paths (`owner.id`), `$set`, `$toggle` and `$sync`, and is checked before the value is assigned.
- The checksum is compared in constant time, and the debug log no longer prints part of the app key or the snapshot.
- A synthesizer that fails while dehydrating fails the request instead of sending the raw object (every model column) to the page.

Fixes: an unknown key in `updates` no longer drops the updates after it; `__dispatch` ran listeners twice, and listeners from `getListeners()` crashed; `$set`/`$toggle` now fire the `updating*`/`updated*` hooks; the `update` hooks' finishers (form `updated*` hooks) now run; a model row deleted between requests is a 404 (`E_ROW_NOT_FOUND`) instead of `null`; Dates and models inside plain objects are synthesized; `ArraySynth` no longer replaces the component's items with tuples; `memo.locale` follows `ctx.i18n`; root attributes are inserted on the real root tag even when a comment before it mentions the tag name; JSON attributes escape `&`; `$&`-style sequences in `<livewire:...>` attributes are kept literally; Form and `@json` detection no longer depends on class names.

Performance: the component's state is no longer deep-copied into a new Edge renderer two or three times per request; templates read it at render time. Inline templates (`this.view.renderRaw(...)`) are compiled once instead of on every render (about 40% faster updates for such components), and the EventBus is resolved once.
