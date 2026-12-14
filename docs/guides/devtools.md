# Devtools

Some mistakes in Edge templates and Livewire components break nothing on the server: the page renders, the tests pass, and the problem only shows in the browser. An icon prints as `@svg('phone')` instead of drawing. A dropdown closes on every keystroke. A date picker forgets its value after an update.

adonisjs-livewire checks for these problems while you work and on demand:

- **In the terminal**: the dev server checks every page and every Livewire update it sends, and prints what it finds where `node ace serve` runs.
- **In the browser**: a panel on your pages lists those problems as they happen, the updates each component made, and the components on the page.
- **In Vite**: an optional plugin checks templates as you save them, and shows errors in Vite's error overlay.
- **On demand or in CI**: `node ace livewire:doctor` renders every page and component of your app and reports what it finds, with an exit code.

All of them also write a JSON report, so coding agents can read the same findings without a browser.

## In the dev server

Nothing to install: the checks are on in development (`NODE_ENV=development`) and off in production and tests. Each problem is printed once, with the template line it comes from and how to fix it:

```
✖ livewire  @svg is not at the start of its line, Edge prints it as text
  resources/views/livewire/activities.edge:32
  found  @svg('lucide:sticky-note', { class: 'size-4' })</span>
  fix    Put the tag on its own line.

⚠ livewire  2 elements with ids izzy-time-… get new ids on every render, e.g. <span>
  /activities · activities · create()
  found  id="izzy-time-75a523-label" → id="izzy-time-3befdb-label"
  fix    Give them fixed ids, or a wire:key.
```

The second entry names the page, the component and the action (`create()`) whose update caused it.

The checks run after the response is sent, so they never slow down or change a response.

Everything found so far is kept in `tmp/livewire-devtools.json`. When a problem goes away, after you fix a template or a page renders without it, the terminal says so:

```
✔ livewire  fixed: @svg is not at the start of its line, Edge prints it as text resources/views/livewire/activities.edge:32
```

## In the browser

In development, `@livewireScripts` also loads a small panel. It shows as a button in the bottom right corner, with the number of errors and warnings; click it, or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd>, to open it.

- **Overview** shows the versions of AdonisJS, adonisjs-livewire, Edge, Lucid, Vite and Node, how many components and routes the app has, the result of the last `livewire:doctor` run (with a button to run it again), and which route and controller rendered this page. Other packages add their own cards here.
- **Issues** lists what the server found, live: every page you open and every update you make is checked. Show the problems of this page or of the whole app. For each one you get why it matters and how to fix it, with buttons to open the template in your editor, highlight the element on the page, and copy the issue as text to paste into a coding agent.
- **Timeline** lists the Livewire requests this page sent, one entry per component update: component, action, time, and what the browser did with the response. Click one to see:

  - **Data changes**: each property of the component before and after the update.
  - **Timing**: the round trip, the time the server spent on each component (from the `Server-Timing` header the dev server adds), and the size of the request, the response and the HTML.
  - **Replaced elements**: `morphed` is the normal case. `12 elements replaced` means Livewire threw elements away and created them again because their id or `wire:key` changed. Anything the browser did to those elements is lost, such as an open dropdown, a typed value or a drawn picker.

  The timeline is kept for the browser tab, so it survives a page reload.

- **Components** lists the Livewire components on the page with their current data; hover one to highlight it.
- **Routes** lists the routes of the app: methods, pattern, name, handler (click it to open the controller), middleware, and whether `livewire:doctor` visits it, or why not. The route that rendered this page is highlighted. Livewire's own routes are hidden unless you ask for them.
- **Commands** runs Ace commands from the panel and streams their output, such as `livewire:doctor`. Commands that change files ask before running. See [Commands](#commands).

The panel lives in a shadow root, so your CSS does not change it, and it moves into a modal `<dialog>` while one is open so you can still use it. It only exists when the devtools are on: in production `@livewireScripts` does not load it.

### Commands

The **Commands** tab runs the commands packages registered for it, as `node ace <command>` in the folder of the dev server, and streams the output into the panel. One command runs at a time; the last five runs are kept.

They never go through a shell, and only take what was registered: fixed flags, and arguments that must match a pattern (by default letters, digits and `. _ / : -`, never starting with `-`). The panel asks before running a command that changes files.

Commands are off in production. In development, the server accepts them from this machine only. To use the panel from another device, for example a phone on the same network, the dev server prints a token the first time it refuses a request; the panel asks for it once and keeps it for the browser tab.

To turn commands off, set `devtools.commands` to `false`.

## Extending the panel

Other packages, and your app, can add tabs, Overview cards, commands and server functions to the panel. Get the panel from the container in a provider's `ready()` hook; it is only there when the devtools are on, so check first:

```ts
// providers/my_provider.ts
import { devtoolsPanel } from 'adonisjs-livewire/devtools'

export default class MyProvider {
  constructor(protected app: ApplicationService) {}

  async ready() {
    const panel = await devtoolsPanel(this.app)
    if (!panel) return

    // A server function the tab calls with api.rpc('my-package:status', input)
    panel.rpc('my-package:status', async (input) => ({ ok: true }))

    // A tab: an ES module that exports mount(el, api)
    panel.registerTab({
      id: 'my-package',
      title: 'My package',
      source: 'my-package',
      script: new URL('../devtools/tab.js', import.meta.url),
    })

    // A card on the Overview tab
    panel.addOverviewSection({
      id: 'my-package',
      title: 'My package',
      source: 'my-package',
      load: async () => ({
        items: [{ level: 'ok', text: 'Everything is fine' }],
        actions: [{ label: 'Open', tab: 'my-package' }],
      }),
    })

    // A command for the Commands tab
    panel.registerCommand({
      name: 'my:sync',
      description: 'Syncs things',
      source: 'my-package',
      args: [{ name: 'target', placeholder: 'users', required: true }],
      variants: [
        { label: 'Preview', flags: ['--dry-run'] },
        { label: 'Apply', flags: [], writes: true },
      ],
    })
  }
}
```

A package that does not depend on adonisjs-livewire can check `app.container.hasBinding('livewire.devtools.panel')` and make that binding instead of importing `devtoolsPanel`.

The tab module runs in the browser, inside the panel's shadow root. It is loaded the first time the tab opens, and `mount` runs once:

```js
// devtools/tab.js
export function mount(el, api) {
  el.append(api.h('div', { class: 'empty' }, 'Loading…'))
  api.rpc('my-package:status').then((status) => {
    el.replaceChildren(api.h('pre', {}, JSON.stringify(status, null, 2)))
  })
  // Optional: return a function to clean up
}
```

`api` gives the tab:

| Member                                              |                                                                              |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| `h(tag, props, ...children)`                        | Creates an element. `onclick` and other `on*` props add listeners            |
| `rpc(name, input?)`                                 | Calls a server function; rejects with its error message                      |
| `on(event, fn)`                                     | Listens to events from the server, such as `command:exit`; returns `off()`   |
| `runCommand(name, args?, variant?)`                 | Runs a registered command (asks first when it changes files)                 |
| `openTab(id)`                                       | Switches to another tab                                                      |
| `setBadge(value)`                                   | Shows a number next to the tab title; `null` hides it                        |
| `css(text)`                                         | Adds styles to the tab                                                       |
| `editorUrl(file, line)`, `openInEditor(file, line)` | Links to the configured editor                                               |
| `highlight(el)`, `components()`                     | Highlights an element of the page; lists the Livewire components on the page |
| `copy(text)`, `toast(text)`                         | Copies text and confirms it; shows a short message                           |

With variants, the panel shows one button per variant, and the first one runs when none is picked, for example from an Overview card. List the one that changes nothing first.

Server functions are reached at `POST /__livewire/devtools/rpc/<name>`, with the same rules as commands: development only, from this machine or with the token, and with the CSRF token of the page.

## In Vite

Add the plugin to `vite.config.ts` to check templates the moment you save them, without opening a page:

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import adonisjs from '@adonisjs/vite/client'
import livewire from 'adonisjs-livewire/vite'

export default defineConfig({
  plugins: [
    adonisjs({
      entryPoints: ['resources/css/app.css', 'resources/js/app.js'],
      reload: ['resources/views/**/*.edge'],
    }),
    livewire(),
  ],
})
```

When a saved template has an error, it shows in Vite's error overlay with the template lines around it, and stays there across page reloads until you fix it. Click the file name to open it in your editor.

Under `node ace serve` the plugin runs in the same process as the dev server: the terminal and the browser panel update too, and nothing is printed twice. Options:

| Option     | Default                      |                                     |
| ---------- | ---------------------------- | ----------------------------------- |
| `views`    | `'resources/views'`          | Edge views folder                   |
| `livewire` | `'resources/views/livewire'` | Livewire templates folder           |
| `overlay`  | `true`                       | Show errors in Vite's error overlay |

## `livewire:doctor`

```bash
node ace livewire:doctor
```

The command boots your app in the same process, without opening a port. Then it:

1. Visits every `GET` route without parameters.
2. Checks each page.
3. Sends a `$refresh` to every Livewire component on the page and compares the new markup with the first render.
4. Checks every template, including branches no render reached.

```
Logged in at /login
Rendering 8 pages…
  ✖ /             1 error
  ✓ /dashboard
  ⚠ /activities   9 warnings
  ⚠ templates     8 warnings

…

2 errors, 17 warnings · wrote tmp/livewire-doctor.json
```

It exits with code `1` when it finds an error, so it can fail a CI job.

| Flag                                 |                                                                      |
| ------------------------------------ | -------------------------------------------------------------------- |
| `--json`                             | Print the JSON report instead of the summary, for agents and scripts |
| `--strict`                           | Exit with code `1` on warnings too                                   |
| `--only=/dashboard --only=/pipeline` | Visit only these URLs                                                |
| `--report=path.json`                 | Where to write the report, `tmp/livewire-doctor.json` by default     |

### Pages behind a login

The doctor visits pages like a signed-out visitor, so pages behind the `auth` middleware redirect it to the login page and are skipped. Tell it which user to be:

```ts
// config/livewire.ts
import User from '#models/user'

export default defineConfig({
  devtools: {
    doctor: {
      user: () => User.findByOrFail('email', 'demo@example.com'),
      // URLs no route lists, and URLs to leave out (`*` matches anything)
      visit: ['/deals/1'],
      skip: ['/logout', '/admin/*'],
    },
  },
})
```

No password or login form is involved. The doctor adds a route that only exists in its own process, behind a random URL. That route calls `auth.use(guard).login(user)`, the same call your login controller makes, and the doctor keeps the session cookie for the pages that follow. It works with any session store and any way your users normally sign in: social login, magic links or two-factor. Set `guard` to use a guard other than the default.

If you would rather go through your real login form, give its path and fields instead. The doctor reads the `_csrf` field from the form and posts it with your fields:

```ts
doctor: {
  login: { path: '/login', fields: { email: 'demo@example.com', password: 'password' } },
}
```

## What is checked

| Rule                        | Level   | What it means                                                                                                                                                                                                                                                        |
| --------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edge/tag-as-text`          | error   | An Edge tag is not at the start of its line, so Edge printed it as text (`<span>@svg('x')</span>`). Found in the rendered HTML and in the templates themselves.                                                                                                      |
| `edge/mustache-as-text`     | error   | `{{ … }}` reached the browser as text, usually from a template that is not compiled by Edge.                                                                                                                                                                         |
| `livewire/unstable-id`      | warning | An element gets a different `id` each time its component renders. Livewire pairs elements by `wire:key`, then `id`, so it throws these elements away on every update: open dropdowns and dialogs close, and what JavaScript drew inside them is lost. Use fixed ids. |
| `livewire/each-without-key` | warning | The first element in an `@each` loop of a Livewire template has no `wire:key`. Without one, Livewire pairs rows by position and can update the wrong row after one is added, removed or moved.                                                                       |
| `html/duplicate-id`         | warning | Two elements on a page share an `id`: labels, `aria-*` references and scripts reach only the first.                                                                                                                                                                  |
| `livewire/update-failed`    | error   | `livewire:doctor` only: refreshing the component returned an error.                                                                                                                                                                                                  |

## The report

Both write the same JSON shape. Each issue says what is wrong (`message`), why it matters (`why`), how to fix it (`fix`), and where it is: the template `file` and `line` when it can be found, and the `url`, `component` and `action` where it showed up.

```json
{
  "generatedAt": "2026-12-11T19:37:03.776Z",
  "summary": { "errors": 1, "warnings": 1 },
  "issues": [
    {
      "rule": "edge/tag-as-text",
      "level": "error",
      "message": "@svg is not at the start of its line, Edge prints it as text",
      "why": "Edge only reads a tag at the start of a line …",
      "fix": "Put the tag on its own line.",
      "found": "@svg('lucide:sticky-note', { class: 'size-4' })</span>",
      "file": "resources/views/livewire/activities.edge",
      "line": 32,
      "count": 1
    }
  ]
}
```

If you work with a coding agent, tell it to run `node ace livewire:doctor --json` after changing templates, or to read `tmp/livewire-devtools.json`. For example, in your `AGENTS.md` or `CLAUDE.md`:

```md
After changing Edge templates or Livewire components, run `node ace livewire:doctor --json`
and fix every error it reports before finishing.
```

## Configuration

```ts
// config/livewire.ts
export default defineConfig({
  devtools: {
    // Checks in the dev server: on in development by default
    enabled: true,
    // Report written by the dev server; false writes none
    reportFile: 'tmp/livewire-devtools.json',
    // The browser panel
    panel: true,
    // Editor of "Open in editor": vscode, cursor, windsurf, zed, phpstorm, webstorm,
    // sublime, or a URL such as 'idea://open?file={file}&line={line}'; false hides it
    editor: 'vscode',
    // Run commands from the panel (never in production)
    commands: true,
  },
})
```
