# @izzyjs/edge-tags

## 1.0.0

### Major Changes

- [`4078fc9`](https://github.com/izzyjs/livewire/commit/4078fc96b1f34276491262448ba856dc610aea52) Thanks [@lncitador](https://github.com/lncitador)! - Extracts HTML-like Edge.js tag transpilation (`<x-name>`, `<mount::name>`, `<x-mount::name>`, and both `<x-slot:name>`/`<x-slot name="...">` slot forms) into a new standalone, independently maintained package, `@izzyjs/edge-tags`.

  `adonisjs-livewire`'s `view_provider` now registers `@izzyjs/edge-tags` instead of the unmaintained third-party `edge-tags` package (last published 2025-03-25, still pre-1.0). `@izzyjs/ui` no longer registers its own tag processor — `view_provider`'s registration covers `<ui::name>` and every other disk-qualified form too, so nothing changes for consumers of `@izzyjs/ui` beyond the dependency swap.

  Additionally fixes component resolution when nested directories use slash notation (e.g. `@!livewire("settings/update_profile_information")`).
