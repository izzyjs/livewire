# Redirecting

**adonisjs-livewire** provides server-side redirection methods within component actions, supporting both full HTTP redirects and SPA page transitions via `wire:navigate`.

## Standard Redirects (`redirect`)

Redirect to any relative or absolute URL using `this.redirect()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class LogoutButton extends Component {
  async logout() {
    await this.ctx.auth.use('web').logout()

    return this.redirect('/login')
  }
}
```

## SPA Redirects (`navigate: true`)

To execute a client-side SPA redirect using Livewire's `wire:navigate` engine (avoiding full page reloads), pass `true` as the second argument:

```ts
import { Component } from 'adonisjs-livewire'

export default class PostForm extends Component {
  async save() {
    // Save post logic...

    // Performs an SPA navigation transition to /posts
    return this.redirect('/posts', true)
  }
}
```

## Redirecting to Named Routes (`redirectRoute`)

To redirect to a named route registered in AdonisJS (`start/routes.ts`), use `this.redirectRoute()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class UserEditor extends Component {
  async save() {
    const userId = 42

    // Resolves route name via AdonisJS router: route('users.show', { id: 42 })
    return this.redirectRoute('users.show', { id: userId })
  }
}
```

To use SPA navigation with named route redirects, pass `true` as the third parameter:

```ts
return this.redirectRoute('users.show', { id: userId }, true)
```

## Redirecting to Intended Location (`redirectIntended`)

To redirect users back to the URL they originally attempted to visit before being intercepted by authentication middleware, use `this.redirectIntended()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class LoginForm extends Component {
  email = ''
  password = ''

  async login() {
    // Authenticate user credentials...

    // Redirects to intended URL stored in session, or fallback URL '/dashboard'
    return this.redirectIntended('/dashboard')
  }
}
```

You can also pass `true` to enable SPA navigation for intended redirects:

```ts
return this.redirectIntended('/dashboard', true)
```

## Redirecting to Full-Page Components

Because `this.redirect()` accepts any relative or absolute URL, redirecting to a route that renders a full-page Livewire component works exactly the same as redirecting anywhere else — there's no separate API for it:

```ts
async save() {
  // ...

  return this.redirect('/posts')
}
```

## Redirecting to Controller Actions (`redirectAction`)

To redirect directly to a controller action without having to remember its named route identifier, use `this.redirectAction()`:

```ts
import { Component } from 'adonisjs-livewire'
import UsersController from '#controllers/users_controller'

export default class UserEditor extends Component {
  async save() {
    const userId = 42

    // Resolves URL for UsersController.show with params: /users/42
    return this.redirectAction([UsersController, 'show'], { id: userId })
  }
}
```

You can also pass a string identifier or magic controller handler:

```ts
// Using magic string handler
return this.redirectAction('#controllers/users_controller.show', { id: userId })
```

To enable SPA transition with `redirectAction`, pass `true` as the `navigate` parameter:

```ts
// With parameters and SPA navigation
return this.redirectAction([UsersController, 'show'], { id: userId }, true)

// Without parameters and SPA navigation
return this.redirectAction([UsersController, 'index'], true)
```

## Flash Messages with AdonisJS Session

To pass flash messages alongside a redirect, use the AdonisJS `HttpContext` session directly:

```ts
import { Component } from 'adonisjs-livewire'

export default class CreatePost extends Component {
  title = ''

  async save() {
    // Flash notification message via AdonisJS Session
    this.ctx.session.flash('success', 'Post published successfully!')

    return this.redirect('/posts', true)
  }
}
```

In your Edge template layout, read flash messages using Edge session helpers:

```edge
@if(flashMessages.has('success'))
  <div class="alert alert-success">
    {{ flashMessages.get('success') }}
  </div>
@endif
```

## Redirect Execution Rules

1. **Last Redirect Wins**: If multiple redirect methods are called during the execution of a single component action, only the **last** redirect call takes effect.
2. **Render Optimization**: By default, triggering a redirect skips component HTML rendering to optimize network response times (controlled via `config.renderOnRedirect` in `config/livewire.ts`).

## See Also

- [Navigate](navigate): Use SPA navigation for redirects
- [Actions](actions): Redirect after action completion
- [Forms](forms): Redirect after successful form submission
- [Pages](pages): Navigate between page components
