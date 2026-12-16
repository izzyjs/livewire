# Lifecycle Hooks

Lifecycle hooks allow you to execute custom code at specific stages of a component's lifecycle, such as when it mounts or when a property is updated.

## Supported Component Hooks

**adonisjs-livewire** invokes the following lifecycle methods directly on user component class instances:

| Lifecycle Hook | Execution Timing |
|---|---|
| `mount(params)` | Runs once when the component is initially created and mounted. Receives one object with the parameters passed from the template or the route. |
| `updating(property, value)` | Runs before any component property is updated from incoming request data. |
| `updating<Property>(value)` | Runs before a specific property is updated (PascalCase method name). |
| `updated(property, value)` | Runs after any component property has been updated. |
| `updated<Property>(value)` | Runs after a specific property has been updated (PascalCase method name). |

## The Mount Hook (`mount`)

The `mount()` method runs once during initial component creation. It is the primary location for initializing properties, querying initial database records, or parsing parameters. It receives a single object holding every parameter, so destructure the ones you need. `<livewire:edit-user :userId="user.id" />` calls `mount({ userId })`:

```ts
import { Component } from 'adonisjs-livewire'
import User from '#models/user'

export default class EditUser extends Component {
  userId!: number
  username = ''
  email = ''

  async mount({ userId }: { userId: number }) {
    this.userId = userId
    const user = await User.findOrFail(userId)
    this.username = user.username
    this.email = user.email
  }

  async render() {
    return this.view.render('livewire/edit_user')
  }
}
```

## Property Update Hooks (`updating` / `updated`)

Property hooks run whenever component state is updated via `wire:model`, `$set`, or `$sync`.

### Generic Property Hooks

- `updating(property: string, value: any)`: Invoked before any property updates.
- `updated(property: string, value: any)`: Invoked after any property updates.

```ts
import { Component } from 'adonisjs-livewire'

export default class SearchUsers extends Component {
  search = ''
  page = 1

  updating(property: string, value: any) {
    if (property === 'search') {
      this.page = 1 // Reset pagination whenever search query changes
    }
  }

  updated(property: string, value: any) {
    this.ctx.logger.info(`Property ${property} changed to ${value}`)
  }
}
```

### Property-Specific Hooks

You can define hooks targeting a specific property by appending the PascalCase property name to `updating` or `updated`:

- `updatingSearch(value: string)`
- `updatedSearch(value: string)`

```ts
import { Component } from 'adonisjs-livewire'

export default class SearchUsers extends Component {
  search = ''
  page = 1

  updatingSearch(value: string) {
    // Runs specifically before 'search' is updated
    this.page = 1
  }

  updatedSearch(value: string) {
    // Runs specifically after 'search' is updated
  }
}
```

#### camelCase Property Naming

The per-property hook name is built by uppercasing just the property's first letter, so camelCase properties work correctly too — `userEmail` → `updatingUserEmail` / `updatedUserEmail`:

```ts
import { Component } from 'adonisjs-livewire'

export default class EditProfile extends Component {
  userEmail = ''

  updatingUserEmail(value: string) {
    // Runs specifically before 'userEmail' is updated
  }

  updatedUserEmail(value: string) {
    // Runs specifically after 'userEmail' is updated
  }
}
```

## Render Execution

The `render()` method is mandatory on component classes and is responsible for rendering the component's HTML view (via `this.view.render()` or `this.view.renderRaw()`). It is invoked on initial mount and after all action calls and property updates complete on subsequent update requests.

```ts
async render() {
  return this.view.render('livewire/my_component')
}
```

## Using Hooks Inside a Form Object

[Form Objects](forms) support their own subset of lifecycle hooks, invoked as the parent component boots, mounts, updates properties, and dehydrates. Unlike component classes, Form Objects also support `boot()` and `dehydrate()`:

```ts
import { Form } from 'adonisjs-livewire'

export class PostForm extends Form {
  title = ''
  content = ''

  boot() {
    // Called once, the first time the form object is initialized
  }

  mount() {
    // Called every time the parent component mounts
  }

  updating(property: string, value: any) {
    // Called before any form property is updated
  }

  updated(property: string, value: any) {
    // Called after any form property is updated
  }

  dehydrate() {
    // Called before the form is serialized into the component snapshot
  }
}
```

See [Forms: Form Lifecycle Hooks](forms#form-lifecycle-hooks) for the full list of supported Form Object hooks and property-specific variants (`updatingTitle`, `updatedTitle`, ...).

## Internal Framework Hooks

> Internal framework hooks (`boot`, `hydrate`, `dehydrate`, `destroy`, `exception`, `rendering`, `rendered`) are still not supported as user **component** lifecycle methods in this version. `boot`, `hydrate` and `dehydrate` *are* supported on Form Objects (see above).

These lifecycle hooks are reserved for internal feature plugins and decorators and are not invoked on user component class instances. If your component needs per-request setup logic today, use a [computed property](computed-properties) or initialize state in `mount()` instead.

## See Also

- [Properties](properties): the reactive component state that `updating`/`updated` hooks observe
- [Components](components): how components are structured and rendered
- [Forms](forms): Form Objects and their own `boot`/`mount`/`updating`/`updated`/`dehydrate` hooks
- [Hydration](hydration): the dehydrate/hydrate cycle these hooks hook into internally
