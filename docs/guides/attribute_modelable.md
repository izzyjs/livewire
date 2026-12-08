# @modelable

`@modelable()` designates a property in a child component that can be bound to from a parent component using `wire:model` on the `<livewire:...>` tag itself.

## Basic usage

Apply `@modelable()` to a property in a child component to make it bindable:

```ts
// app/livewire/todo_input.ts
import { Component, modelable } from 'adonisjs-livewire'

export default class TodoInput extends Component {
  @modelable()
  value = ''

  async render() {
    return this.view.renderRaw(`
      <div>
        <input type="text" wire:model="value">
      </div>
    `)
  }
}
```

Now the parent component can bind to this child component just like any other input element:

```ts
// app/livewire/todos.ts
import { Component } from 'adonisjs-livewire'

export default class Todos extends Component {
  todo = ''

  async addTodo() {
    // Use this.todo here...
  }

  async render() {
    return this.view.renderRaw(`
      <div>
        <livewire:todo-input wire:model="todo" />

        <button wire:click="addTodo">Add Todo</button>
      </div>
    `)
  }
}
```

When the user types in the `todo-input` component, the parent's `todo` property automatically updates.

## How it works

`@modelable()` (`packages/livewire/src/decorators/index.ts`) always binds the property to the outer name `wire:model`, and registers a `Modelable` decorator (`packages/livewire/src/features/support_models/modelable.ts`) that, on `mount`, pushes `{ outer: 'wire:model', inner: propertyKey }` onto the component's `bindings` array.

When the child renders, `request_handler.ts` reads `bindings[0]` and injects `x-modelable="$wire.<inner>"` onto the child's root element. Separately, any `wire:*` attribute passed on the `<livewire:...>` tag (like `wire:model="todo"`) is copied verbatim onto that same root element. Alpine's `x-modelable` then wires the two together, so typing into the child's `wire:model="value"` input flows out through `x-modelable` into the parent's `wire:model="todo"` binding.

## Modifiers

The parent can use `wire:model` modifiers for timing and network control, exactly as it would on a plain input:

```edge
{{-- Live updates on every keystroke --}}
<livewire:todo-input wire:model.live="todo" />

{{-- Debounce updates --}}
<livewire:todo-input wire:model.live.debounce.500ms="todo" />

{{-- Throttle updates --}}
<livewire:todo-input wire:model.live.throttle.500ms="todo" />
```

Event-based modifiers like `.blur` and `.change` control DOM events on a specific element, not the reactive component binding. To control sync timing for a modelable component, place those modifiers on the actual input element inside the child instead:

```edge
<livewire:todo-input wire:model="todo" />
```

```ts
// inside todo_input's render()
`<input wire:model.blur="value">`
```

> [!warning]
> A modelable component's root element cannot itself be a form control with its own `wire:model`. `request_handler.ts` injects both `wire:model` (from the parent's tag attribute) and `x-modelable` onto that root element — a second, conflicting `wire:model` there breaks the binding. Wrap the actual input in a `<div>`, as in the examples above.

## Building reusable input components

`@modelable()` is a good fit for wrapping a custom or third-party input as a Livewire component:

```ts
// app/livewire/date_picker.ts
import { Component, modelable } from 'adonisjs-livewire'

export default class DatePicker extends Component {
  @modelable()
  date = ''

  async render() {
    return this.view.renderRaw(`
      <div>
        <input
          type="date"
          wire:model="date"
          class="border rounded px-3 py-2"
        >
      </div>
    `)
  }
}
```

```edge
{{-- Usage in parent --}}
<livewire:date-picker wire:model="startDate" />
<livewire:date-picker wire:model="endDate" />
```

## Limitations

**Only one modelable property per component.** `bindings` can accumulate multiple entries if `@modelable()` decorates more than one property, but `request_handler.ts` only ever reads `bindings[0]` to wire up `x-modelable` — so only the first decorated property is actually bound.

## When to use

Use `@modelable()` when:

- Creating reusable input components (date pickers, color pickers, rich text editors)
- Building form components that need to work with `wire:model`
- Wrapping third-party JavaScript libraries as Livewire components
- Creating custom inputs with special validation or formatting

## See Also

- [Nesting Components](nesting): `<livewire:x>` tag syntax, `wire:key`, `$parent` binding, and slots
- [Understanding Nesting](understanding-nesting): why child components are independent, and what stays reactive across a parent update

---

Official equivalent page (Livewire 4.x): [@modelable](https://livewire.laravel.com/docs/4.x/attribute-modelable)
