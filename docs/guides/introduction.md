# Introduction

**adonisjs-livewire** is a full-stack reactive component framework for **AdonisJS v7**.

It brings the simplicity of building reactive UI components in TypeScript directly on the server without writing custom API endpoints, client-side routing, or complex JavaScript state synchronization.

## Features at a Glance

- **Edge Engine Integration**: Native `<livewire:component-name />` and `@livewire('name')` tag support.
- **Reactive Props**: Pass reactive props with `@reactive()` decorator and automatic cross-component sync.
- **HTML Attribute Forwarding**: Full `$attributes` (`attributes.class(...)`) forwarding and class merging.
- **Slots & Block Syntax**: Default and named slots with skip-render optimizations.
- **Component Nesting**: Deep component trees with parent/child lifecycle tracking (`NestingComponents`).
- **Magic Actions**: Direct property binding `$sync`, `$refresh`, `$set`, `$commit`.
- **Lucid Model Synthesizers**: Safe Lucid ORM binding with security guards and class resolution.
- **File Uploads**: Temporary file uploads with preview routes and validation.
- **Japa Testing Integration**: Test components using Japa with `LivewireFactory`.

## Code Example

```ts
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 0

  increment() {
    this.count++
  }

  async render() {
    return this.view.renderRaw(`
      <div class="p-6 bg-slate-900 rounded-xl text-white">
        <h2 class="text-xl font-bold">Count: {{ count }}</h2>
        <button wire:click="increment" class="mt-4 px-4 py-2 bg-indigo-600 rounded-lg">
          Increment
        </button>
      </div>
    `)
  }
}
```

Use in your Edge template:

```edge
<livewire:counter class="shadow-lg" />
```
