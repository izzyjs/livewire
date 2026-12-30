# Installation

**adonisjs-livewire** is an AdonisJS package, so you will need to have an AdonisJS v7 application up and running before you can install and use it. If you need help setting up a new AdonisJS application, please see the [official AdonisJS documentation](https://docs.adonisjs.com).

## Prerequisites

Before installing, ensure your application meets the following minimum requirements:

- **Node.js**: `v24.0.0` or higher
- **AdonisJS**: `v7` (`@adonisjs/core`)
- **Edge.js**: `v6.2` or higher (`edge.js`)
- **Session, Shield and VineJS**: `@adonisjs/session`, `@adonisjs/shield` and `@vinejs/vine`. The official web starter kit (`npm init adonisjs@latest -- --kit=web`) ships with all of them.
- **Lucid (optional)**: `@adonisjs/lucid`, for [Lucid models in properties](properties#lucid-models). Apps on Kysely, Drizzle or any other data layer don't need it: see [records from any data layer](properties#records-from-kysely-drizzle-or-any-data-layer).

## Install adonisjs-livewire

Install the package using your preferred package manager:

```bash
pnpm add adonisjs-livewire
```

Or using `npm` or `yarn`:

```bash
npm install adonisjs-livewire
# or
yarn add adonisjs-livewire
```

Then run the Ace `configure` command to finish setting things up:

```bash
node ace configure adonisjs-livewire
```

The configure command:

1. **Registers providers**: appends `adonisjs-livewire/livewire_provider` and `adonisjs-livewire/view_provider` to the `providers` array in `adonisrc.ts`, and registers `adonisjs-livewire/commands`.
2. **Generates configuration**: creates the `config/livewire.ts` file.
3. **Registers asset routes**: the provider itself (no route file edits needed) serves `/livewire.js`, `/livewire.css`, and the `POST /livewire/update` action-call endpoint.

For a guided first component, see the [Quickstart](quickstart). For ready-made UI components, see [UI Components](ui-components).

## Set up your editor

Template mistakes are easier to catch while you type. The **Edge (Volar)** extension for VS Code checks your `.edge` files and gives you autocomplete for:

- `wire:*` directives such as `wire:model` and `wire:click`;
- `<livewire:...>` components and their properties;
- Edge tags, `<x-...>` components and the variables your component passes to its view;
- typos in `{{ }}` expressions, reported as errors on the exact column.

Install [Edge (Volar)](https://marketplace.visualstudio.com/items?itemName=izzyjs.vscode-edge-volar) from the Visual Studio Marketplace. There is nothing to configure: the language server detects `adonisjs-livewire` in your `package.json` and loads its plug-in. If you also use [Izzy UI](ui-components), its components get typed props too.

In an AdonisJS app, run `node ace add edge-volar-adonis --dev` as well to type the AdonisJS globals and `view.render()`.

Other editors (Neovim, Zed, Sublime) can use the same server: install `edge-volar-lsp` and point your LSP client at `edge-volar-lsp --stdio`. See [Edge Volar](https://github.com/izzyjs/edge-volar).

## Create a Layout File

Generate a layout file with the bundled Ace command:

```bash
node ace livewire:layout
```

This creates `resources/views/components/layouts/main.edge` (matching the `layout` key in `config/livewire.ts`):

```edge
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{ title ?? 'App' }}</title>

  {{-- Include Livewire's CSS --}}
  @livewireStyles()
</head>
<body>
  {{{ await $slots.main() }}}

  {{-- Include Livewire's JavaScript --}}
  @livewireScripts()
</body>
</html>
```

The `@livewireStyles` and `@livewireScripts` tags include the JavaScript and CSS assets adonisjs-livewire needs to function. The bundled JavaScript ships with Alpine.js included, so both are loaded together — you don't need to install Alpine.js separately.

> **Asset injection is automatic**
>
> Even without these tags, adonisjs-livewire automatically injects its `<link>`/`<script>` tags into any HTML response that renders a Livewire component (see `SupportAutoInjectedAssets`, injecting before `</head>`/`</body>`). Adding the tags explicitly still gives you control over exactly where they land in the markup, and lets you serve Alpine/CSS on pages that render no components. You can turn automatic injection off entirely by setting `injectAssets: false` in `config/livewire.ts` — see [Configuration File Breakdown](#configuration-file-breakdown) below.

## Configuration File Breakdown

`node ace configure adonisjs-livewire` already generates `config/livewire.ts` for you — adonisjs-livewire otherwise works out of the box with sensible defaults. The full set of options looks like this:

```ts
import { defineConfig } from 'adonisjs-livewire'

const livewireConfig = defineConfig({
  /**
   * Namespace directory where component TypeScript classes are located.
   */
  class_namespace: 'app/livewire',

  /**
   * Namespace directory where model classes referenced by wire:model
   * bindings are looked up.
   */
  models_namespace: 'app/models',

  /**
   * Directory single-file `.edge` components (a `<script server>` block +
   * template in one file, no separate class) are looked up under.
   */
  view_namespace: 'resources/views/livewire',

  /**
   * Default Edge layout used to wrap full-page components.
   */
  layout: 'components.layouts.main',

  /**
   * Whether adonisjs-livewire automatically injects its <link>/<script>
   * assets into responses that render a Livewire component.
   */
  injectAssets: true,

  /**
   * Whether components re-render before an HTTP redirect response is sent.
   */
  renderOnRedirect: false,

  /**
   * Theme used by the bundled pagination partial when a paginator's
   * `.links()` is called with no explicit view.
   */
  pagination_theme: 'tailwind',

  /**
   * Default placeholder view for lazy-loaded components, or null to fall
   * back to an empty `<div></div>`.
   */
  componentPlaceholder: null,

  /**
   * SPA navigation progress bar configuration.
   */
  navigate: {
    showProgressBar: true,
    progressBarColor: '#5A67D8',
  },

  /**
   * Action-call limits per request, enforced for security.
   */
  limits: {
    maxCalls: 10,
    maxSize: 1024 * 1024, // 1MB
    // maxComponents: 50, // no limit unless set
  },

  /**
   * Temporary local storage for wire:model="file" uploads before they're
   * committed to permanent storage via TemporaryUploadedFile#store().
   */
  temporaryFileUpload: {
    maxUploadTime: 5, // Minutes
    maxSize: 12 * 1024 * 1024, // Bytes (12MB)
    cleanup: true,
    cleanupRetentionHours: 24,
  },
})

export default livewireConfig
```

## Verifying Installation

Verify that installation succeeded by creating a test component:

```bash
node ace make:livewire TestComponent
```

Render the test component in an Edge view:

```edge
<livewire:test-component />
```

If the component renders without errors, your installation is complete!

## Build Your First Component

To see the pieces working together, we will build a post creation form that validates as the user types, with no client-side JavaScript and no API route.

Generate the component. A dot-notated name keeps it in a subdirectory:

```bash
node ace make:livewire post.create
```

That writes the class to `app/livewire/post/create.ts` and its template to `resources/views/livewire/post/create.edge`.

The class holds the state and the behaviour. `@validate()` attaches a VineJS schema to a property, and `this.validate()` either returns the validated data or throws after filling the error bag. Validation works on a component directly, exactly as it does on a [Form object](forms):

```ts title="app/livewire/post/create.ts"
import { Component, validate, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class Create extends Component {
  @validate(() => vine.string().minLength(1).maxLength(255))
  title: HasValidate<string> = ''

  @validate(() => vine.string().minLength(1))
  content: HasValidate<string> = ''

  async save() {
    const data = await this.validate()

    console.log(data.title, data.content)
  }

  async render() {
    return this.view.render('livewire/post/create')
  }
}
```

> ⚠️ **Give validated properties an initializer**
>
> `declare title: HasValidate<string>` also validates, but `declare` emits no property, so the value is missing from the data your template receives until the first update request assigns it. A template that reads it directly (`value="{{ title }}"`) then renders nothing on the first paint. Writing `title: HasValidate<string> = ''` keeps the property in the component's state from the start and costs nothing.

The template binds to those properties. `wire:model` is two-way binding, `wire:submit` calls a method instead of reloading the page, and `hasError`/`getFirstError` read the error bag (see [Validation](validation)):

```edge title="resources/views/livewire/post/create.edge"
<form wire:submit="save">
  <label>
    Title
    <input type="text" wire:model="title" />
    @if(hasError('title'))
      <span style="color: red;">{{ getFirstError('title') }}</span>
    @endif
  </label>

  <label>
    Content
    <textarea wire:model="content" rows="5"></textarea>
    @if(hasError('content'))
      <span style="color: red;">{{ getFirstError('content') }}</span>
    @endif
  </label>

  <button type="submit">Save Post</button>
</form>
```

> ⚠️ **Components must have a single root element**
>
> Exactly one root HTML element per component. The `<form>` is the root here. Multiple root elements will throw.

The form is deliberately unstyled so the moving parts stay visible. In a real application `save()` would persist and redirect rather than log:

```ts
async save() {
  const data = await this.validate()

  const post = await Post.create(data)

  return this.redirect('/posts')
}
```

Route straight to the component to render it as a full page inside your layout (see [Pages](pages)):

```ts title="start/routes.ts"
import router from '@adonisjs/core/services/router'

router.livewire('/post/create', 'post.create')
```

Start the server and visit `http://localhost:3333/post/create`:

```bash
node ace serve --hmr
```

Submitting the empty form shows both error messages without a reload, and filling both fields logs the values to your server console.

Where to go from here: [Components](components) for the lifecycle and nesting, [Properties](properties) for state, [Actions](actions) for methods and events, and [Forms](forms) for everything form-related.

## Advanced Configuration

The following sections cover scenarios most applications won't need.

### Disabling Automatic Asset Injection

If you want complete control over when and how assets are loaded, set `injectAssets` to `false` in `config/livewire.ts`:

```ts
const livewireConfig = defineConfig({
  injectAssets: false,
})
```

When disabled, you must manually include `@livewireStyles()` and `@livewireScripts()` in your layouts, or adonisjs-livewire won't function.

> ⚠️ **Not yet implemented**
>
> Laravel Livewire additionally supports hash-based, per-installation asset/update endpoints (`Livewire::setUpdateRoute()`, `Livewire::setScriptRoute()`), publishing assets to the `public/` directory (`livewire:publish --assets`), a `Livewire::forceAssetInjection()` escape hatch, and manually bundling Livewire + Alpine.js yourself. None of these exist in this port yet: the asset and update routes are always served from the fixed paths `/livewire.js`, `/livewire.css`, and `POST /livewire/update`, registered directly by `LivewireProvider`. If you need a different path or extra middleware on the update endpoint, register your own route ahead of the provider's or wrap it at the AdonisJS router/middleware level for now.

## Troubleshooting

### `/livewire.js` or `/livewire.css` return a 404

`LivewireProvider` registers these routes itself when your app boots — no route file edits are required. If you get a 404:

- Confirm `adonisjs-livewire/livewire_provider` is present in the `providers` array of `adonisrc.ts` (re-run `node ace configure adonisjs-livewire` if not).
- Make sure you didn't rename or remove the provider entry by hand after a merge/rebase.

### Alpine.js not available on pages without Livewire components

Since Alpine.js ships inside the bundled `livewire.js`, include `@livewireScripts()` even on pages that render no Livewire components:

```edge
<!DOCTYPE html>
<html>
  <head>
    @livewireStyles()
  </head>
  <body>
    {{-- No Livewire components, but we still want Alpine --}}
    <div x-data="{ open: false }">
      <button x-on:click="open = !open">Toggle</button>
    </div>

    @livewireScripts()
  </body>
</html>
```

### Components not updating, or errors in the browser console

- Ensure `@livewireStyles()` is in the `<head>` of your layout.
- Ensure `@livewireScripts()` is before `</body>` in your layout.
- Check your browser's developer console for JavaScript errors.
- Verify you're on a supported Node.js version (18+) and that `edge.js` is v6+.
- Confirm `POST /livewire/update` isn't being blocked by CORS, a CSRF middleware misconfiguration, or a reverse-proxy rule.

If issues persist, see the [Troubleshooting](troubleshooting) guide for more detailed debugging steps.
