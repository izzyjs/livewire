# @lazy

The `@lazy` decorator loads a component only when it becomes visible in the viewport, preventing slow components from blocking initial page rendering.

## Basic Usage

Apply `@lazy()` to any component class that should be lazy-loaded:

```ts
import { Component } from 'adonisjs-livewire'
import { lazy } from 'adonisjs-livewire/decorators'

@lazy()
export default class Revenue extends Component {
  amount = 0

  async mount() {
    // Slow database query...
    this.amount = await Transaction.monthToDate().sum('amount')
  }

  async render() {
    return this.view.render('livewire/revenue')
  }
}
```

```edge
<div>
  Revenue this month: {{ amount }}
</div>
```

With `@lazy()`, the component initially renders an empty `<div></div>` (or the defined `placeholder()`) and only loads for real when entering the viewport — typically when the user scrolls down to it.

## Lazy vs Defer

There are two ways to defer component loading:

- **Lazy loading (`@lazy`)**: the component loads when it becomes visible in the viewport (when the user scrolls to it).
- **Deferred loading (`@defer`)**: the component loads immediately after initial page load completes, regardless of scroll position.

Use `@lazy` for below-the-fold components that the user might never scroll to view. Use [`@defer`](attribute-defer) for components that are always visible but require expensive calculations.

## Rendering Placeholders

By default, Livewire renders an empty `<div></div>` while the component is loading. You can provide a custom placeholder by defining a `placeholder()` method:

```ts
import { Component } from 'adonisjs-livewire'
import { lazy } from 'adonisjs-livewire/decorators'

@lazy()
export default class Revenue extends Component {
  amount = 0

  async mount() {
    this.amount = await Transaction.monthToDate().sum('amount')
  }

  placeholder() {
    return `
      <div>
        <div class="animate-pulse bg-gray-200 h-20 rounded"></div>
      </div>
    `
  }

  async render() {
    return this.view.render('livewire/revenue')
  }
}
```

The user will see a skeleton placeholder until the component enters the viewport and finishes loading.

> [!WARNING]
> If your placeholder's root element is a `<div>`, your component's root element must also be a `<div>`.

If no `placeholder()` method is defined, Livewire checks the global `componentPlaceholder` setting in `config/livewire.ts` before falling back to an empty `<div></div>` — see [Lazy Loading → Placeholders](lazy#using-the-placeholder-method) for details.

## Bundling Requests

By default, lazy components load in parallel, each with its own isolated network request. To bundle multiple lazy components into a single request, pass `bundle: true` in the options:

```ts
@lazy(true, { bundle: true })
export default class Revenue extends Component {
  // ...
}
```

Now, if there are ten `Revenue` components on the page, all ten will load via a single batched request instead of ten parallel requests.

Internally, `bundle: true` is equivalent to `isolate: false` — the second decorator parameter is the isolation flag (`shouldIsolate`), and the `bundle` option simply flips it when not passed explicitly.

## Alternative Approaches

### Using the `lazy` Tag Attribute

Instead of the decorator, you can mark specific instances of a component as lazy using the `lazy` attribute directly in the Edge tag:

```edge
<livewire:revenue lazy />
```

This is useful when you want only certain instances of a component to be lazy-loaded. See [Lazy Loading](lazy) for `lazy="on-load"` and `lazy.bundle` variants.

### Overriding the Decorator

If a component has `@lazy()` but you want to load it immediately in a specific case, pass `:lazy="false"` on the tag:

```edge
<livewire:revenue :lazy="false" />
```

## When to Use

Use `@lazy` when:

- The component contains slow operations (database queries, API calls) that would delay initial page load.
- The component is below the fold and the user may never scroll to it.
- You want to improve perceived performance by rendering the main page faster.
- You have multiple expensive components on the same page.

## Learn More

For complete documentation on lazy loading, including placeholders, bundling strategies, and passing parameters, see [Lazy Loading](lazy).

## Reference

```ts
function lazy(
  shouldIsolate: boolean = true,
  options?: { bundle?: boolean }
): ClassDecorator
```

| Parameter       | Type                        | Default | Description                                                                                   |
| --------------- | --------------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `shouldIsolate` | `boolean`                   | `true`  | If `true`, the component loads in an isolated request; if `false`, it is bundled with others. |
| `options.bundle`| `boolean \| undefined`      | `undefined` | Shortcut for `shouldIsolate: false` — bundles this component with other lazy components.    |
