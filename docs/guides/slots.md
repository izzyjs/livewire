# Nesting Components

**adonisjs-livewire** lets you nest additional Livewire components inside a parent component. This is immensely powerful — it lets you re-use and encapsulate behavior in components shared across your application.

## Nesting A Component

Include a component in a parent's template with the `<livewire:x />` tag:

```ts
// app/livewire/dashboard.ts
import { Component } from 'adonisjs-livewire'

export default class Dashboard extends Component {
  async render() {
    return this.view.renderRaw(`
      <div>
        <h1>Dashboard</h1>
        <livewire:todos />
      </div>
    `)
  }
}
```

## Passing Props To Children

Passing data from a parent to a child works much like passing props to any Edge component:

```ts
// app/livewire/todos.ts
import { Component, computed } from 'adonisjs-livewire'
import Todo from '#models/todo'

export default class Todos extends Component {
  @computed()
  async todos() {
    return Todo.query()
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        <livewire:todo-count :todos="todos" />
      </div>
    `)
  }
}
```

We're passing `todos` into `todo-count` with `:todos="todos"`.

```ts
// app/livewire/todo_count.ts
import { Component, computed } from 'adonisjs-livewire'
import type Todo from '#models/todo'

export default class TodoCount extends Component {
  declare todos: Todo[]

  @computed()
  async count() {
    return this.todos.length
  }

  async render() {
    return this.view.renderRaw(`<div>Count: {{ count }}</div>`)
  }
}
```

`declare todos: Todo[]` is enough — the mount lifecycle assigns matching param names straight onto matching property names automatically. Declare an explicit `mount({ todos }: { todos: Todo[] })` method instead if you need to validate or transform the value first (see [Lifecycle Hooks](lifecycle-hooks)).

### Passing Static Props

To pass a plain static value like a string, drop the leading `:`:

```edge
<livewire:todo-count :todos="todos" label="Todo Count:" />
```

Boolean values need only the key name — placing `inline` on the tag passes `inline: true`:

```edge
<livewire:todo-count :todos="todos" inline />
```

### Shortened Attribute Syntax

PHP Livewire supports a `:$todos` shorthand (prop name and variable name match) via Blade/PHP's `$` variable sigil. Edge attributes don't have an equivalent shorthand — there's no bare-sigil syntax to shorten — so always write it out: `:todos="todos"`.

## Rendering Children In A Loop

When rendering a child component inside a loop, give each iteration a unique `wire:key` (or `:key`) so Livewire can track component identity across DOM morphing updates:

```edge
<div>
  <h1>Todos</h1>
  @each(todo in todos)
    <livewire:todo-item :todo="todo" :key="todo.id" />
  @end
</div>
```

- `wire:key="todo-1"`: evaluated as a literal string key.
- `:key="todo.id"`: evaluated as an Edge JavaScript expression.

Without a key, the server has no way to tell "this is the same child instance as before" across renders, and every parent re-render mounts each child fresh instead of reusing the existing one — see [Nesting](understanding-nesting).

## Reactive Props

By default, props aren't "reactive" — if `Todos` changes the value it passes into `TodoCount`, the child doesn't pick up the change until it re-renders for some other reason of its own. Opt a specific prop in with [`@reactive()`](attribute-reactive):

```ts
// app/livewire/todo_count.ts
import { Component, reactive, computed } from 'adonisjs-livewire'
import type Todo from '#models/todo'

export default class TodoCount extends Component {
  @reactive()
  declare todos: Todo[]

  @computed()
  async count() {
    return this.todos.length
  }
}
```

See [`@reactive()`](attribute-reactive) for the full guide.

## Binding To Child Data Using `wire:model`

Extracting an input into its own component while still needing its value in the parent is common enough to have dedicated support — `@modelable()`:

```ts
// app/livewire/todo_input.ts
import { Component, modelable } from 'adonisjs-livewire'

export default class TodoInput extends Component {
  @modelable()
  declare value: string

  async render() {
    return this.view.renderRaw(`<div><input type="text" wire:model="value"></div>`)
  }
}
```

```ts
// app/livewire/todos.ts
import { Component, computed } from 'adonisjs-livewire'
import Todo from '#models/todo'

export default class Todos extends Component {
  todo = ''

  async add() {
    await Todo.create({ content: this.todo })
    this.todo = ''
  }

  @computed()
  async todos() {
    return Todo.query()
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        <h1>Todos</h1>
        <livewire:todo-input wire:model="todo" />
        <button type="button" wire:click="add">Add Todo</button>

        @each(todo in todos)
          <livewire:todo-item :todo="todo" :key="todo.id" />
        @end
      </div>
    `)
  }
}
```

`wire:model="todo"` on the `<livewire:todo-input>` tag binds the child's `@modelable()` value straight to the parent's `todo` property — typing in the child's input updates `todo` on `Todos` on the server.

## Slots

Slots pass template content from a parent into a child, letting the child render its own markup while the parent injects content at specific points:

```ts
// app/livewire/card.ts
import { Component } from 'adonisjs-livewire'

export default class Card extends Component {
  async render() {
    return this.view.renderRaw(`
      <div class="card">
        @if(slots.has('header'))
          <header>{{{ slots.get('header').toHtml() }}}</header>
        @endif

        <main>{{{ slots.get('default').toHtml() }}}</main>

        @if(slots.has('footer'))
          <footer>{{{ slots.get('footer').toHtml() }}}</footer>
        @endif
      </div>
    `)
  }
}
```

```edge
<livewire:card wire:key="card-1">
  @slot('header')
    <h2>Card Header Title</h2>
  @endslot

  <p>This is default slot content rendered inside the card body.</p>

  @slot('footer')
    <button class="btn btn-primary">Action</button>
  @endslot
</livewire:card>
```

- `slots.get(name)`: Always returns a `Slot` object, **never** `undefined` — an un-passed slot resolves to an empty slot. Use `slots.has(name)` (not `slots.get(name)` truthiness) to check whether a slot was actually passed.
- `slots.get('default')`: Returns the default un-named slot content passed between component tags.
- `.toHtml()`: Converts the slot content to raw HTML. Always output slot content using Edge's unescaped syntax (`{{{ ... }}}`) to avoid escaping HTML tags.

### Named Slots

More than one named slot works the same way — each `@slot('name')` block is available via `slots.get('name')`.

### Checking If A Slot Was Provided

```ts
async render() {
  return this.view.renderRaw(`
    <div>
      @if(slots.has('actions'))
        <div class="actions">{{{ slots.get('actions').toHtml() }}}</div>
      @endif
    </div>
  `)
}
```

## Forwarding HTML Attributes

Plain HTML attributes on a `<livewire:x>` tag that don't match a public property are forwarded to the child automatically:

```edge
<livewire:button class="bg-indigo-600 px-4 py-2" id="submit-btn" />
```

```ts
// app/livewire/button.ts
import { Component } from 'adonisjs-livewire'

export default class Button extends Component {
  async render() {
    return this.view.renderRaw(`
      <button {{{ attributes.class('font-bold text-white rounded-md') }}}>
        Submit
      </button>
    `)
  }
}
```

Produces `class="font-bold text-white rounded-md bg-indigo-600 px-4 py-2" id="submit-btn"` on the rendered `<button>`. Attributes matching a public property name are passed as props instead, and excluded from `attributes`.

## Islands vs Nested Components

You'll often face a choice: a nested child component, or an [island](islands)? Both isolate updates to a specific region, but they serve different purposes.

### When To Use Islands

Islands are the simpler tool when you want performance isolation without architectural complexity.

**You need performance optimization without the overhead**

```edge
@island('revenue')
  <div>
    Revenue: {{ expensiveRevenue }}
    <button type="button" wire:click="$refresh">Refresh</button>
  </div>
@endisland
```

Same performance benefit as a child component, without a separate component file, prop management, or event wiring.

**You want to defer or lazy-load content**

```edge
@island('api-data', { lazy: true })
  @placeholder
    <div>Loading…</div>
  @endplaceholder

  <div>{{ slowApiCall }}</div>
@endisland
```

**You have multiple independent UI regions**

```edge
@island('stats')
  <div>Stats: {{ stats }}</div>
@endisland

@island('chart')
  <div>Chart: {{ chartData }}</div>
@endisland
```

**The isolated region doesn't need its own lifecycle**

Islands share the parent component's lifecycle, state, and methods — ideal when the region is conceptually part of the same component.

### When To Use Nested Components

Nested components are better when you need true encapsulation and reusability.

**You need reusable, self-contained functionality**

```edge
{{-- This can be reused across the application --}}
<livewire:todo-item :todo="todo" :key="todo.id" />
```

**You need separate lifecycle hooks**

```ts
async mount({ todo }: { todo: Todo }) {
  // authorize, transform, etc.
}

updated(property: string, value: any) {
  // Child-specific update logic
}
```

**You need encapsulated state and logic**

```ts
// Child component with its own encapsulated state
editMode = false
draft = ''

startEdit() { /* ... */ }
saveEdit() { /* ... */ }
cancelEdit() { /* ... */ }
```

**You need the component to be truly independent**

Nested components maintain their own state across parent updates — valuable when you don't want parent re-renders to affect the child (see [Nesting](understanding-nesting)).

**You're building a component library**

For reusable components meant for your team or organization, nested components give you the proper encapsulation boundary.

### Quick Decision Guide

Still not sure? Ask yourself:

- **Does this need to be reusable?** → Nested component
- **Does this need its own lifecycle methods?** → Nested component
- **Am I just trying to optimize performance?** → Island
- **Do I want to defer loading expensive content?** → Island (with `lazy` or `defer`)
- **Will this be used in one place only?** → Probably an island
- **Does this need complex, isolated state?** → Nested component

You can always start with an island for simplicity and refactor to a nested component later if you need the extra encapsulation.

## Listening For Events From Children

Components can also communicate via [events](events) — dispatch on one side, listen on the other:

```ts
// app/livewire/todos.ts
import { Component, on, computed } from 'adonisjs-livewire'
import Todo from '#models/todo'

export default class Todos extends Component {
  @on('remove-todo')
  async remove(todoId: number) {
    await Todo.query().where('id', todoId).delete()
  }

  @computed()
  async todos() {
    return Todo.query()
  }
}
```

```ts
// app/livewire/todo_item.ts
import { Component } from 'adonisjs-livewire'
import type Todo from '#models/todo'

export default class TodoItem extends Component {
  declare todo: Todo

  remove() {
    this.dispatch('remove-todo', { todoId: this.todo.id })
  }
}
```

Clicking "Remove" inside a `todo-item` dispatches `remove-todo`, which `Todos` intercepts via `@on()` and handles — then the list re-renders and the child that dispatched the event is gone from the page. See [Events](events) for `@on()`/`getListeners()`/scoped dispatching in full.

### Improving Performance By Dispatching Client-Side

The example above costs two network requests: one from `remove()` on the child, another when `Todos` intercepts the dispatched event. Dispatch client-side instead, and only the second request happens:

```edge
<button type="button" x-on:click="$dispatch('remove-todo', { todoId: {{ todo.id }} })">
  Remove
</button>
```

`$dispatch` here is Alpine's own native magic — no server round-trip for the dispatch itself, just a DOM `CustomEvent` that bubbles up to any listening component. As a rule of thumb, prefer dispatching client-side when you can.

## Directly Accessing The Parent From The Child

Events add a layer of indirection — a parent can listen for an event a child never dispatches, and vice versa. Sometimes it's simpler to access the parent directly. `$parent` is available both inside action expressions and in raw client-side JS:

```edge
<div>
  <span>{{ todo.content }}</span>
  <button type="button" wire:click="$parent.remove(todo.id)">Remove</button>
</div>
```

From Alpine or plain JS, the equivalent is `$wire.$parent`:

```edge
<button type="button" x-on:click="$wire.$parent.remove(todo.id)">Remove</button>
```

> `$parent` is Alpine-only, client-side — there's no server-side `getParent()` on the `Component` class.

A `<livewire:x>` tag also accepts an `@event="method"` shorthand that wires a child's own DOM event straight to a parent method call, no `dispatch()`/`@on()` pair needed — see [Nesting](understanding-nesting).

## Dynamic Child Components

When you don't know which child component to render until runtime, use `<livewire:dynamic-component>` with an `:is` prop:

```edge
<livewire:dynamic-component :is="current" :key="current" />
```

Or the alternative syntax:

```edge
<livewire:is :component="current" :key="current" />
```

For example, rendering steps of a multi-step form:

```ts
// app/livewire/steps.ts
import { Component } from 'adonisjs-livewire'

export default class Steps extends Component {
  current = 'step-one'
  #steps = ['step-one', 'step-two', 'step-three']

  next() {
    const index = this.#steps.indexOf(this.current)
    this.current = this.#steps[index + 1]
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        <livewire:dynamic-component :is="current" :key="current" />
        <button type="button" wire:click="next">Next</button>
      </div>
    `)
  }
}
```

With `current` set to `'step-one'`, this renders a component registered as `step-one`.

> Always give a dynamic child an explicit `:key` (as above). Unlike some other implementations, nothing here auto-generates a key for you — a nested component with no key at all never benefits from the identity-preserving behavior described in [Nesting](understanding-nesting), and simply remounts fresh on every parent render, dynamic or not.

## Recursive Components

Components can nest recursively — a component rendering itself as its own child. Consider a survey question that can have sub-questions:

```ts
// app/livewire/survey_question.ts
import { Component, computed } from 'adonisjs-livewire'
import type Question from '#models/question'

export default class SurveyQuestion extends Component {
  declare question: Question

  @computed()
  async subQuestions() {
    return this.question.related('subQuestions').query()
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        Question: {{ question.content }}

        @each(subQuestion in subQuestions)
          <livewire:survey-question :question="subQuestion" :key="subQuestion.id" />
        @end
      </div>
    `)
  }
}
```

The usual rules of recursion apply — make sure your data can't form a cycle (a sub-question that's also its own ancestor), or you'll get an infinite loop.

## Forcing A Child Component To Re-render

A child's `:key`/`wire:key` is how the parent recognizes "the same child as before" across renders (see [Nesting](understanding-nesting)) — change the key, and the old instance is discarded and a brand-new one mounted in its place:

```edge
<livewire:todo-count :todos="todos" :key="todos.map((t) => t.id).join('-')" />
```

Here the key is derived from the content of `todos` itself — `todo-count` renders and persists as normal until `todos` actually changes, at which point it's destroyed and re-initialized from scratch.

## See Also

- [Nesting](understanding-nesting): how nested components actually behave on parent vs. child updates, and why props aren't reactive by default
- [Events](events): `dispatch()`/`@on()` parent-child communication in full
- [Islands](islands): an alternative to nesting for isolated updates
- [`@reactive()`](attribute-reactive): keep a specific child prop in sync with the parent
- [Components](components): rendering and organizing components
