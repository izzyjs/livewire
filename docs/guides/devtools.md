# Devtools

Some mistakes in Edge templates and Livewire components break nothing on the server: the page renders, the tests pass, and the problem only shows in the browser. An icon prints as `@svg('phone')` instead of drawing. A dropdown closes on every keystroke. A date picker forgets its value after an update.

adonisjs-livewire checks for these problems in two places:

- **While you develop**: the dev server checks every page and every Livewire update it sends, and prints what it finds in the terminal running `node ace serve`.
- **On demand or in CI**: `node ace livewire:doctor` renders every page and component of your app and reports what it finds, with an exit code.

Both also write a JSON report, so coding agents can read the same findings without a browser.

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

Everything found so far is kept in `tmp/livewire-devtools.json`.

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

Give the doctor a login form to fill in, with a user that exists in your development database:

```ts
// config/livewire.ts
export default defineConfig({
  devtools: {
    doctor: {
      login: { path: '/login', fields: { email: 'demo@example.com', password: 'password' } },
      // URLs no route lists, and URLs to leave out (`*` matches anything)
      visit: ['/deals/1'],
      skip: ['/logout', '/admin/*'],
    },
  },
})
```

The doctor reads the `_csrf` field from the form, posts it with your fields, and keeps the session cookie for the following pages.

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
  },
})
```
