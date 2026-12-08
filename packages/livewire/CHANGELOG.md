# adonisjs-livewire

## 1.2.0

### Minor Changes

- Feature release adding: dedicated `redirectAction()` helper on `Component`; `@computed()` cross-request persistence (`persist: true`) and app-wide caching (`cache: true`, `key`, `seconds` TTL) with `clearCache()`/`forgetComputed()`; compile-time Edge morph comment markers for `@if`/`@elseif`/`@else`/`@unless`/`@each`/`@for` (with `injectMorphMarkers` config opt-out); `@json()` validation rejections shaped as isolated 422 payloads (`returnsMeta.errors`) without session/error-bag pollution; component state helpers (`fill()`, `reset()`, `resetExcept()`, `pull()`, `only()`, `except()`); nested dot-notation placeholders in `@on()` (e.g. `@on('orders.{order.customer.id}')`); Edge `HttpContext` resolution via `state.request.ctx` when components render inside standard `view.render()` templates; and refreshed bundled Tailwind pagination view with styled buttons, page numbers, and a results counter.

## 1.1.0

### Minor Changes

- Feature release v1.1.0 adding @adonisjs/transmit SSE integration, {prop} interpolation in @on decorator, fluent .toTransmit() broadcasting, and test assertions.

## 1.0.0

### Patch Changes

- [`005cb1f`](https://github.com/izzyjs/adonisjs-lw/commit/005cb1f2e929b586605590d6cb106110cede046a) Thanks [@lncitador](https://github.com/lncitador)! - Move ownership to izzyjs, set up npm publish pipeline (Changesets + GitHub Actions), fix broken root eslint config
