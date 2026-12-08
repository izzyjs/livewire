# wire:click

The `wire:click` directive attaches a click event listener to an element, invoking a public server-side action method on your Livewire component class when clicked.

```edge
<button type="button" wire:click="download">
  Download Invoice
</button>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class ShowInvoice extends Component {
  declare invoice: { filePath: string }

  download() {
    // Return a download response from your controller or
    // trigger a client-side download via an event dispatch
  }
}
```

## Passing parameters

You can pass parameters to actions directly in the `wire:click` directive:

```edge
<button wire:click="delete({{ post.id }})">Delete</button>
```

When the button is clicked, the `delete()` method will be called with the post's ID.

:::note
**Don't trust action parameters** -- Action parameters should be treated like HTTP request input and should not be trusted. Always validate and authorize on the server side before acting on passed values.
:::

```ts
import { Component } from 'adonisjs-livewire'

export default class PostList extends Component {
  async delete(postId: number) {
    // Always authorize + validate postId on the server
  }
}
```

## Using on links

When using `wire:click` on `<a>` tags, you must append `.prevent` to prevent the default link navigation:

```edge
<a href="#" wire:click.prevent="show">
  View Details
</a>
```

Without `.prevent`, the browser will follow the `href` and the Livewire action may never complete.

## Event Modifiers

Append event modifiers to customize click behavior. All standard DOM event modifiers and Livewire-specific modifiers are supported.

### `wire:click.prevent`

Calls `event.preventDefault()` before triggering the action. Also useful on `<a>` tags and form-related elements:

```edge
<a href="/login" wire:click.prevent="showLoginModal">
  Open Modal
</a>
```

### `wire:click.stop`

Calls `event.stopPropagation()` to prevent the event from bubbling up to parent elements:

```edge
<div wire:click="selectCard">
  <button wire:click.stop="deleteCard">Delete</button>
</div>
```

### `wire:click.self`

Only triggers the action if the event originated on the element itself, not from a child:

```edge
<div wire:click.self="closeOverlay" class="overlay">
  <div class="modal">Modal Content</div>
</div>
```

### `wire:click.once`

Ensures the action is fired at most once per element:

```edge
<button wire:click.once="processPayment">
  Pay Now
</button>
```

### `wire:click.outside`

Triggers the action when a click occurs outside the element:

```edge
<div wire:click.outside="closeDropdown" class="dropdown">
  Dropdown Content
</div>
```

### `wire:click.window`

Attaches the click listener to the global `window` object:

```edge
<div wire:click.window="handleGlobalClick">
  Component UI
</div>
```

### `wire:click.debounce`

Debounces the action handler. The default wait is 250ms; append a duration to customize:

```edge
<input wire:click.debounce="search" />
<input wire:click.debounce.500ms="search" />
```

### `wire:click.throttle`

Throttles the action so it fires at most once per interval. The default is 250ms:

```edge
<button wire:click.throttle="trackScroll">Track</button>
<button wire:click.throttle.1s="trackScroll">Track</button>
```

### `wire:click.capture`

Listens for the click during the capturing phase instead of bubbling:

```edge
<div wire:click.capture="parentHandler">
  <button wire:click="childHandler">Click</button>
</div>
```

### `wire:click.renderless`

Runs the action without re-rendering the component afterward -- the server processes the method call but skips sending back new HTML. Useful for side-effect-only actions like logging or analytics:

```edge
<button wire:click.renderless="logImpression">Track</button>
```

### `wire:click.async`

Sends the action as its own isolated request instead of batching with other actions fired around the same time. By default, Livewire queues actions within the same component into a single request:

```edge
<button wire:click.async="process">Process</button>
```

### `wire:click.prepend` / `.append`

These control how the action's request is queued relative to other already-queued actions. `.prepend` places it at the front of the queue; `.append` places it at the end.

:::note
The `.renderless`, `.async`, `.prepend`, and `.append` modifiers work on any action directive -- not just `wire:click` (e.g. `wire:submit.renderless`, `wire:keydown.async`).
:::

## Preserving scroll position

After a `wire:click` action triggers a re-render, Livewire morphs the DOM and the browser may adjust the scroll position. The `wire:navigate` directive supports a `.preserve-scroll` modifier to maintain scroll position, but this modifier is **not yet implemented** for `wire:click` action responses in this port.

:::warning
**Not yet implemented** -- `wire:click.preserve-scroll` is recognized by the event system but does not currently affect scroll behavior after morphing. Use `wire:navigate.preserve-scroll` for navigation-based scroll preservation instead.
:::

## Accessing the DOM Event (`$event`)

Inside the expression itself (not inside the server method), `$event` refers to the native browser event:

```edge
<input wire:click="logClick($event.target.value)" />
```

:::note
`$event` is only available client-side in the directive expression. The server-side action method receives only the explicit parameters you pass -- it does not have access to the browser event object.
:::

## Combining with Confirmation & Loading States

Chain `wire:confirm` and `wire:loading` with `wire:click` for robust interaction handling:

```edge
<button 
  wire:click="deleteAccount"
  wire:confirm="Are you sure you want to delete your account?"
>
  <span wire:loading.remove wire:target="deleteAccount">Delete Account</span>
  <span wire:loading wire:target="deleteAccount">Deleting...</span>
</button>
```

## Reference

```edge
wire:click="methodName"
wire:click="methodName(param1, param2)"
```

### Modifiers

| Modifier | Description |
| --- | --- |
| `.prevent` | Prevents default browser behavior |
| `.stop` | Stops event propagation |
| `.self` | Only triggers if event originated on this element |
| `.once` | Ensures listener is only called once |
| `.debounce` | Debounces handler by 250ms (use `.debounce.500ms` for custom duration) |
| `.throttle` | Throttles handler to every 250ms minimum (use `.throttle.500ms` for custom) |
| `.window` | Listens for event on the window object |
| `.document` | Listens for event on the document object |
| `.outside` | Only listens for clicks outside the element |
| `.passive` | Won't block scroll performance |
| `.capture` | Listens during the capturing phase |
| `.renderless` | Skips re-rendering after action completes |
| `.async` | Executes action in parallel instead of queued |
| `.prepend` / `.append` | Controls position in the request queue |

## See also

- [Actions](actions) -- Complete guide to component actions
- [Events](events) -- Dispatch and listen for events from click handlers
- [wire:confirm](wire-confirm) -- Add confirmation dialogs before actions fire
