---
'adonisjs-livewire': minor
---

**Security release. Upgrade as soon as possible.**

- Component updates now run inside the middleware of the route that mounted the component, so context set around `next()` applies to hydration, actions and render.
- Updates are refused with 404 when the original route no longer serves the page, instead of running without its middleware.
- `__lazyLoad` parameters are signed and bound to the component and the session. Tampered or reused parameters are refused with 419.
- A component error after `this.stream()` now ends the response.

**Upgrade notes**

- Pages left open during the deploy may need a reload: lazy or deferred placeholders, parameterized or wildcard routes, and apps with domain routes.
- Do not run 2.6.x and 2.7.0 side by side. Drain old instances: an old server mounts a new lazy placeholder without its parameters.
- Route middleware now wraps the component, so its redirects, status codes and response bodies interrupt the update.
- `wire:snapshot` memo now includes `route`, `method` and `host`.
- A lazy placeholder only accepts `__lazyLoad`, and repeated calls are ignored.
- Properties set on `ctx` or `ctx.view` by one component no longer reach the next one in the same request.
- Tests that call `update()` with a committed router need a real route in the snapshot.
- Unchanged: route middleware still sees the `POST /livewire/update` request, not the page URL and method.
