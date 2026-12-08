# wire:submit

The `wire:submit` directive attaches a submission handler to a `<form>` element, intercepting standard form submission and invoking a server-side action method on your Livewire component class.

## Basic Usage

```edge
<form wire:submit="save">
  <input type="text" wire:model="title" />
  <textarea wire:model="content"></textarea>
  <button type="submit">Save Post</button>
</form>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class CreatePost extends Component {
  title = ''
  content = ''

  async save() {
    // Process form submission
  }
}
```

When a user submits by clicking "Save", `wire:submit` intercepts the `submit` event and calls the `save()` action on the server.

:::note
`wire:submit` differs from other Livewire event handlers because it internally calls `event.preventDefault()` without needing the `.prevent` modifier. There are very few cases where you'd listen for `submit` without wanting to prevent default browser handling.
:::

:::note
By default, when Livewire sends a form submission to the server, it disables form submit buttons and marks all form inputs as `readonly`. This prevents users from submitting the same form again until the initial submission completes.
:::

## Automatic Form Disabling

During form submission, **adonisjs-livewire** automatically locks down every control inside the form to prevent double-submits and race conditions — but *which* lock depends on the element type:

- `<select>`, the submit `<button>`, and checkbox/radio `<input>`s get `disabled`.
- Text-like `<input>`s and `<textarea>` get `readOnly` instead (not `disabled`) — so their current value keeps getting submitted along with the in-flight request, it's just not editable while it's pending.

```edge
<form wire:submit="save">
  {{-- becomes readonly during the request, not disabled --}}
  <input type="text" wire:model="name" />

  {{-- becomes disabled during the request --}}
  <button type="submit">Submit</button>
</form>
```

### Opting Out of Automatic Disabling (`wire:ignore`)

Add `wire:ignore` to any element inside the form that should remain enabled during submission:

```edge
<form wire:submit="save">
  <input type="text" wire:model="name" />

  {{-- Remains enabled during submission --}}
  <button type="button" wire:click="cancel" wire:ignore>
    Cancel
  </button>

  <button type="submit">Submit</button>
</form>
```

## Using with Form Objects

`wire:submit` integrates seamlessly with [Form Objects](forms):

```edge
<form wire:submit="submit">
  <input type="text" wire:model="form.name" />
  <input type="email" wire:model="form.email" />

  <button type="submit">Submit Contact</button>
</form>
```

```ts
import { Component, form } from 'adonisjs-livewire'
import { ContactForm } from '#app/livewire/forms/contact_form'

export default class ContactPage extends Component {
  @form()
  declare form: ContactForm

  async submit() {
    await this.form.store()
  }
}
```

## Going Deeper

`wire:submit` is one of many event listeners Livewire offers. Two pages provide more complete documentation:

- [Actions](actions): Responding to browser events with Livewire
- [Forms](forms): Creating forms in Livewire

## See Also

- [Forms](forms): Handle form submissions with Livewire
- [Actions](actions): Process form data in actions
- [Validation](validation): Validate forms before submission

## Reference

```edge
wire:submit="methodName"
wire:submit="methodName(param1, param2)"
```

### Modifiers

| Modifier | Description |
|---|---|
| `.prevent` | Prevents default browser behavior (automatic for `wire:submit`) |
| `.stop` | Stops event propagation |
| `.self` | Only triggers if event originated on this element |
| `.once` | Ensures listener is only called once |
| `.debounce` | Debounces handler by 250ms (use `.debounce.500ms` for custom duration) |
| `.throttle` | Throttles handler to every 250ms minimum (use `.throttle.500ms` for custom) |
| `.window` | Listens for event on the window object |
| `.document` | Listens for event on the document object |
| `.passive` | Won't block scroll performance |
| `.capture` | Listens during the capturing phase |
| `.renderless` | Skips re-rendering after action completes |
| `.preserve-scroll` | Maintains scroll position during updates |
| `.async` | Executes action in parallel instead of queued |
