# @js

A method decorated with `@js()` never runs on the server — its body ships to the client as-is and gets registered on `$wire.$js`, so calling it doesn't cost a request round-trip.

```ts
import { Component, js } from 'adonisjs-livewire'

export default class ContactForm extends Component {
  name = ''
  email = ''

  @js()
  resetForm() {
    $wire.name = ''
    $wire.email = ''
  }

  async render() {
    return this.view.render('livewire/contact_form')
  }
}
```

```edge
<button wire:click="$js.resetForm()">Clear form</button>
```

## Setup

`$wire` and `$js` aren't real TypeScript identifiers — they only exist once the method's source has been shipped to and evaluated in the browser. Reference the package's ambient types once (in an `env.d.ts` or similar) so the compiler recognizes them inside `@js()` method bodies:

```ts
/// <reference types="adonisjs-livewire/global" />
```

## What the method body can and can't do

`@js()` only works on methods: on an arrow-function field or a getter it throws when the class is defined.

Since it only ever runs in the browser, a `@js()` method body:

- **can** read and write component state through `$wire` (`$wire.someProp = value`), same as any Alpine expression bound to this component
- **can** call other `@js()`-decorated methods through `$js` (`$js.otherMethod()`)
- **cannot** touch the database, call `this.someServerMethod()`, or reference anything that only exists in the class instance running on the server — the class body around it is never executed for this method, only its own source text is extracted and sent to the client

```ts
export default class Post extends Component {
  @js()
  copyShareLink() {
    navigator.clipboard.writeText(window.location.href)
    $wire.linkCopied = true
  }
}
```

## Calling a server action afterward

`@js()` methods are for client-only work. If an action needs to touch the server at all — even just to run alongside some client-side logic — write it as a normal (server) action instead, and use the `js()` *method* (not the decorator) inside it to queue client-side code that runs once the response comes back:

```ts
async saveAndCelebrate() {
  await this.save()
  this.js(`$wire.$dispatch('confetti')`)
}
```

That's a different tool for a different job: `@js()` skips the server entirely; `this.js(...)` runs after it.

## When to use it

Reach for `@js()` when you need to:

- reset or clear form fields without a server round-trip
- trigger a client-side animation or transition
- update client-side state without triggering a re-render
- share a bit of reusable JavaScript across multiple `wire:click`/Alpine bindings
- integrate with a third-party JavaScript library

## Learn more

- [JavaScript](javascript): how `$wire` works and what else runs client-side
- [Actions](actions): regular server actions, and where `this.js(...)` fits alongside them
