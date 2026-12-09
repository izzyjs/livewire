# adonisjs-livewire

## 2.0.1

### Patch Changes

- [#3](https://github.com/izzyjs/livewire/pull/3) [`5689231`](https://github.com/izzyjs/livewire/commit/5689231641a0188318ace30dd60e8ab267ec650b) Thanks [@lncitador](https://github.com/lncitador)! - Fix unbalanced morph markers when components or block tags are nested inside `@if`/`@each`, add a `gotoPage()` alias to `WithPagination`, keep validation errors in the error bag when calling actions from `livewire.test()`, and make `livewire.actingAs()` actually authenticate the request context.

## 2.0.0

### Patch Changes

- [`4078fc9`](https://github.com/izzyjs/livewire/commit/4078fc96b1f34276491262448ba856dc610aea52) Thanks [@lncitador](https://github.com/lncitador)! - Extracts HTML-like Edge.js tag transpilation (`<x-name>`, `<mount::name>`, `<x-mount::name>`, and both `<x-slot:name>`/`<x-slot name="...">` slot forms) into a new standalone, independently maintained package, `@izzyjs/edge-tags`.

  `adonisjs-livewire`'s `view_provider` now registers `@izzyjs/edge-tags` instead of the unmaintained third-party `edge-tags` package (last published 2025-03-25, still pre-1.0). `@izzyjs/ui` no longer registers its own tag processor — `view_provider`'s registration covers `<ui::name>` and every other disk-qualified form too, so nothing changes for consumers of `@izzyjs/ui` beyond the dependency swap.

  Additionally fixes component resolution when nested directories use slash notation (e.g. `@!livewire("settings/update_profile_information")`).

- Updated dependencies [[`4078fc9`](https://github.com/izzyjs/livewire/commit/4078fc96b1f34276491262448ba856dc610aea52)]:
  - @izzyjs/edge-tags@1.0.0

## 1.2.0

### Minor Changes

- Feature release adding: dedicated `redirectAction()` helper on `Component`; `@computed()` cross-request persistence (`persist: true`) and app-wide caching (`cache: true`, `key`, `seconds` TTL) with `clearCache()`/`forgetComputed()`; compile-time Edge morph comment markers for `@if`/`@elseif`/`@else`/`@unless`/`@each`/`@for` (with `injectMorphMarkers` config opt-out); `@json()` validation rejections shaped as isolated 422 payloads (`returnsMeta.errors`) without session/error-bag pollution; component state helpers (`fill()`, `reset()`, `resetExcept()`, `pull()`, `only()`, `except()`); nested dot-notation placeholders in `@on()` (e.g. `@on('orders.{order.customer.id}')`); Edge `HttpContext` resolution via `state.request.ctx` when components render inside standard `view.render()` templates; and refreshed bundled Tailwind pagination view with styled buttons, page numbers, and a results counter.

## 1.1.0

### Minor Changes

- Feature release v1.1.0 adding @adonisjs/transmit SSE integration, {prop} interpolation in @on decorator, fluent .toTransmit() broadcasting, and test assertions.

## 1.0.0

### Patch Changes

- [`005cb1f`](https://github.com/izzyjs/adonisjs-lw/commit/005cb1f2e929b586605590d6cb106110cede046a) Thanks [@lncitador](https://github.com/lncitador)! - Move ownership to izzyjs, set up npm publish pipeline (Changesets + GitHub Actions), fix broken root eslint config
