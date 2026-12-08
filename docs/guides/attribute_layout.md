# @layout

The `@layout()` decorator specifies which Edge layout a full-page component should render inside, letting you customize the wrapping layout on a per-component basis.

## Basic usage

Apply `@layout()` above a component class to use a specific layout instead of the app's default:

```ts
import { Component } from 'adonisjs-livewire'
import { layout } from 'adonisjs-livewire/decorators'

@layout('components/layouts/dashboard')
export default class Posts extends Component {
  async render() {
    return this.view.render('livewire/posts')
  }
}
```

This component renders inside `resources/views/components/layouts/dashboard.edge` instead of the app's default layout.

## Default layout

By default, components rendered via `router.livewire()` use the layout configured in `config/livewire.ts`:

```ts
// config/livewire.ts
export default defineConfig({
  layout: 'components/layouts/main',
  // ...
})
```

`@layout()` overrides this default for a specific component.

## Passing data to layouts

Pass a second argument to `@layout()` to forward additional data to the layout template as locals:

```ts
@layout('components/layouts/dashboard', { title: 'Posts Dashboard' })
export default class Posts extends Component {
  // ...
}
```

Inside the layout file, `title` is available as a regular Edge local:

```edge
{{-- resources/views/components/layouts/dashboard.edge --}}
<!DOCTYPE html>
<html>
<head>
  <title>{{ title ?? 'My App' }}</title>
</head>
<body>
  {{{ await $slots.main() }}}
</body>
</html>
```

The rendered component's HTML is injected wherever the layout calls `$slots.main()` — that slot name is fixed; `@layout()` only ever forwards the component's markup into `main`.

> There's no fluent `this.view.layout(...)` alternative in this port — `@layout()` is the only way to set a component's layout. For a title that needs to be computed at render time rather than passed as a static prop, share it directly instead: `this.view.share({ title: ... })` inside `render()` (see [@title](attribute-title)).

## Using different layouts per page

A common pattern is applying a different layout per section of your app:

```ts
// Admin pages
@layout('components/layouts/admin')
export default class AdminIndex extends Component { }

// Marketing pages
@layout('components/layouts/marketing')
export default class Landing extends Component { }

// Dashboard pages
@layout('components/layouts/dashboard')
export default class Dashboard extends Component { }
```

### Stacking multiple layouts

Stack more than one `@layout()` decorator on the same class to nest layouts. The decorator closest to the class wraps first (innermost); each one above it wraps the previous result (outermost last) — reading top-to-bottom in code matches outside-to-inside in the rendered output:

```ts
@layout('components/layouts/app')
@layout('components/layouts/admin_sidebar', { activeTab: 'users' })
export default class UserAdmin extends Component {
  async render() {
    return this.view.render('livewire/user_admin')
  }
}
```

Here `admin_sidebar` (closest to the class) wraps the component first, and `app` (outermost) wraps that result — producing `app > admin_sidebar > component`.

## When to use

Use `@layout()` when:

- You have multiple layouts in your application (admin, marketing, dashboard, etc.)
- A specific page needs a different layout than the default configured in `config/livewire.ts`
- You're building a full-page component (registered via `router.livewire()`), not a regular nested component
- You want to keep layout configuration close to the component definition

> `@layout()` only applies to full-page components. Regular components rendered inside other views (via `<livewire:name />`) don't use layouts at all — the wrapping page's own layout already handles that.

## Learn more

For more on full-page components, route registration, and layout configuration defaults, see [Pages](pages#layouts).

## Reference

| Parameter | Type                | Default   | Description                                            |
| --------- | ------------------- | --------- | ------------------------------------------------------- |
| `name`    | `string`             | `'main'`  | Path of the Edge layout to render the component inside |
| `props`   | `Record<string, any>` | `{}`      | Additional data forwarded to the layout as locals       |
