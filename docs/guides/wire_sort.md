# wire:sort

`wire:sort` enables drag-and-drop reordering for a list, built on the bundled Alpine `sort` plugin ([`@alpinejs/sort`](https://alpinejs.dev/plugins/sort)). `wire:sort:*` and `x-sort:*` attribute names are interchangeable -- use whichever reads better.

## Basic Usage

The container gets `wire:sort` with a handler, each draggable item gets `wire:sort:item` with a unique key:

```edge
<ul wire:sort="reorder">
  @each(task in tasks)
    <li wire:sort:item="{{ task.id }}">
      {{ task.title }}
    </li>
  @end
</ul>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class TodoList extends Component {
  declare tasks: { id: number; title: string }[]

  reorder(id: number, position: number) {
    // id is whatever `wire:sort:item` evaluated to for the dragged element
    // position is its new zero-based index in the list
    // Persist the new order in your database...
  }
}
```

When a user drags and drops an item to a new position, Livewire calls your handler with two arguments: the item's identifier (from `wire:sort:item`) and the new zero-based position.

You are responsible for persisting the new order in your database.

### Scope Variables

Inside the `wire:sort` expression, three scope variables are available:

- `$item` / `$key` -- the dragged item's `wire:sort:item` value (`$key` is an alias for `$item`)
- `$position` -- its new zero-based index

The handler fires **once per completed drag**, for the single item that moved -- not with the whole reordered array.

### Reaching the Server

`wire:sort="methodName"` dispatches to the server the same way `wire:click="methodName"` does. You can also call `$wire` methods directly in the expression if you need to pass extra arguments:

```edge
<ul wire:sort="$wire.reorder($item, $position, '{{ column.id }}')">
```

## Sorting Across Groups (`wire:sort:group`)

To allow dragging items between multiple lists, use `wire:sort:group` with the same group name on each container:

```edge
<div>
  @each(column in columns)
    <ul wire:sort="handleSort" wire:sort:group="cards">
      @each(card in column.cards)
        <li wire:sort:item="{{ card.id }}">
          {{ card.title }}
        </li>
      @end
    </ul>
  @end
</div>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class KanbanBoard extends Component {
  handleSort(id: number, position: number) {
    // Update the card's position and re-order other cards...
  }
}
```

When an item is dragged to a different group, only the destination group's handler fires.

> ⚠️ Livewire 4.x also provides `wire:sort:group-id` to pass the target group's identifier as a
> third handler argument. This is **not yet implemented** in this port. The handler always receives
> `(id, position)` only.

## Sort Handles (`wire:sort:handle`)

By default, users can drag an item by clicking anywhere on it. To restrict dragging to a specific handle element, use `wire:sort:handle`:

```edge
<ul wire:sort="reorder">
  @each(task in tasks)
    <li wire:sort:item="{{ task.id }}">
      <span wire:sort:handle class="cursor-grab">⠿</span>
      {{ task.title }}
    </li>
  @end
</ul>
```

Now users can only initiate a drag from the handle element. Once any item in the list has a `wire:sort:handle`, dragging by anywhere else on the item stops working -- handles become required for the whole list.

## Ignoring Elements (`wire:sort:ignore`)

To prevent specific areas from triggering drag operations, use `wire:sort:ignore`. This is useful for buttons or other interactive elements inside sortable items:

```edge
<ul wire:sort="reorder">
  @each(task in tasks)
    <li wire:sort:item="{{ task.id }}">
      {{ task.title }}

      <div wire:sort:ignore>
        @!button({ wire:click: `delete(${task.id})` })
          Delete
        @end
      </div>
    </li>
  @end
</ul>
```

## Raw Sortable.js Config (`wire:sort:config`)

Pass an object literal to override the underlying Sortable.js options directly (`animation`, `scroll`, `ghostClass`, etc.):

```edge
<ul wire:sort="reorder" wire:sort:config="{ animation: 300 }">
  ...
</ul>
```

## Modifiers

- `.ghost` -- by default, the drag "ghost" placeholder is hidden (transparent) while dragging. Add `.ghost` to keep it visible:
  ```edge
  <ul wire:sort.ghost="reorder">
  ```

### General Action Modifiers

These modifiers work on `wire:sort` the same way they work on any `wire:` directive:

- `.async` -- fire-and-forget; don't block the UI while the server processes the reorder
- `.renderless` -- suppress DOM diffing after the server responds
- `.prepend` / `.append` -- control where new DOM is inserted when morphing

## Reference

```
wire:sort="methodName"
wire:sort:item="id"
wire:sort:group="name"
wire:sort:handle
wire:sort:ignore
wire:sort:config="{ ... }"
```

**Modifiers:** `.ghost`, `.async`, `.renderless`, `.prepend`, `.append`
