<div align="center">

# AdonisJS Livewire

**Full-stack reactive components for AdonisJS v7**

[![npm version](https://img.shields.io/npm/v/adonisjs-livewire.svg?style=flat-square&color=5A67D8)](https://www.npmjs.com/package/adonisjs-livewire)
[![AdonisJS v7](https://img.shields.io/badge/AdonisJS-v7-purple.svg?style=flat-square)](https://adonisjs.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue.svg?style=flat-square)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=flat-square)](LICENSE.md)

</div>

---

## ⚡ Overview

**adonisjs-livewire** is a full-stack reactive component framework for **AdonisJS v7**.

Write dynamic, stateful UI components in TypeScript directly on the server — no custom API routes, no client-side state handlers, no manual AJAX wiring. The server owns component state; the client just morphs the DOM to match.

📖 **Documentation: [adonisjs-livewire.izzyjs.com](https://adonisjs-livewire.izzyjs.com)** — properties, actions, lifecycle hooks, `wire:*` directives, forms, validation, uploads, pagination, testing and more.

🎨 **UI components:** pair it with [Izzy UI](https://ui.izzyjs.com) (`node ace configure @izzyjs/ui --stack=livewire`).

---

## 🚀 Quick Start

### 1. Install & Configure

```bash
npm install adonisjs-livewire
node ace configure adonisjs-livewire
```

### 2. Create a Component

```ts
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 0

  increment() {
    this.count++
  }

  async render() {
    return this.view.renderRaw(`
      <div class="counter-card">
        <h2>Count: {{ count }}</h2>
        <button wire:click="increment">+1</button>
      </div>
    `)
  }
}
```

### 3. Use in Edge Template

```edge
<livewire:counter class="my-6" />
```

---

## 📂 Repository

This repository is a `pnpm` monorepo:

```
packages/
├── livewire/      # adonisjs-livewire (npm)
└── edge-tags/     # @izzyjs/edge-tags, HTML-like component tags for Edge
docs/              # documentation content (Markdown), published at adonisjs-livewire.izzyjs.com
```

```bash
pnpm install
pnpm build         # build the packages
pnpm quick:test    # run the test suite
```

Read the [contribution guide](https://adonisjs-livewire.izzyjs.com/contribution-guide) before opening a pull request.

---

## 🙏 Credits

adonisjs-livewire started as [KABBOUCHI/adonisjs-livewire](https://github.com/KABBOUCHI/adonisjs-livewire) by Georges KABBOUCHI. Its client runtime is [Livewire](https://livewire.laravel.com) by Caleb Porzio, MIT licensed.

---

## 📄 License

[MIT License](LICENSE.md) © [Walaff Fernandes](https://github.com/lncitador) & Contributors.
