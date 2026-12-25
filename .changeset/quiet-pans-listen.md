---
'adonisjs-livewire': minor
---

- Validate nested client writes more strictly, with the new `limits.maxArrayLength` option. Upgrading is recommended.
- Call `exception(error, stopPropagation)` on components, decorators and component hooks when an action throws, as Livewire does. The unused `SupportValidation.exception` was removed.
- `validate()`, `validateUsing()`, Form Objects and real-time validation use the i18n messages of the request.
- Writing a nested key into a `null` property creates an object instead of failing.
- An exception may declare `handleLivewire(component, stopPropagation)` to show itself in the component, as `handle` does for HTTP responses.
- A VineJS validation error thrown by an action reaches the error bag of the same render.
- `@inject()` on `mount`, actions, event listeners and computed properties resolves services from the request's container. Values sent by the browser only fill the other parameters.
- `livewire.test()` injects too, and runs `exception()` and `handleLivewire()` as a request does.
