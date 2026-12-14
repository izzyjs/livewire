---
'adonisjs-livewire': minor
---

Devtools: the browser panel loads its tabs from the server, so other packages can add their own.

- `DevtoolsPanel` (from `adonisjs-livewire/devtools`, bound as `livewire.devtools.panel`) has `registerTab`, `rpc`, `addOverviewSection` and `registerCommand`. Server functions answer at `POST /__livewire/devtools/rpc/:name`, from the same machine or with the token the dev server prints.
- An Overview tab shows versions, app counts, the last `livewire:doctor` run, this request's route, and cards from other packages.
- The Timeline tab replaces Updates. It shows a data diff, payload sizes and Server-Timing for each component, and keeps them for the browser tab.
- A Routes tab lists each route's handler and middleware, and whether `livewire:doctor` visits it.
- A Commands tab runs registered Ace commands without a shell and streams their output. It asks first before a command that changes files, and is off in production or with `devtools.commands = false`.
