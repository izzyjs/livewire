# Properties

Properties store and manage state within your **adonisjs-livewire** components. Public fields declared on component classes are automatically made available to your Edge templates, sent to the browser, and re-hydrated back into the component instance on every subsequent update request.

## Initializing Properties

Set initial values for properties using default class field values, or inside the `mount()` lifecycle hook:

```ts
import { Component } from 'adonisjs-livewire'

export default class TodoList extends Component {
  todos: string[] = []
  todo = ''

  mount() {
    this.todos = ['Buy groceries', 'Walk the dog', 'Write code']
  }
}
```

In this example, an empty `todos` array is declared as a class field and then populated with a default list inside `mount()`. When the component renders for the first time, these initial todos are shown to the user.

## Data Binding (`wire:model`)

Use the `wire:model` directive in your Edge templates to bind HTML input elements directly to component properties:

```ts
import { Component } from 'adonisjs-livewire'

export default class TodoList extends Component {
  todos: string[] = []
  todo = ''

  add() {
    this.todos.push(this.todo)
    this.todo = ''
  }
}
```

```edge
<div>
  <input type="text" wire:model="todo" placeholder="Todo..." />

  <button wire:click="add">Add Todo</button>

  <ul>
    @each((todo, index) in todos)
      <li wire:key="{{ index }}">{{ todo }}</li>
    @end
  </ul>
</div>
```

In the example above, the text input's value synchronizes with the `todo` property on the server when the "Add Todo" button is clicked.

### Binding Modifiers

You can append modifiers to `wire:model` to customize binding behavior:

#### `wire:model` (no modifier)
Without a modifier, the property is updated locally in the browser but is only sent to the server the next time *any* network request fires (e.g. clicking a `wire:click` button elsewhere on the page). This is the "deferred" default — it does not trigger a request by itself.

```edge
<input type="text" wire:model="username" />
```

#### `wire:model.live`
Sends real-time network updates to the server as the user types or interacts with the input:

```edge
<input type="text" wire:model.live="search" />
```

#### `wire:model.blur`
Triggers a server update only when the input element loses focus:

```edge
<input type="email" wire:model.blur="email" />
```

#### `wire:model.debounce`
Debounces input updates by a specified time interval (defaulting to 150ms):

```edge
<input type="text" wire:model.live.debounce.500ms="search" />
```

#### `wire:model.throttle`
Throttles input updates so requests fire at most once per specified duration:

```edge
<input type="text" wire:model.live.throttle.1000ms="query" />
```

## Resetting and Pulling Properties

Livewire provides built-in helpers on `Component` to reset, pull, fill, and filter component state:

### Resetting Properties

Reset component properties back to their initial default values using `this.reset()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class Search extends Component {
  query = ''
  category = 'all'
  page = 1

  clear() {
    // Reset all public properties
    this.reset()

    // Or reset specific properties:
    // this.reset('query', 'page')
    // this.reset(['query', 'page'])

    // Or reset all except specific ones:
    // this.resetExcept('category')
  }
}
```

### Pulling Properties

Use `this.pull('property')` to retrieve a property's current value and immediately reset it back to its default value:

```ts
export default class Search extends Component {
  query = ''

  performSearch() {
    const searchQuery = this.pull('query')
    // searchQuery contains the user input; this.query is now reset to ''
  }
}
```

### Filling and Filtering Properties

- `this.fill({ query: 'new', category: 'books' })` assigns values to matching component properties.
- `this.only('query', 'category')` returns an object containing only the specified properties.
- `this.except('page')` returns an object containing all properties except the specified ones.

## Supported Property Types

**adonisjs-livewire** uses type **synthesizers** to serialize properties into JSON-safe snapshots for the browser, and restore them back into live TypeScript values on the next request. See [Synthesizers](synthesizers) for how this dehydrate/hydrate cycle works and how to add your own.

### Primitive Types

Primitive values are serialized as-is: `string`, `number`, `boolean`, `null`, and `undefined`.

```ts
export default class TodoList extends Component {
  todos: string[] = []
  todo = ''
  maxTodos = 10
  showTodos = false
  todoFilter: string | null = null
}
```

### Common Types

In addition to primitives, **adonisjs-livewire** supports these object types out of the box, each handled by a dedicated synthesizer under `packages/livewire/src/synthesizers/`:

| Type | Synthesizer |
| --- | --- |
| Array / plain Object | `ArraySynth` |
| `Date` | `DateSynth` |
| Lucid `BaseModel` | `ModelSynth` |
| Form objects (`@form()`) | `FormObjectSynth` |
| `TemporaryUploadedFile` | `FileUploadSynth` |

```ts
export default class Example extends Component {
  async mount() {
    this.tags = ['news', 'sports'] // Array
    this.publishedAt = new Date() // Date
    this.user = await User.findOrFail(1) // Lucid model
  }
}
```

### Lucid Models

You can assign a whole Lucid ORM model instance to a component property:

```ts
import { Component } from 'adonisjs-livewire'
import User from '#models/user'

export default class EditUser extends Component {
  user!: User

  async mount({ userId }: { userId: number }) {
    this.user = await User.findOrFail(userId)
  }

  async save() {
    await this.user.save()
  }

  async render() {
    return this.view.render('livewire/edit_user')
  }
}
```

Because assigning a model to a property is common, `ModelSynth` only dehydrates the model's class name and primary key into the snapshot — never its attributes — and re-fetches the row with `Model.find(key)` on every subsequent request. That has two consequences worth knowing:

- **No nested `wire:model` binding.** `ModelSynth.get()` and `.set()` intentionally throw (`"Can't access/set model properties directly"`) instead of reading or writing attributes, so `wire:model="user.username"` is **not supported** — the model itself is the boundary. Read and write model attributes from server-side actions (`this.user.username = ...`), and bind individual scalar properties with `wire:model` instead:

  ```edge
  <input type="text" wire:model="username" />
  <button wire:click="save">Save Changes</button>
  ```

- **Query constraints aren't preserved.** Because the model is fully re-queried by primary key on each request, any `.select(...)`, `.preload(...)`, or other constraints applied when you first loaded it are lost on the next request. If you need to keep those constraints intact, use a [computed property](computed-properties) instead of a plain property — it re-runs your query (with its constraints) on every access rather than persisting a serialized model between requests:

  ```ts
  import { computed } from 'adonisjs-livewire/decorators'

  export default class ShowTodos extends Component {
    @computed()
    async todos() {
      return Todo.query().select(['title', 'content']).where('userId', this.userId)
    }
  }
  ```

### Records from Kysely, Drizzle or any data layer

Lucid is optional. Query builders like Kysely and Drizzle return plain objects, with no model class for a synthesizer to recognise. Put one in a public property as it is and **every selected column is written into the page**, where anyone can read it in the `wire:snapshot` attribute. In development, Livewire warns when a public property holds a row with columns such as `password_hash` or `api_token`.

> [!WARNING]
> `@entity()`, `kyselyEntity()` and `drizzleEntity()` are experimental: their API may change in a minor release.

Declare the property with `@entity()` instead. It works like a Lucid model: only the key goes into the snapshot, and the record is loaded again on the next request.

```ts
import { Component, kyselyEntity } from 'adonisjs-livewire'
import { entity } from 'adonisjs-livewire/decorators'
import { db } from '#services/db'

export default class EditCompany extends Component {
  @entity(kyselyEntity(db, 'companies'))
  declare company: Company

  @entity(kyselyEntity(db, 'contacts'))
  declare contacts: Contact[]

  async mount({ companyId }: { companyId: number }) {
    this.company = await db
      .selectFrom('companies')
      .selectAll()
      .where('id', '=', companyId)
      .executeTakeFirstOrThrow()
    this.contacts = await db
      .selectFrom('contacts')
      .selectAll()
      .where('company_id', '=', companyId)
      .execute()
  }
}
```

```edge
<livewire:edit-company :companyId="company.id" />
```

With Drizzle, pass the table, its key column and the operators from your own `drizzle-orm`:

```ts
import { eq, inArray } from 'drizzle-orm'
import { Component, drizzleEntity } from 'adonisjs-livewire'
import { companies } from '#database/schema'

export default class EditCompany extends Component {
  @entity(drizzleEntity(db, companies, 'id', { eq, inArray }))
  declare company: typeof companies.$inferSelect
}
```

For anything else (raw SQL, an HTTP API, a cache) write the definition yourself:

```ts
@entity({
  key: (row: Company) => row.id,
  load: (id: number) => companiesApi.find(id),
  loadMany: (ids: number[]) => companiesApi.findMany(ids), // optional
})
declare company: Company
```

How it behaves:

- **The snapshot holds only the key** (`[null, { s: 'ent', key: 42 }]`); `bigint` keys are kept as they are.
- **Arrays** keep their order. They load in one query with `loadMany` (both adapters provide it), or one record at a time without it.
- **A record that no longer exists** raises `EntityNotFoundException`, a 404, like Lucid's `E_ROW_NOT_FOUND`.
- **The browser can't write the property.** `wire:model="company.name"` and `$set('company', ...)` are refused, as with Lucid models. Bind scalar properties and write the record from an action.
- **The table and the loader come from the class,** never from the request: a tampered snapshot can't point the property at another table.
- **`null` stays `null`** and loads nothing.
- **Nothing to register.** `@entity()` works without adding a synthesizer, and neither Kysely nor Drizzle is a dependency of this package.

### Custom Types

If a property's type isn't one of the ones above, dehydration throws `Property type not supported in Livewire for property: [...]`. To support your own classes, write and register a custom synthesizer — see [Synthesizers](synthesizers) for the full walkthrough, including how to implement `get()`/`set()` so `wire:model` can bind to nested keys of your type.

## Accessing Properties from JavaScript (`$wire`)

In client-side scripts or Alpine.js components, access and manipulate Livewire component properties using the `$wire` magic object:

```html
<div x-data>
  <span x-text="$wire.username"></span>
  <button @click="$wire.username = 'Bob'">Change Name</button>
</div>
```

Changing `$wire.username` directly updates it in the browser without a network request. On the next request (triggered by any other action), the new value is synchronized to the server.

If you'd rather trigger the server update explicitly, use `$wire.$set()`:

```html
<button @click="$wire.$set('username', 'Bob')">Change Name</button>
```

By default, `$set()` immediately queues and fires a network request. Pass `false` as the third argument to defer synchronization to the next request instead:

```html
<button @click="$wire.$set('username', 'Bob', false)">Change Name</button>
```

## Property Security (`@locked`)

Because public property values travel to the browser in component snapshots, clients could theoretically tamper with public state before sending an update request. Always treat public properties as user input, the same way you'd treat request input in a controller — validate and authorize before persisting anything derived from them.

### The `@locked` Decorator

To prevent client-side mutation of a sensitive property (via `wire:model` or `$wire.$set`), decorate it with `@locked`:

```ts
import { Component } from 'adonisjs-livewire'
import { locked } from 'adonisjs-livewire/decorators'

export default class Checkout extends Component {
  @locked()
  orderId!: number

  @locked()
  totalAmount = 150

  quantity = 1
}
```

> `locked()` is a decorator factory — it must be called with parentheses (`@locked()`), not applied bare (`@locked`). Used bare, it silently does nothing and the property remains unprotected.

If an incoming request attempts to modify a locked property, **adonisjs-livewire** throws a `CannotUpdateLockedPropertyException` and rejects the update.

### Data Security Best Practices

1. **Checksum Protection**: Component snapshots are cryptographically signed using your app's `APP_KEY`. Tampering with snapshot JSON invalidates the checksum and halts execution.
2. **Never Trust Client Data**: Always [validate](validation) property values on the server before persisting changes to a database or executing critical actions — a public property is exactly as trustworthy as a query-string parameter.
3. **Lock identifiers, not just secrets**: An ID used to look up a record in an action (`Post.findOrFail(this.postId)`) is just as sensitive as a password — decorate it with `@locked()` if it shouldn't be swapped out by the client.

## See Also

- [Forms](forms): bind properties to form inputs with `wire:model`, and use `Form` objects for built-in `reset()`/`pull()`/`fill()`
- [Computed Properties](computed-properties): derive values on the fly instead of storing them as dehydrated state
- [Validation](validation): validate property values before persisting
- [Synthesizers](synthesizers): how property serialization works, and how to support custom types
- [Locked Attribute](attribute-locked): full reference for `@locked()`
- [Alpine](alpine): access and manipulate properties from JavaScript
