# Actions

Actions are public methods on your **adonisjs-livewire** component class that can be triggered directly from interaction events in your Edge templates.

## Triggering Actions

Listen for browser DOM events using the `wire:<event>` directive:

```edge
<button wire:click="increment">+</button>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 0

  increment() {
    this.count++
  }
}
```

When the user clicks the button, **adonisjs-livewire** sends an HTTP POST request to the server, invokes the `increment()` method on the component instance, and re-renders the updated template.

### Event Listeners

You can attach actions to any standard DOM event:

- `wire:click="save"`
- `wire:submit="submitForm"`
- `wire:change="selectCategory"`
- `wire:mouseenter="showTooltip"`
- `wire:keydown="handleKey"`

## Passing Parameters

Pass literal values or template variables directly into action calls:

```edge
<button wire:click="deletePost({{ post.id }})">Delete</button>
<button wire:click="setStatus('archived', true)">Archive</button>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class PostList extends Component {
  async deletePost(id: number) {
    // Delete post logic
  }

  setStatus(status: string, notify: boolean) {
    // Update status logic
  }
}
```

> ⚠️ **Security warning**: Action parameters sent from the browser are just like any other HTTP request input — a malicious user can open DevTools and call `$wire.deletePost(999)` with an ID they don't own. Always re-check authorization/ownership *inside* the action itself; never assume a parameter is safe just because the UI only renders a button for the owner.

## Dependency Injection

As in Livewire, `mount`, actions, event listeners and computed properties may ask for services. Add AdonisJS's `@inject()` to the method and type the parameter with the class:

```ts
import { inject } from '@adonisjs/core'
import { Component, computed } from 'adonisjs-livewire'
import CompanyService from '#services/companies'

export default class Companies extends Component {
  @inject()
  async mount(params: { id?: string }, companies: CompanyService) {}

  @inject()
  async remove(id: string, companies: CompanyService) {
    await companies.delete(id)
  }

  @computed()
  @inject()
  async rows(companies?: CompanyService) {
    return companies!.list()
  }
}
```

```edge
<button wire:click="remove('42')">Remove</button>
```

Services come from the request's container, so they may depend on `HttpContext`.

**What the page sends never takes the place of a service.** Parameters typed with a class are filled by the container; the values of `wire:click` go, in order, to the other ones. In `remove(id, companies)`, a second value sent by the browser is ignored.

- Import the class as a value: with `import type` there is nothing left at runtime to resolve, and the parameter counts as a value of the page.
- `string`, `number`, `boolean`, plain objects and arrays are values of the page. So are Lucid models, which [route model binding](pages#using-route-model-binding) resolves; `@bind()` and `@inject()` may sit on the same `mount`.
- Treat those values as untrusted, as without injection.
- A method without `@inject()` is called with the values of the page only, as before.
- There is no constructor injection: the constructor belongs to Livewire.

## Event Modifiers

Enhance event listeners using modifiers:

### Key Modifiers

Listen for specific keyboard key presses:

```edge
<input type="text" wire:keydown.enter="addTodo" />
<input type="text" wire:keydown.escape="cancel" />
<input type="text" wire:keydown.page-down="nextPage" />
```

Full list of supported key modifiers (matched against `KeyboardEvent.key`, kebab-cased): `enter`, `escape` (`esc`), `space` (`spacebar`), `tab`, `arrow-up`/`up`, `arrow-down`/`down`, `arrow-left`/`left`, `arrow-right`/`right`, `slash`, `period`, `comma`, `equal`, `minus`, `underscore`, plus any literal key name (e.g. `page-down`). System key modifiers (`ctrl`, `shift`, `alt`, `meta`/`cmd`/`super`) can be chained before the key, e.g. `wire:keydown.ctrl.enter="submit"`.

### Event Handler Modifiers

- `.prevent`: Calls `event.preventDefault()`.
- `.stop`: Calls `event.stopPropagation()`.
- `.window`: Listens for the event on the global `window` object instead of the element.
- `.document`: Listens for the event on `document` instead of the element.
- `.outside` (alias `.away`): Triggers when an event occurs outside the element.
- `.self`: Only triggers when the event originates from the element itself, not a child.
- `.once`: Triggers the listener at most once, then removes it.
- `.debounce` / `.debounce.<ms>ms`: Delays invocation until events stop firing for the given window (default `250ms`).
- `.throttle` / `.throttle.<ms>ms`: Limits invocation to at most once per window (default `250ms`).
- `.capture`: Registers the listener in the capture phase.
- `.passive`: Registers the listener as passive (never calls `preventDefault`).
- `.async`: Sends the action outside the normal request queue, so it doesn't wait behind (or block) other in-flight requests. See [Async Actions](#async-actions) below.

```edge
<form wire:submit.prevent="save">
  <button type="submit">Submit</button>
</form>

<div wire:click.outside="closeDropdown">
  Dropdown Menu
</div>

<input type="text" wire:keyup.debounce.500ms="search" />
<button wire:click.throttle.3000ms="checkStatus">Check Status</button>
```

## Confirming Actions

Add client-side confirmation dialogs before invoking server actions using `wire:confirm`:

```edge
<button 
  wire:click="deleteAccount" 
  wire:confirm="Are you sure you want to delete your account?"
>
  Delete Account
</button>
```

When clicked, the browser shows a standard confirmation dialog. If the user cancels, the network request is prevented.

## Magic Actions

Magic actions allow you to execute common operations directly inside templates without defining extra component methods:

### `$refresh()`
Forces the component to re-render without executing logic or mutating state:

```edge
<button wire:click="$refresh">Refresh Component</button>
```

### `$commit()`
Forces snapshot commit and updates component state:

```edge
<button wire:click="$commit">Commit</button>
```

### `$set(property, value)`
Mutates a component property directly **without** executing property lifecycle hooks (`updating`/`updated`):

```edge
<button wire:click="$set('category', 'tech')">Select Tech</button>
```

### `$sync(property, value)`
Mutates a component property directly **and triggers** property update lifecycle hooks (`updating`, `updatingProp`, `updated`, `updatedProp`):

```edge
<button wire:click="$sync('category', 'tech')">Select Tech (with hooks)</button>
```

### `$toggle(property)`
Toggles a boolean component property between `true` and `false`. Unlike `$refresh`/`$commit`/`$set`/`$sync`, this one is resolved entirely on the client — it never appears as a `$toggle` method call in the server logs; it resolves into a regular property set before any request is sent:

```edge
<button wire:click="$toggle('showModal')">Toggle Modal</button>
```

### `$parent`

Calls an action on the closest parent component instead of the current one — useful when a child element needs to trigger behavior owned by its parent:

```edge
<button wire:click="$parent.closeModal">Close</button>
```

### `$dispatch(event, params)`

Dispatches a browser event that other components can listen for with `wire:$dispatch` or Alpine's `$dispatch`. See [Events](events) for the full event system.

```edge
<button wire:click="$dispatch('post-deleted', { id: 42 })">Delete</button>
```

### `$event` Client-Side Note

> Note: `$event` is an Alpine.js client-side reference to the native DOM event. In **adonisjs-livewire**, `$event` is **not** automatically injected as a magic parameter into server-side methods. Pass required primitive values or parameters explicitly.

## Calling Actions from Alpine.js

Invoke component action methods from Alpine.js scripts using `$wire`:

```html
<div x-data>
  <button @click="$wire.increment()">Increment via Alpine</button>
  <button @click="$wire.call('deletePost', 42)">Delete via Call</button>
</div>
```

`$wire.call(method, ...params)` (aliased as `$wire.$call`) is equivalent to calling `$wire.<method>(...params)` directly — useful when the method name is dynamic. Action calls from `$wire` return Promises that resolve with the method's return value:

```html
<button @click="const res = await $wire.save(); alert(res)">
  Save & Alert
</button>
```

## Async Actions

Add the `.async` modifier to send an action outside the normal request queue, so it doesn't wait behind (or block) other in-flight component updates. This is useful for fire-and-forget calls like analytics pings that shouldn't be held up by — or hold up — the rest of the UI:

```edge
<button wire:click.async="logImpression">Log Impression</button>
```

The same behavior can be applied permanently to a method with the `@async()` decorator, so every call to it is async regardless of the modifier on the calling element. See [attribute-async](attribute-async) for the full decorator reference.

```ts
import { Component } from 'adonisjs-livewire'
import { async } from 'adonisjs-livewire/decorators'

export default class Analytics extends Component {
  @async()
  logClick(buttonId: string) {
    // Record analytics metric in DB
  }
}
```

## JavaScript Actions

The `@js()` decorator marks a method as client-only: its source is shipped to the browser and registered on `$wire.$js`, so calling it runs entirely in JavaScript — no server round-trip. This is useful for optimistic, instant UI feedback (like resetting a form) that doesn't need to touch the database. See [attribute-js](attribute-js) for the full decorator reference.

```ts
import { Component } from 'adonisjs-livewire'
import { js } from 'adonisjs-livewire/decorators'

export default class ContactForm extends Component {
  @js()
  resetForm() {
    $wire.name = ''
    $wire.email = ''
  }
}
```

```edge
<button wire:click="resetForm">Reset</button>
```

## Loading States

Actions that trigger a network round-trip can show loading feedback with `wire:loading` and the `data-loading` attribute Livewire sets on the triggering element while a request is in flight. See [loading-states](loading-states) and [wire-loading](wire-loading) for the full reference.

```edge
<button wire:click="save">
  Save
  <span wire:loading wire:target="save">Saving...</span>
</button>
```

## Skipping Re-Renders (`skipRender`)

If an action method updates internal state or triggers side-effects but does not require re-rendering HTML markup, call `this.skipRender()` inside the method:

```ts
import { Component } from 'adonisjs-livewire'

export default class AnalyticsTracker extends Component {
  logClick(buttonId: string) {
    // Record analytics metric in DB
    this.skipRender()
  }
}
```

Calling `this.skipRender()` optimizes performance by returning a lightweight update response without HTML payload.

## Handling Exceptions

An exception thrown by an action fails the request and goes to your AdonisJS exception handler, unless something on the way calls `stopPropagation()`. Then the request goes on: the remaining actions run and the component renders.

Validation errors are the exception to this: they never fail the request, see [Validation Errors From Services](validation#validation-errors-from-services).

It is offered in this order:

1. `exception()` on the component.
2. `handleLivewire()` on the exception itself.
3. `exception()` on the component's decorators and on component hooks.
4. `app/exceptions/handler.ts`, as any other request.

### In the component

Like Livewire's `exception($e, $stopPropagation)`, for what only one screen knows how to treat:

```ts
import { Component } from 'adonisjs-livewire'
import { DuplicatedDocument } from '#exceptions/duplicated_document'

export default class CreateCompany extends Component {
  async exception(error: unknown, stopPropagation: () => void) {
    if (!(error instanceof DuplicatedDocument)) return

    this.addError('document', 'Already registered')
    stopPropagation()
  }
}
```

### In the exception

As AdonisJS lets an exception declare `handle(error, ctx)`, an exception can declare how it shows in a component, once for every screen:

```ts
import { Exception } from '@adonisjs/core/exceptions'
import type { Component } from 'adonisjs-livewire'

export class BusinessError extends Exception {
  static status = 422

  constructor(readonly fields: Record<string, string>) {
    super('Invalid input')
  }

  handleLivewire(component: Component, stopPropagation: () => void) {
    for (const [field, message] of Object.entries(this.fields)) {
      component.addError(field, message)
    }
    stopPropagation()
  }
}
```

The components stay free of `try`/`catch`:

```ts
export default class CreateCompany extends Component {
  document = ''

  async save() {
    await companies.create({ document: this.document }) // may throw BusinessError
    this.redirect('/companies')
  }
}
```

The method is `handleLivewire`, not `handle`: `handle` writes an HTTP response, while here the component has to render again. Leave out `stopPropagation()` for what should still reach the exception handler, such as a 403 or a 404:

```ts
handleLivewire(component: Component, stopPropagation: () => void) {
  if (this.status !== 422) return

  component.addError('document', this.message)
  stopPropagation()
}
```

Actions after the failing one still run. Code that follows the throw inside the failing action does not.

## Security Concerns & Call Limits

1. **Always authorize inside the action**: The client fully controls which action is called and with what parameters — hiding a button in the template does not stop someone from invoking the underlying method directly via `$wire`. Check ownership/permissions with your normal authorization logic (a policy, a `bouncer` check, a manual query) at the top of every action that mutates or reads sensitive data.
2. **Public Methods Only**: Only public instance methods declared on component classes can be called via actions. `render()` and any method whose name starts with an underscore (`_`) are excluded from the callable list (a small set of internal upload-handling methods are explicitly allow-listed back in). Note that TypeScript's `private`/`protected` keywords are compile-time only and do **not** hide a method from this check at runtime — name a method `_helper()`, `$helper()` or `#helper()` when it must never be reachable as an action.
3. **Call Limit per Request**: To protect against request flooding, the maximum number of method calls allowed per single request is enforced via configuration (`config.limits.maxCalls`, default `10`):

```ts
// config/livewire.ts
export default defineConfig({
  limits: {
    maxCalls: 10,
  },
})
```
