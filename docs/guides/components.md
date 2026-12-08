# Components

Components are the foundational building blocks of **adonisjs-livewire**. They combine server-side TypeScript state and logic with Edge template markup to create interactive, dynamic user interfaces rendered entirely on the server.

## Creating Components

Generate new components using the Ace CLI:

```bash
node ace make:livewire Counter
```

> You can also use the alias `node ace livewire:make Counter`.

### Multi-File Components

By default, the `make:livewire` command creates a **multi-file component**, which splits logic and layout into two separate files:

1. **Component Class**: `app/livewire/counter.ts`
2. **Edge View Template**: `resources/views/livewire/counter.edge`

#### Component Class Anatomy

```ts
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 0

  increment() {
    this.count++
  }

  decrement() {
    this.count--
  }

  async render() {
    return this.view.render('livewire/counter')
  }
}
```

#### Edge View Anatomy

```edge
<div>
  <h1>Count: {{ count }}</h1>

  <button wire:click="increment">+</button>
  <button wire:click="decrement">-</button>
</div>
```

### Subdirectories and Dot Notation

To organize components into subdirectories, pass a dot-notated path to the creation command:

```bash
node ace make:livewire admin.users.index
```

This command generates:
- **Class**: `app/livewire/admin/users/index.ts`
- **View**: `resources/views/livewire/admin/users/index.edge`

You can render this component in Edge templates using dot notation or kebab-case tags:

```edge
<livewire:admin.users.index />
{{-- or --}}
<livewire:admin.users.index />
```

### Inline Components

For smaller components where keeping template markup and TypeScript logic in a single file is cleaner, generate an **inline component** using the `--inline` flag:

```bash
node ace make:livewire Counter --inline
```

This creates only a TypeScript class file (`app/livewire/counter.ts`). The `render()` method returns HTML directly via `this.view.renderRaw()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 0

  increment() {
    this.count++
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        <h1>Count: {{ count }}</h1>
        <button wire:click="increment">+</button>
      </div>
    `)
  }
}
```

### Single-File Components (SFC)

> ⚠️ **Experimental**: **adonisjs-livewire** supports Single File Components (SFC) in `.edge` files using the `<script server>` block — an experimental feature that allows you to write server-side TypeScript class logic and Edge template markup in a single `.edge` file inside `resources/views/livewire/`:

```edge
{{-- resources/views/livewire/counter.edge --}}
<script server>
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 0

  increment() {
    this.count++
  }

  decrement() {
    this.count--
  }
}
</script>

<div>
  <h1>Count: {{ count }}</h1>
  <button wire:click="increment">+</button>
  <button wire:click="decrement">-</button>
</div>
```

Inside `<script server>`, define your component class extending `Component` and export it as `default`. Below the `</script>` tag, write your Edge HTML template. **adonisjs-livewire** automatically parses the `<script server>` block, instantiates the component class, and binds the template.

### When to Use Each Format

- **Multi-File Components**: Best for complex components with significant business logic, form validation, event handlers, and extensive HTML templates.
- **Single-File Components (SFC)**: Ideal for self-contained components where keeping TypeScript server logic (`<script server>`) and Edge markup in a single file improves developer workflow (experimental).
- **Inline Components**: Ideal for pure TypeScript-driven components where templates are simple or dynamically generated as strings.

## Rendering Components

Render Livewire components inside any Edge template using custom tag syntax or `@livewire` directive syntax.

### Tag Syntax

```edge
<livewire:counter />
```

### Directive Syntax

Alternatively, use the `@!livewire` directive:

```edge
@!livewire('counter')
```

### Passing Props

Pass initial props to components as HTML attributes or object parameters:

#### Using Tag Syntax

```edge
<livewire:user-profile userId="42" type="admin" />
```

For dynamic expressions in Edge templates, prefix attribute names with `:`:

```edge
<livewire:user-profile :userId="user.id" :type="user.role" />
```

#### Using Directive Syntax

```edge
@!livewire('user-profile', { userId: user.id, type: user.role })
```

### Rendering With Slots

The `@livewire` tag also has a block form, which lets you pass markup into the component as a default (or named) slot:

```edge
@livewire('modal', { title: 'Confirm' })
  <p>Are you sure you want to proceed?</p>
@endlivewire
```

`@!livewire(...)` and `<livewire:... />` are shorthand for the self-closing form (no body); reach for the block form only when the component needs slot content. See [Nesting Components](nesting#slots) for named slots and checking whether a slot was provided.

### Components As Pages

Rather than embedding a component inside a template, you can assign it directly to a route so it renders as a full page. See [Pages](pages) for `router.livewire()`, layouts, and route parameters.

## Accessing Data in Views

### Public Component Properties

All public fields declared on your component class are automatically made available as local variables within the rendered Edge template:

```ts
import { Component } from 'adonisjs-livewire'

export default class UserCard extends Component {
  name = 'Alice'
  email = 'alice@example.com'

  async render() {
    return this.view.render('livewire/user_card')
  }
}
```

In `resources/views/livewire/user_card.edge`:

```edge
<div>
  <h2>{{ name }}</h2>
  <p>{{ email }}</p>
</div>
```

### Computed Properties

Use the `@computed()` decorator for getters that calculate values based on other component properties. Computed properties are cached per request cycle:

```ts
import { Component } from 'adonisjs-livewire'
import { computed } from 'adonisjs-livewire/decorators'

export default class Cart extends Component {
  items = [
    { name: 'Shirt', price: 29 },
    { name: 'Pants', price: 49 },
  ]

  @computed()
  get total() {
    return this.items.reduce((sum, item) => sum + item.price, 0)
  }

  async render() {
    return this.view.render('livewire/cart')
  }
}
```

In template:

```edge
<p>Total: ${{ total }}</p>
```

> See [Computed Properties](computed-properties) for caching behavior across multiple accesses and clearing the cache manually.

### Passing Explicit Data from `render()`

You can pass additional data explicitly into the template via `this.view.render()`:

```ts
import { Component } from 'adonisjs-livewire'
import User from '#models/user'

export default class UserList extends Component {
  async render() {
    const users = await User.all()

    return this.view.render('livewire/user_list', {
      users,
    })
  }
}
```

### Accessing HttpContext and ApplicationService

Inside any component method, the AdonisJS `HttpContext` (`ctx`) and `ApplicationService` (`app`) are available on `this`:

```ts
import { Component } from 'adonisjs-livewire'

export default class Dashboard extends Component {
  async mount() {
    const user = this.ctx.auth?.user
    this.ctx.logger.info(`Dashboard mounted for user ${user?.id}`)
  }

  async render() {
    return this.view.render('livewire/dashboard')
  }
}
```

## Organizing Components

### Component Namespaces

By default, component classes are loaded from `app/livewire/`, and single-file `.edge` components (see [Single-File Components](#single-file-components-sfc) above) are looked up under `resources/views/livewire/`. Both are customizable in `config/livewire.ts`:

```ts
export default defineConfig({
  class_namespace: 'app/livewire',
  view_namespace: 'resources/views/livewire',
})
```

> `view_namespace` only affects where single-file `.edge` components are looked up. Multi-file components still resolve their template through `this.view.render('livewire/...')`, which uses Edge's own view resolution (`resources/views/`), not this setting.

### Programmatic Component Registration

To register component classes dynamically at runtime (for example, in a package or service provider), use `Livewire.component()`:

```ts
import Livewire from 'adonisjs-livewire/services/main'
import CustomComponent from '#app/livewire/custom_component'

Livewire.component('custom-component', CustomComponent)
```

## Troubleshooting

### Component Not Found

If rendering `<livewire:foo-bar />` fails with a component not found error:
1. Ensure `app/livewire/foo_bar.ts` exports the component class as `default`.
2. Verify that the file name matches kebab-case or snake_case conventions (`foo_bar.ts`).
3. Check `config/livewire.ts` to ensure `class_namespace` matches your project structure.

### Component Renders Blank

1. Check that `async render()` returns `this.view.render('...')` or `this.view.renderRaw('...')`.
2. Ensure the component template is wrapped in a **single root HTML element** (e.g. `<div>...</div>`).

## See Also

- [Pages](pages): routing a component directly to a URL with `router.livewire()`, layouts, and route parameters
- [Nesting Components](nesting): passing props to children, slots, and `wire:model` binding across components
- [Nesting](understanding-nesting): how independent components update without affecting their parent or siblings
- [Properties](properties): the full rules for public component properties and data binding
- [Computed Properties](computed-properties): caching and invalidation details for `@computed()`
