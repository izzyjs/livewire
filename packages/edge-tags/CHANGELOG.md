# @izzyjs/edge-tags

## 1.1.0

### Minor Changes

- [#27](https://github.com/izzyjs/livewire/pull/27) [`cc33578`](https://github.com/izzyjs/livewire/commit/cc3357823bb9bec757b44352c21f59ed7dd3125e) Thanks [@lncitador](https://github.com/lncitador)! - Edge language server support for HTML-like elements. `@izzyjs/edge-tags` ships an `edgeLsp` plug-in declaring its `<x-name>`, `<disk::name>` and `<x-slot>` syntax, so the server checks those elements against the component's props. The Livewire plug-in declares `<livewire:name>` and types `@livewire`: the component must exist and attributes named like its public props must match their types.

## 1.0.0

### Major Changes

- [`4078fc9`](https://github.com/izzyjs/livewire/commit/4078fc96b1f34276491262448ba856dc610aea52) Thanks [@lncitador](https://github.com/lncitador)! - Extracts HTML-like Edge.js tag transpilation (`<x-name>`, `<mount::name>`, `<x-mount::name>`, and both `<x-slot:name>`/`<x-slot name="...">` slot forms) into a new standalone, independently maintained package, `@izzyjs/edge-tags`.

  `adonisjs-livewire`'s `view_provider` now registers `@izzyjs/edge-tags` instead of the unmaintained third-party `edge-tags` package (last published 2025-03-25, still pre-1.0). `@izzyjs/ui` no longer registers its own tag processor — `view_provider`'s registration covers `<ui::name>` and every other disk-qualified form too, so nothing changes for consumers of `@izzyjs/ui` beyond the dependency swap.

  Additionally fixes component resolution when nested directories use slash notation (e.g. `@!livewire("settings/update_profile_information")`).
