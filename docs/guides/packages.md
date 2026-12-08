# Package Development

To include Livewire components in an AdonisJS package, you register them from your package's service provider, the same way you would register any other application binding.

> ⚠️ **Not yet implemented.** The real Livewire (PHP) framework ships a `Livewire::addNamespace()` API that lets a package register its own view/class namespace (e.g. `<livewire:mypackage::counter />`). This TypeScript port has no namespace-registration mechanism and no `namespace::name` component-name syntax — `ComponentRegistry` only resolves components from the app's single configured `class_namespace` / `view_namespace` directories (see `class_namespace` and `view_namespace` in [Installation](installation)), or from classes registered manually with `Livewire.component()`. If you need to ship components from a package today, register each one explicitly as shown below.

## Registering components manually

A package's service provider can call `Livewire.component()` to register a component class under an explicit name, bypassing the `class_namespace` directory convention entirely:

```ts
// providers/my_package_provider.ts
import type { ApplicationService } from '@adonisjs/core/types'
import Counter from '../components/counter.js'

export default class MyPackageProvider {
  constructor(protected app: ApplicationService) {}

  async boot() {
    const { default: Livewire } = await import('@lncitador/adonisjs-livewire/services/main')

    Livewire.component('mypackage.counter', Counter)
  }
}
```

The component can then be rendered from any view under the name you registered it with:

```edge
<livewire:mypackage.counter />
```

`Livewire.component(name, Ctor)` always overwrites any previous registration for that name and takes priority over the filesystem-based resolution (class files under `class_namespace`, or single-file `.edge` components under `view_namespace`) — see `ComponentRegistry.resolve()` in `packages/livewire/src/component_registry.ts`.

## Registering Lucid models

If your package's components rely on binding Lucid models as public properties (see [Properties](properties)), and the model doesn't live under the app's default model resolution path, register it the same way with `Livewire.registerModel()`:

```ts
import Livewire from '@lncitador/adonisjs-livewire/services/main'
import Post from '../models/post.js'

Livewire.registerModel('mypackage.post', Post)
```

This lets `ModelSynth` dehydrate/hydrate the model without relying on directory-convention lookup.

## File naming

Livewire single-file components use an `.edge` extension, resolved from the configured `view_namespace` directory (default `resources/views/livewire`) — there's no bolt-emoji filename convention to worry about in this port, unlike PHP Livewire. Keep filenames as plain, snake_case or kebab-case `.edge` files (e.g. `counter.edge`), matching whatever name you pass to `Livewire.component()` or the directory-convention name AdonisJS would otherwise derive.
