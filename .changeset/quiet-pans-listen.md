---
'adonisjs-livewire': minor
---

- Refuse client writes that no page would send: a path into a primitive or a function (`profile.toString.x` reached a function shared by every object), and an array index or `length` far past the end, capped by the new `limits.maxArrayLength`.
- Call `exception(error, stopPropagation)` on components, decorators and component hooks when an action throws, as Livewire does. The unused `SupportValidation.exception` was removed.
- `validate()`, `validateUsing()`, Form Objects and real-time validation use the i18n messages of the request.
- Writing a nested key into a `null` property creates an object instead of failing.
- An exception may declare `handleLivewire(component, stopPropagation)` to show itself in the component, as `handle` does for HTTP responses.
- A VineJS validation error thrown by an action reaches the error bag of the same render.
- `@inject()` on `mount`, actions, event listeners and computed properties resolves services from the request's container. Values sent by the browser only fill the other parameters.
- `livewire.test()` injects too, and runs `exception()` and `handleLivewire()` as a request does.
