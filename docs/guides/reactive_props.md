# @reactive

The `@reactive()` decorator makes a child component's property automatically update when the parent changes the value being passed in.

## Basic usage

Apply `@reactive()` to any property that should react to parent changes:

```ts
// todo_count.ts
import { Component } from 'adonisjs-livewire'
import { reactive, computed } from 'adonisjs-livewire/decorators'

export default class TodoCount extends Component {
  @reactive()
  declare todos: { text: string; completed: boolean }[]

  @computed()
  get count() {
    return this.todos.length
  }

  async render() {
    return this.view.renderRaw(`<div>Count: {{ count }}</div>`)
  }
}
```

Now when the parent component adds or removes todos, the child component will automatically update to reflect the new count.

## Why props aren't reactive by default

By default, properties passed into a component are **not reactive**. When a parent component updates, only the parent's state is sent back to the server — not the child's. This minimizes data transfer and improves performance.

Here's what happens without `@reactive()`:

```ts
// todos.ts
import { Component } from 'adonisjs-livewire'

export default class Todos extends Component {
  todos: { text: string }[] = []

  addTodo(text: string) {
    this.todos.push({ text })
    // Child components with a `todos` prop won't automatically update
  }

  async render() {
    return this.view.render('todos')
  }
}
```

```edge
<livewire:todo-count :todos="todos" />

<button wire:click="addTodo('New task')">Add Todo</button>
```

Without `@reactive()` on the child's `todos` property, adding a todo in the parent won't update the child's count.

## How it works

When you add `@reactive()`:

1. The parent updates its `todos` property.
2. On the next request, the parent's new `todos` value is bundled and dispatched to the child alongside the parent's own commit.
3. The child component picks it up during `hydrate()`, updates the property, and re-renders with the new value.

This creates a "reactive" relationship similar to frontend frameworks like Vue or React — one-way, from parent down to child.

## Performance considerations

Reactive properties require additional data to be sent between server and client on every parent update. Only use `@reactive()` when necessary for your use case.

**When to use:**

- The child component displays data that changes in the parent.
- The child needs to stay in sync with parent state.
- You're building a tightly coupled parent-child relationship.

**When NOT to use:**

- Initial data is passed once and never changes.
- The child manages its own independent state.
- Performance is critical and updates aren't needed.

## Example: Live search results

Here's a practical example of a search component with reactive results:

```ts
// search.ts
import { Component } from 'adonisjs-livewire'
import Post from '#models/post'

export default class Search extends Component {
  query = ''

  async posts() {
    return Post.query().whereLike('title', `%${this.query}%`)
  }

  async render() {
    return this.view.render('search', { posts: await this.posts() })
  }
}
```

```edge
<input type="text" wire:model.live="query" placeholder="Search posts..." />

<livewire:search-results :posts="posts" />
```

```ts
// search_results.ts
import { Component } from 'adonisjs-livewire'
import { reactive } from 'adonisjs-livewire/decorators'

export default class SearchResults extends Component {
  @reactive()
  declare posts: { id: number; title: string }[]

  async render() {
    return this.view.renderRaw(`
      @each(post in posts)
        <div wire:key="{{ post.id }}">{{ post.title }}</div>
      @end
    `)
  }
}
```

As the user types, the parent's `posts` changes and the child's results automatically update.

## Mutating a reactive prop

A reactive prop is one-way: parent to child. If the child tries to mutate it directly, the next dehydrate throws a `CannotMutateReactivePropException`:

```ts
export default class TodoItem extends Component {
  @reactive()
  declare title: string

  tryMutate() {
    this.title = 'oops' // throws CannotMutateReactivePropException on commit
  }
}
```

If the child needs to change the value, dispatch an event to the parent instead of writing to the prop.

## Alternative: Events

For loosely coupled components, consider using events instead of reactive props:

```ts
// Parent dispatches event
this.dispatch('todos-updated', { todos: this.todos })
```

```ts
// Child listens for event
import { on } from 'adonisjs-livewire/decorators'

@on('todos-updated')
handleTodosUpdate(todos: { text: string }[]) {
  this.todos = todos
}
```

Events provide more flexibility but require explicit communication between components. See [Events](events) and [@on](attribute-on).

## Learn more

For more information about parent-child communication and component architecture, see [Nesting](understanding-nesting).
