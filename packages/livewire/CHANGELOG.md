# adonisjs-livewire

## 2.9.2

### Patch Changes

- [#56](https://github.com/izzyjs/livewire/pull/56) [`2f275b2`](https://github.com/izzyjs/livewire/commit/2f275b26c2cc94c6ae68ad4380741f3aa9654a72) Thanks [@lncitador](https://github.com/lncitador)! - Security hardening of client input on `/livewire/update`: the verified snapshot data is no longer changed during hydration, classes without a synthesizer are sent as plain JSON, pagination methods called from the browser only accept page properties and the page is always an integer of at least 1, and `limits.maxSize` is now enforced.

  `limits.maxComponents` is now unset by default and enforced only when configured. Page navigation from the browser runs the `updating*` / `updated*` hooks.

## 2.9.1

### Patch Changes

- [#53](https://github.com/izzyjs/livewire/pull/53) [`fd1741e`](https://github.com/izzyjs/livewire/commit/fd1741ef4799d75f25a9ae19d75374b2d59571be) Thanks [@lncitador](https://github.com/lncitador)! - Keep what is typed or changed while a request is on the way. When the client sent an object or array as a whole (for example two fields of the same row), the answer could undo a value changed after the request left, such as a half typed time field being cleared.

## 2.9.0

### Minor Changes

- [#51](https://github.com/izzyjs/livewire/pull/51) [`939d04c`](https://github.com/izzyjs/livewire/commit/939d04c727d9e7a58e5db4ac9e202d8804a3f27b) Thanks [@lncitador](https://github.com/lncitador)! - Fixes decorators being lost on subclasses of components and Form Objects. **These changes are breaking for code that relied on the old behaviour.**

  - Subclasses now inherit parent decorators (`@validate`, `@locked`, `@on`, `@computed`, `@layout`, `@title`, etc.). Redeclaring the same decorator for the same member (or on the class) replaces the parent's.
  - Where parent and child compete for the same `@on` event, `@computed` name, `@modelable` or `@lazy`/`@defer`, the most derived class wins, even on a different member.
  - `Form.validate()` now uses the form's `rules()` (previously ignored), falling back to `@validate`, and throws when the form has neither (previously returned unvalidated data).
  - `@renderless()` now skips rendering only for the decorated method (previously for every action of the component).
  - `@form()` on a subclass no longer adds the property to the parent class's forms.
  - A successful `Form.validate()` clears the errors of the schema's fields, including nested ones; other errors stay.
  - `@js()` throws on anything but a method (fields and getters were accepted before).
  - A method redefined without its `@js`, `@json`, `@async`, `@renderless` or `@transition` does not inherit it.

## 2.8.0

### Minor Changes

- [#49](https://github.com/izzyjs/livewire/pull/49) [`283c905`](https://github.com/izzyjs/livewire/commit/283c905348d7554536d2be834d8a1c3fe89f4f8b) Thanks [@lncitador](https://github.com/lncitador)! - - Validate nested client writes more strictly, with the new `limits.maxArrayLength` option. Upgrading is recommended.
  - Call `exception(error, stopPropagation)` on components, decorators and component hooks when an action throws, as Livewire does. The unused `SupportValidation.exception` was removed.
  - `validate()`, `validateUsing()`, Form Objects and real-time validation use the i18n messages of the request.
  - Writing a nested key into a `null` property creates an object instead of failing.
  - An exception may declare `handleLivewire(component, stopPropagation)` to show itself in the component, as `handle` does for HTTP responses.
  - A VineJS validation error thrown by an action reaches the error bag of the same render.
  - `@inject()` on `mount`, actions, event listeners and computed properties resolves services from the request's container. Values sent by the browser only fill the other parameters.
  - `livewire.test()` injects too, and runs `exception()` and `handleLivewire()` as a request does.

## 2.7.2

### Patch Changes

- [#47](https://github.com/izzyjs/livewire/pull/47) [`a4a75a8`](https://github.com/izzyjs/livewire/commit/a4a75a813faa76f67b0d3ba4eafaebe9eed841d3) Thanks [@lncitador](https://github.com/lncitador)! - HTTP client errors (4xx) thrown while a component renders keep their class and status: from a `@computed()`, a method called in the template, an Edge component, or a child component. They used to reach the exception handler as a 500, because Edge rethrows template errors with the message only.

## 2.7.1

### Patch Changes

- **Security release. Upgrade as soon as possible.**

  - Updating a `@form()` property as a whole object now only writes the form's own fields.
  - `@locked()` is now enforced for file uploads and for the `WithPagination` methods.
  - `@locked()` declared on a parent component class now also applies to its subclasses.
  - `@locked()` now works on the fields of a Form Object.
  - File uploads can now be bound to a Form Object field, such as `wire:model="form.avatar"`.

  **Upgrade notes**

  - A Form field declared with only `declare`, without `@validate()` and without an initial value, is no longer updated when the whole form is sent by the browser. Give it an initial value or add `@validate()`.

## 2.7.0

### Minor Changes

- **Security release. Upgrade as soon as possible.**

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

## 2.6.1

### Patch Changes

- [#43](https://github.com/izzyjs/livewire/pull/43) [`250c3f0`](https://github.com/izzyjs/livewire/commit/250c3f09f217d61e6d7e5601bc9375c6c723bf07) Thanks [@lncitador](https://github.com/lncitador)! - Add documentation links to `wire:*` directives, hover documentation for `@livewire`, HTML custom data for `<livewire:...>` elements, and lazy per-component state modules (`livewire/<component>.d.ts`) in the Edge LSP plug-in so opening one template no longer eagerly imports all Livewire component classes.

## 2.6.0

### Minor Changes

- [#40](https://github.com/izzyjs/livewire/pull/40) [`9ec8e6a`](https://github.com/izzyjs/livewire/commit/9ec8e6acb4d39151650b582f275c081109d69075) Thanks [@lncitador](https://github.com/lncitador)! - Editor support: locals passed to `this.view.render(view, locals)` in `render()` are inferred again, and only add names. A property, method or `@computed()` keeps its own type and go-to even when `render()` passes a local with that name; a local of another type is reported by the codegen and shown as deprecated in the template. Each render call is a case of a union, with literal `screen: 'ok'` / `failed: true` values kept, so templates narrow on them. The contract gains `renderLocals` and `localConflicts`.

### Patch Changes

- [#41](https://github.com/izzyjs/livewire/pull/41) [`87502cd`](https://github.com/izzyjs/livewire/commit/87502cdb699ce035989563c74dd4b1d9abb2424d) Thanks [@lncitador](https://github.com/lncitador)! - `Livewire.test()` runs the features' render hooks around each render, as a real request does: a `@computed()` value is shared with the template (it rendered as the method before), and render callbacks see the HTML. Each action also starts with fresh `@computed()` values, as each real request builds a new component.

## 2.5.1

### Patch Changes

- [#38](https://github.com/izzyjs/livewire/pull/38) [`a5492e8`](https://github.com/izzyjs/livewire/commit/a5492e85a4385e4625a77277f95296af88dba482) Thanks [@lncitador](https://github.com/lncitador)! - `@computed()` values are awaited wherever a template reads them: `@elseif`, `@let`, component props and slots too, not only `{{ }}`, `@if`, `@unless`, `@each`, `@for` and `@while`. The await now goes into the compiled template (every `state.name` read), so text that looks like a name is never touched and the value still runs only when read.

## 2.5.0

### Minor Changes

- [#36](https://github.com/izzyjs/livewire/pull/36) [`c6874a0`](https://github.com/izzyjs/livewire/commit/c6874a00aa051bf20b6eca6b88f3c4ad5e2cc5ed) Thanks [@lncitador](https://github.com/lncitador)! - Editor support: `@computed()` methods are typed in templates as their awaited value, and go-to opens the method. What `render()` passes to `this.view.render(view, data)` is no longer inferred into the template: the template declares it with `{{-- @ts export interface Props {...} --}}` (edge-volar 0.2), and `edge-volar-adonis` checks the render call against it. The contract drops `renderData` and `renderDataSource` and gains `computed`.

## 2.4.4

### Patch Changes

- [#34](https://github.com/izzyjs/livewire/pull/34) [`8070c3d`](https://github.com/izzyjs/livewire/commit/8070c3d26fb472dc2867fa9f3f71a672ba1540d1) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server: go-to-definition on a template variable that comes from `render()` data lands on the key in `this.view.render(view, data)` instead of on the generated typings. The contract records where each key is written (`renderDataSource`) and the plug-in emits it as a `// @source` comment, which edge-volar 0.1.5 follows.

## 2.4.3

### Patch Changes

- [#32](https://github.com/izzyjs/livewire/pull/32) [`97c938f`](https://github.com/izzyjs/livewire/commit/97c938fb54cf01564246a3ae23fb1299d7561ccf) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server: a `render()` key only some branches pass is typed as present again. Templates guard those keys with a discriminant the branches also pass (`screen: 'ok'` vs `screen: 'missing'`), which the generated code cannot narrow on, so 2.4.2's `| undefined` reported every guarded use.

## 2.4.2

### Patch Changes

- [#30](https://github.com/izzyjs/livewire/pull/30) [`fb8ab1c`](https://github.com/izzyjs/livewire/commit/fb8ab1cbe1f70f75645b46ea51622447b0df6130) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server: `render()` data now comes only from `this.view.render(view, data)` (another object's `render(a, b)` no longer leaks into the template state and overrides class fields), and a key only some `render()` branches pass is typed `| undefined`.

## 2.4.1

### Patch Changes

- [#28](https://github.com/izzyjs/livewire/pull/28) [`b6c0b25`](https://github.com/izzyjs/livewire/commit/b6c0b25368b70c25ba30ea3d5ca51914f3d3201e) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server plug-in: extract template variables passed to `this.view.render(..., data)` inside `render()` and merge them into `LivewireState` (overriding same-named class fields while keeping `LivewireProps` typed from the class).

## 2.4.0

### Minor Changes

- [#27](https://github.com/izzyjs/livewire/pull/27) [`cc33578`](https://github.com/izzyjs/livewire/commit/cc3357823bb9bec757b44352c21f59ed7dd3125e) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server support for HTML-like elements. `@izzyjs/edge-tags` ships an `edgeLsp` plug-in declaring its `<x-name>`, `<disk::name>` and `<x-slot>` syntax, so the server checks those elements against the component's props. The Livewire plug-in declares `<livewire:name>` and types `@livewire`: the component must exist and attributes named like its public props must match their types.

- [#25](https://github.com/izzyjs/livewire/pull/25) [`288a196`](https://github.com/izzyjs/livewire/commit/288a1967cb5f63a080c260b0eb638e99ad05ed09) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server plug-in: through its `edgeLsp` field, the Edge language server (edge-volar) types each Livewire template by its component, checks `wire:*` directives against the component's methods and properties and completes them. The contract in `.adonisjs/livewire/components.json` now records the template each component renders (`view`).

### Patch Changes

- Updated dependencies [[`cc33578`](https://github.com/izzyjs/livewire/commit/cc3357823bb9bec757b44352c21f59ed7dd3125e)]:
  - @izzyjs/edge-tags@1.1.0

## 2.3.1

### Patch Changes

- [#21](https://github.com/izzyjs/livewire/pull/21) [`d8e8a60`](https://github.com/izzyjs/livewire/commit/d8e8a60578973421f5e1f29dab39de9e19d89ba7) Thanks [@lncitador](https://github.com/lncitador)! - Keyed child components now keep their state when the parent re-renders, lazy ones included.

  - The `EventBus` was bound in `boot()`, after the features' `provide()` had already run in `register()`. The nesting, slots and reactive-props listeners went to a throwaway bus and never fired in a real app, so every child was mounted again on each parent update, and a `@lazy()` child went back to its placeholder.
  - The checksum no longer covers `memo.children`. The client rewrites it from the DOM before every request, as in Livewire.
  - A keyed child gets `wire:key` on its root element, so the client sends its key back.
  - Only keyed children are tracked. A parent with both keyed and unkeyed children no longer throws `push is not a function`.

  A lazy placeholder must use the same root tag as the component (e.g. both `<div>`). Otherwise the browser replaces the element when it loads and the child is mounted again.

## 2.3.0

### Minor Changes

- [#19](https://github.com/izzyjs/livewire/pull/19) [`9045c8b`](https://github.com/izzyjs/livewire/commit/9045c8b3029334a58e44ba4d22772953bbe4f117) Thanks [@lncitador](https://github.com/lncitador)! - Use any data layer, not only Lucid.

  - `@adonisjs/lucid` is now an optional peer dependency. Without it, the package boots, and `ModelSynth` simply never matches.
  - Experimental: new `@entity()` decorator, for records from Kysely, Drizzle, raw SQL or an API. Like a Lucid model, only the key goes into the snapshot, and the record is loaded again on the next request. Arrays load in one query when the definition has `loadMany`. A missing record raises `EntityNotFoundException` (404), and the browser cannot write the property.
  - Experimental: ready-made `kyselyEntity(db, table)` and `drizzleEntity(db, table, key, { eq, inArray })` definitions. Neither library becomes a dependency. The API of `@entity()` and both helpers may change in a minor release.
  - In development, Livewire warns when a public property holds a database row with sensitive-looking columns (`password_hash`, `api_token`...). Everything in a public property is written into the page.

## 2.2.4

### Patch Changes

- [#17](https://github.com/izzyjs/livewire/pull/17) [`b376306`](https://github.com/izzyjs/livewire/commit/b376306be0d7a48b178b0a2244b0c497295e2d0c) Thanks [@lncitador](https://github.com/lncitador)! - Stop listing the views directories on every request. Edge 6 lists components with a recursive `readdirSync` on every `createRenderer()`, even with template caching on, because the global `edge` instance is created before AdonisJS enables the cache. When Edge caches templates, the listing is now kept until a disk is mounted or unmounted or an in-memory template is registered or removed. With caching off (development), new component files still show up right away.

## 2.2.3

### Patch Changes

- [#15](https://github.com/izzyjs/livewire/pull/15) [`3281226`](https://github.com/izzyjs/livewire/commit/32812268d1858fae50d96192e75018aea4d370f2) Thanks [@lncitador](https://github.com/lncitador)! - Fix two problems found after 2.2.2:

  - `@form()` properties can be updated from the browser again. 2.2.2 refused any property that was not an own property of the component, and `@form()` declares its property as an accessor on the class, so a login with a Form Object failed with `UnsafeClientInputException` (HTTP 500).
  - `@layout()` no longer compiles the page HTML as template source. The rendered page now goes into the layout as data, so `{{ }}` typed by a user (a title, a name) is printed, not run on the server. The layout template is now constant, so Edge compiles it once instead of on every request. `placeholder()` output that already went through Edge is not compiled a second time either.

## 2.2.2

### Patch Changes

- [#13](https://github.com/izzyjs/livewire/pull/13) [`ad05328`](https://github.com/izzyjs/livewire/commit/ad05328b0aaf473c40689409af4d67b36074bd35) Thanks [@lncitador](https://github.com/lncitador)! - Security: requests from the browser can no longer reach a component's internals.

  - Update paths that walk into a prototype (`__proto__`, `constructor`, `prototype`) are refused; before, `{"__proto__.x": 1}` polluted the component class for the whole process.
  - Only methods declared by the component's own classes (and mixins such as `WithPagination`), plus the magic actions (`$refresh`, `$set`, `$toggle`, `$sync`, `$commit`, `__dispatch`, `__lazyLoad`, uploads), are callable. Framework methods (`setViewPath`, `__setRouter`, `redirect`, ...) and lifecycle hooks (`mount`, `hydrate*`, `updated*`, ...) are not.
  - Framework fields (`viewPath`, `ctx`, `app`, `__id`, ...) cannot be written by an update.
  - Which synthesizer hydrates an update, and with which metadata (model class, primary key), now comes only from the signed snapshot. A `[value, { s: 'mdl', model, key }]` tuple sent by the browser no longer loads an arbitrary database row.
  - `@locked` now also covers nested paths (`owner.id`), `$set`, `$toggle` and `$sync`, and is checked before the value is assigned.
  - The checksum is compared in constant time, and the debug log no longer prints part of the app key or the snapshot.
  - A synthesizer that fails while dehydrating fails the request instead of sending the raw object (every model column) to the page.

  Fixes: an unknown key in `updates` no longer drops the updates after it; `__dispatch` ran listeners twice, and listeners from `getListeners()` crashed; `$set`/`$toggle` now fire the `updating*`/`updated*` hooks; the `update` hooks' finishers (form `updated*` hooks) now run; a model row deleted between requests is a 404 (`E_ROW_NOT_FOUND`) instead of `null`; Dates and models inside plain objects are synthesized; `ArraySynth` no longer replaces the component's items with tuples; `memo.locale` follows `ctx.i18n`; root attributes are inserted on the real root tag even when a comment before it mentions the tag name; JSON attributes escape `&`; `$&`-style sequences in `<livewire:...>` attributes are kept literally; Form and `@json` detection no longer depends on class names.

  Performance: the component's state is no longer deep-copied into a new Edge renderer two or three times per request; templates read it at render time. Inline templates (`this.view.renderRaw(...)`) are compiled once instead of on every render (about 40% faster updates for such components), and the EventBus is resolved once.

- [#13](https://github.com/izzyjs/livewire/pull/13) [`8034f0c`](https://github.com/izzyjs/livewire/commit/8034f0c38fcba7561e7bc061940dc46175c56b52) Thanks [@lncitador](https://github.com/lncitador)! - The devtools panel can be resized: drag its top edge, or use the arrow keys with the edge focused. The height is remembered by the browser, and a double-click restores the default.

- [#13](https://github.com/izzyjs/livewire/pull/13) [`0e635b5`](https://github.com/izzyjs/livewire/commit/0e635b5915ea316b0b7963f0aed042a73b84e069) Thanks [@lncitador](https://github.com/lncitador)! - Security: a component's HTML is no longer compiled by Edge a second time. `mount()` and `update()` ran the output of `render()` through `renderRaw()` again even when Edge had already rendered it (`this.view.render()` / `this.view.renderRaw()`), so `{{ }}` that reached the page through component data (a name typed by a user, for example) was executed on the server, and a value such as `{{ a.b.c }}` broke the page. Edge output is now used as rendered; a `render()` that returns template source without calling the view is still compiled, once. The "render" hooks also run once on mount instead of twice, and `Livewire.test()` follows the same rule.

## 2.2.1

### Patch Changes

- [#11](https://github.com/izzyjs/livewire/pull/11) [`7d584af`](https://github.com/izzyjs/livewire/commit/7d584af699b8af336b348250bf3110c2914f9823) Thanks [@lncitador](https://github.com/lncitador)! - Devtools: the Recorder's "Stop and save" button is readable again. It had no style of its own, so the browser drew it light grey with light text.

## 2.2.0

### Minor Changes

- [#10](https://github.com/izzyjs/livewire/pull/10) [`701cefd`](https://github.com/izzyjs/livewire/commit/701cefd8ba0f83ed2fda6669447de5dd687b434f) Thanks [@lncitador](https://github.com/lncitador)! - Devtools: the browser panel loads its tabs from the server, so other packages can add their own.

  - `DevtoolsPanel` (from `adonisjs-livewire/devtools`, bound as `livewire.devtools.panel`) has `registerTab`, `rpc`, `addOverviewSection` and `registerCommand`. Server functions answer at `POST /__livewire/devtools/rpc/:name`, from the same machine or with the token the dev server prints.
  - An Overview tab shows versions, app counts, the last `livewire:doctor` run, this request's route, and cards from other packages.
  - The Timeline tab replaces Updates. It shows a data diff, payload sizes and Server-Timing for each component, and keeps them for the browser tab.
  - A Routes tab lists each route's handler and middleware, and whether `livewire:doctor` visits it.
  - A Commands tab runs registered Ace commands without a shell and streams their output. It asks first before a command that changes files, and is off in production or with `devtools.commands = false`.

- [#8](https://github.com/izzyjs/livewire/pull/8) [`708bc03`](https://github.com/izzyjs/livewire/commit/708bc03a4b4a7c9c22be2a2b5867258d282938bf) Thanks [@lncitador](https://github.com/lncitador)! - Devtools: see what the server did for each request, and change the page from the panel.

  - The Timeline and Overview show the time each component spent in each phase (hydrate, update, call, render, dehydrate) and the Lucid queries of the request, with slow queries and likely N+1 flagged. Bound values are hidden unless `devtools.queries.bindings` is on.
  - An inspector (Ctrl/Cmd+Shift+X) shows the Edge templates and Livewire components under the pointer and opens them in your editor. The dev server marks each component template with `data-dev-src`.
  - Component data can be edited from the Components tab, through `$wire.set()`. Locked properties and synthesized values are read-only.
  - The new `livewire/recreated-element` rule reports elements an update replaced while they were open, focused or held a typed value.
  - An Accessibility tab runs axe-core (from your `node_modules`) on the page.
  - `livewire/unstable-id` no longer fires when a filter shows other `wire:key` rows.

  None of it runs while the devtools are off.

- [#8](https://github.com/izzyjs/livewire/pull/8) [`c95a9dd`](https://github.com/izzyjs/livewire/commit/c95a9dde1b725157584868acd02576f17640bbc0) Thanks [@lncitador](https://github.com/lncitador)! - Devtools for coding agents, and requests and recordings that last.

  - The dev server is an MCP server at `/__livewire/mcp`: `get_issues`, `run_doctor`, `get_template_source`, `get_routes`, `get_components`, `get_requests`, `get_request`, `search_history`, `list_recordings` and `get_recording_test`. `node ace livewire:mcp` shows how to connect an agent (`--write` adds it to `.mcp.json`). A server function registered with `panel.rpc(name, handler, { mcp })` becomes a tool too. Local only unless the client sends the devtools token; never in production; `devtools.mcp: false` turns it off.
  - A History tab keeps the requests the dev server answered, with their lifecycle and queries, across restarts (`devtools.history`), searchable by URL, component or SQL.
  - A Recorder tab records what you do on a page, replays it and compares the data with what was recorded, and exports it as a Japa test using `Livewire.test()`.

## 2.1.0

### Minor Changes

- [#7](https://github.com/izzyjs/livewire/pull/7) [`3d660e4`](https://github.com/izzyjs/livewire/commit/3d660e4fa0eeae4f2ee8704c9324dd8e84f1f60b) Thanks [@lncitador](https://github.com/lncitador)! - `livewire:doctor` can sign in as a user without a login form: set `devtools.doctor.user` to a function that returns one, and optionally `devtools.doctor.guard`.

- [#5](https://github.com/izzyjs/livewire/pull/5) [`3934a48`](https://github.com/izzyjs/livewire/commit/3934a48a01becd4f07dbdb50c4681418c667bec4) Thanks [@lncitador](https://github.com/lncitador)! - Add devtools that catch rendering problems the server cannot see:

  - The dev server checks pages, Livewire updates and templates, and prints what it finds in the terminal, with the template line.
  - A panel on your pages lists the issues live, the updates each component made (including elements Livewire had to replace), and the components on the page.
  - `node ace livewire:doctor` checks the whole app for CI and agents.
  - The `adonisjs-livewire/vite` plugin checks templates on save and shows errors in Vite's overlay.

  It reports Edge tags printed as text, ids that change on every render, `@each` without `wire:key`, duplicate ids and failing updates.

### Patch Changes

- [#3](https://github.com/izzyjs/livewire/pull/3) [`fee9f27`](https://github.com/izzyjs/livewire/commit/fee9f27d9916266be1e8bb8f43796e5ba1b228db) Thanks [@lncitador](https://github.com/lncitador)! - Fix unbalanced morph markers when components or block tags are nested inside `@if`/`@each`, add a `gotoPage()` alias to `WithPagination`, keep validation errors in the error bag when calling actions from `livewire.test()`, and make `livewire.actingAs()` actually authenticate the request context.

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
