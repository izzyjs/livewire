# Quickstart

This guide takes you from an empty folder to a working Livewire component in a few minutes. You will:

- Create an AdonisJS application with the official web starter kit
- Add adonisjs-livewire to it
- Write a counter component and put it on a page
- Optionally add [Izzy UI](https://ui.izzyjs.com) for ready-made components

If you already have an AdonisJS application, skip the first step and follow [Installation](/installation) for the details.

## Prerequisites

- **Node.js** `v24.0.0` or higher
- A package manager: `npm`, `pnpm` or `yarn`

## Create the application

The web starter kit ships with Edge, sessions, Shield and Lucid, which is everything adonisjs-livewire builds on:

```bash
npm init adonisjs@latest my-app -- --kit=web
cd my-app
```

## Add adonisjs-livewire

```bash
npm install adonisjs-livewire
node ace configure adonisjs-livewire
```

`configure` registers the providers and the Ace commands, and creates `config/livewire.ts`. The provider serves the client script (with Alpine.js included) and the update endpoint, so there are no routes to add.

## Write a component

Generate a counter:

```bash
node ace make:livewire counter
```

This creates a class in `app/livewire/counter.ts` and a template in `resources/views/livewire/counter.edge`. Give the class some state and an action:

```ts
// app/livewire/counter.ts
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

Then the template. `wire:click` calls the method on the server and the page morphs to the new state:

```edge
{{-- resources/views/livewire/counter.edge --}}
<div>
  <h1>{{ count }}</h1>

  <button wire:click="decrement">-</button>
  <button wire:click="increment">+</button>
</div>
```

## Put it on a page

Render the component from any Edge view, for example `resources/views/pages/home.edge`:

```edge
<livewire:counter />
```

Start the dev server:

```bash
node ace serve --hmr
```

Open `http://localhost:3333` and click the buttons. Each click is a request to the server, and only the counter is updated. You wrote no API route and no client-side state.

## Add UI components (optional)

[Izzy UI](https://ui.izzyjs.com) is a set of Edge components and Web Components built for AdonisJS and Livewire. Its `configure` command has a Livewire mode that relies on the Alpine.js bundled here:

```bash
npm install @izzyjs/ui
node ace configure @izzyjs/ui --stack=livewire
node ace ui:add button input dialog
```

Components take `wire:*` attributes like any HTML element:

```edge
@!ui.input({ label: 'Email', name: 'email', 'wire:model.live': 'email' })

@ui.button({ tone: 'brand', 'wire:click': 'save' })
  Save
@end
```

See [UI Components](/ui-components) for the details.

## Set up your editor (recommended)

Install the **Edge (Volar)** extension in VS Code to get autocomplete for `wire:*`, `<livewire:...>` components and your template variables. See [Set up your editor](/installation#set-up-your-editor).

## Next steps

- [Components](/components): how classes, templates and rendering fit together
- [Properties](/properties) and [Actions](/actions): state and the methods that change it
- [Forms](/forms) and [Validation](/validation): `wire:model` with VineJS
- [Pages](/pages): full-page components bound to routes
