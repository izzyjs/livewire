# adonisjs-livewire

<br />

[![gh-workflow-image]][gh-workflow-url] [![npm-image]][npm-url] ![][typescript-image] [![license-image]][license-url]

## Introduction

Full-stack reactive component framework for AdonisJS v7. Write dynamic, stateful UI components in TypeScript directly on the server without manual API routes or client-side state handlers.

## Official Documentation

The documentation is available on the [AdonisJS Livewire website](https://adonisjs-livewire.izzyjs.com).

## UI components

Pair it with [Izzy UI](https://ui.izzyjs.com), Edge components and Web Components built for AdonisJS and Livewire:

```bash
npm i @izzyjs/ui
node ace configure @izzyjs/ui --stack=livewire
```

## Editor support

With the [Edge language server](https://github.com/izzyjs/edge-volar) (the `Edge (Volar)` VS Code extension or `edge-volar-lsp`), Livewire templates are typed by their component: `{{ count }}` has the type of `Counter.count`, an unknown name is an error, Ctrl/Cmd+click opens the class, and `wire:click` / `wire:model` must name a method / a property, with completion for directives, members and magic actions.

`@computed()` methods read as their value (`{{ posts.length }}`, go-to opens the method). The template needs nothing else: properties, methods and computed values are its state, so `render()` passes no locals.

Locals passed anyway (`this.view.render(view, { pager })`) are inferred too and only add names: a name the component already has keeps the component's type and go-to. A local with such a name and another type is reported by the codegen and shown as deprecated in the template. Each `render()` call is its own case, so `{ screen: 'missing' }` and `{ screen: 'ok', rows }` narrow under `@if(screen === 'ok')`.

`<livewire:counter :count="5" />` and `@livewire('counter', {...})` are checked too: the component must exist, and an attribute named like one of its public props must have that prop's type.

Nothing to configure: the server finds this package through its `edgeLsp` field and reads the contract the codegen writes to `.adonisjs/livewire/components.json` (`node ace serve`, `build` or `codegen`).

## Contributing

We encourage you to read the [contribution guide](https://adonisjs-livewire.izzyjs.com/contribution-guide) before contributing to the framework.

## License

AdonisJS Livewire is open-sourced software licensed under the [MIT license](https://github.com/izzyjs/livewire/blob/main/LICENSE.md).

[gh-workflow-image]: https://img.shields.io/github/actions/workflow/status/izzyjs/livewire/ci.yml?style=for-the-badge
[gh-workflow-url]: https://github.com/izzyjs/livewire/actions/workflows/ci.yml 'Github action'
[npm-image]: https://img.shields.io/npm/v/adonisjs-livewire/latest.svg?style=for-the-badge&logo=npm
[npm-url]: https://www.npmjs.com/package/adonisjs-livewire/v/latest 'npm'
[typescript-image]: https://img.shields.io/badge/Typescript-294E80.svg?style=for-the-badge&logo=typescript
[license-image]: https://img.shields.io/github/license/izzyjs/livewire?style=for-the-badge
[license-url]: https://github.com/izzyjs/livewire/blob/main/LICENSE.md
