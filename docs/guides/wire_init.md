# wire:init

The `wire:init` directive invokes a server-side component action automatically as soon as Livewire finishes initializing on the page.

## Basic Usage

Add `wire:init` to a top-level container element in your component template:

```edge
<div wire:init="loadData">
  @if(readyToLoad)
    <ul>
      @each(item in items)
        <li>{{ item.name }}</li>
      @end
    </ul>
  @else
    <p>Loading data...</p>
  @endif
</div>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class DashboardData extends Component {
  readyToLoad = false
  items: any[] = []

  async loadData() {
    this.readyToLoad = true
    this.items = [
      { name: 'Item 1' },
      { name: 'Item 2' },
    ]
  }

  async render() {
    return this.view.render('livewire/dashboard_data')
  }
}
```

Leaving the value empty (`wire:init` with no `="method"`) calls `$refresh` — just re-renders the component once it's booted, without running any specific method.

> **Tip:** In most cases, [lazy loading](lazy) is preferable to `wire:init`. Lazy loading defers rendering the entire component until it is visible in the viewport, whereas `wire:init` renders the component immediately and then fires an action after boot.

## How It Works

1. When the initial page renders, the server returns the lightweight HTML containing the `wire:init` directive.
2. The client receives the page and renders the initial markup instantly without waiting for heavy data queries.
3. Immediately after Alpine and Livewire boot on the client, `wire:init` fires an asynchronous request to execute the specified method (`loadData()`), populating the data dynamically.

## Reference

```
wire:init="action"
```

This directive has no modifiers.
