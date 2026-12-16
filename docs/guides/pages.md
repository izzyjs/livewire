# Pages

Livewire components can be used as entire pages by assigning them directly to routes.

## Routing To Components

Use the `router.livewire()` helper (registered on AdonisJS's own router) in your routes file:

```ts
// start/routes.ts
import router from '@adonisjs/core/services/router'

router.livewire('/dashboard', 'dashboard')
```

When you visit the URL, the component renders as a complete page, wrapped in your application's layout.

If the component name is omitted, it's derived from the route pattern itself (slashes become dots):

```ts
router.livewire('/admin/users') // resolves to the "admin.users" component
```

## Layouts

Components rendered via `router.livewire()` use the layout configured in `config/livewire.ts`'s `layout` option — `components/layouts/main` by default:

```ts
// config/livewire.ts
export default defineConfig({
  layout: 'components/layouts/main',
  // ...
})
```

Make sure that file exists and includes a `slots.main()` placeholder:

```edge
{{-- resources/views/components/layouts/main.edge --}}
<!DOCTYPE html>
<html>
<head>
  <title>{{ title || 'My App' }}</title>
</head>
<body>
  {{{ slots.main() }}}
</body>
</html>
```

## Component-Specific Layouts

To use a different layout for one component, use the `@layout()` decorator, with optional props passed through to the layout template as locals:

```ts
import { Component } from 'adonisjs-livewire'
import { layout } from 'adonisjs-livewire/decorators'

@layout('components/layouts/admin', { sidebar: true })
export default class AdminDashboard extends Component {
  async render() {
    return this.view.render('livewire/admin_dashboard')
  }
}
```

`sidebar` is then available as a template local inside `admin.edge` (`{{ sidebar }}`).

> There's no fluent `this.view.layout(...)` alternative here — `@layout()` is the only way to set it.

## Setting The Page Title

First, make sure your layout reads a dynamic title:

```edge
<head>
  <title>{{ title || 'My App' }}</title>
</head>
```

Then add `@title()` above your component class:

```ts
import { Component } from 'adonisjs-livewire'
import { title } from 'adonisjs-livewire/decorators'

@title('Dashboard')
export default class Dashboard extends Component {
  async render() {
    return this.view.render('livewire/dashboard')
  }
}
```

> Like `@layout()`, there's no fluent `this.view.title(...)` method — only the decorator. For a *dynamic* title (built from a component property, computed at render time), share it directly instead: `this.view.share({ title: `Post: ${this.post.title}` })` inside `render()`.

## Setting Additional Layout Regions

Blade's `<x-slot:name>` syntax for injecting extra named regions into a layout (beyond the main body) doesn't have a direct equivalent here — Edge's `@layout()` only forwards a single `slots.main()` region. To pass additional markup into the layout, render it to a string and pass it through as a prop instead:

```ts
@layout('components/layouts/admin', {
  breadcrumbs: '<a href="/">Home</a> / Dashboard',
})
export default class AdminDashboard extends Component {
  // ...
}
```

```edge
{{-- components/layouts/admin.edge --}}
<nav>{{{ breadcrumbs }}}</nav>
{{{ slots.main() }}}
```

## Accessing Route Parameters

Route parameters are merged into the params object passed to the component's `mount()`. They arrive as strings, as in the URL:

```ts
router.livewire('/users/:id', 'user-detail')
```

```ts
import { Component } from 'adonisjs-livewire'
import User from '#models/user'

export default class UserDetail extends Component {
  declare user: User

  async mount({ id }: { id: string }) {
    this.user = await User.findOrFail(id)
  }

  async render() {
    return this.view.render('livewire/user_detail')
  }
}
```

## Using Route Model Binding

`@bind()` reflects a `mount()` parameter's declared TypeScript type and, if that type has a static `findOrFail()` (any Lucid model qualifies), resolves it automatically before your method runs:

```ts
router.livewire('/users/:user', 'user-detail')
```

```ts
import { Component } from 'adonisjs-livewire'
import { bind } from 'adonisjs-livewire/decorators'
import User from '#models/user'

export default class UserDetail extends Component {
  declare user: User

  @bind()
  async mount(_params: Record<string, any>, user: User) {
    this.user = user
  }

  async render() {
    return this.view.render('livewire/user_detail')
  }
}
```

`user` resolves via `User.findOrFail(params.user)` because the route parameter and the typed `mount()` parameter share the same name (`user`).

> Unlike PHP Livewire's `mount(User $user)`, the **first** parameter of a `@bind()`-decorated `mount()` is always the raw params object — typed, auto-resolved parameters start from the *second* position onward.

## See Also

- [Nesting](/docs/understanding-nesting): the same `mount()` param-to-property assignment applies to nested (non-page) components too

---

## Rendering Inside A Regular Controller Or Closure Route

You don't have to use `router.livewire()`. A component can also be included from any normal Edge view rendered by a controller action or closure route — useful when the page needs more than just the component (a full layout with other page-specific markup, breadcrumbs, etc.):

```ts
// start/routes.ts
router.get('/users/:id', async ({ params, view }) => {
  return view.render('pages/user_detail', { userId: params.id })
})
```

```edge
{{-- resources/views/pages/user_detail.edge --}}
<livewire:user-detail :userId="userId" />
```

The component's `mount()` still receives the parameter the same way:

```ts
import { Component } from 'adonisjs-livewire'
import User from '#models/user'

export default class UserDetail extends Component {
  declare user: User

  async mount({ userId }: { userId: string }) {
    this.user = await User.findOrFail(userId)
  }

  async render() {
    return this.view.render('livewire/user_detail')
  }
}
```

## Stacking Multiple Layouts

Stack more than one `@layout()` decorator on the same class to nest layouts — the one closest to the class wraps first (innermost), and each one above it wraps the previous result (outermost last). Reading top-to-bottom in code matches outside-to-inside in the rendered output:

```ts
import { Component } from 'adonisjs-livewire'
import { layout } from 'adonisjs-livewire/decorators'

@layout('components/layouts/app')
@layout('components/layouts/admin_sidebar', { activeTab: 'users' })
export default class UserAdmin extends Component {
  async render() {
    return this.view.render('livewire/user_admin')
  }
}
```

Here `admin_sidebar` (closest to the class) wraps the component first, and `app` (outermost) wraps that result — producing `app > admin_sidebar > component`.
