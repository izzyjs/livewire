# wire:model

Livewire makes it easy to bind a component property's value to form inputs using `wire:model`.

## Basic Usage

Below is a "Create Post" component that uses `wire:model` to bind input values to server-side properties:

```ts
import { Component } from 'adonisjs-livewire'

export default class CreatePost extends Component {
  title = ''
  content = ''

  save() {
    const post = await Post.create({
      title: this.title,
      content: this.content,
    })
  }
}
```

```edge
<form wire:submit="save">
  <label>
    <span>Title</span>
    <input type="text" wire:model="title">
  </label>

  <label>
    <span>Content</span>
    <textarea wire:model="content"></textarea>
  </label>

  <button type="submit">Save</button>
</form>
```

Because both inputs have `wire:model` on them, their values will be automatically synced with the server-side `$title` and `$content` properties when the "Save" button is pressed.

### Why isn't my component live updating as I type?

By default, Livewire only sends a network request to the server when an action is submitted — such as pressing a submit button. It does not send a request when a user types into a `wire:model` input. This drastically improves the performance of Livewire by reducing network requests.

To enable live updating as a user types, use [`wire:model.live`](#live-updating) instead.

## Customizing update timing

By default, Livewire only sends a network request when an action is performed (like `wire:click` or `wire:submit`), not when a `wire:model` input is updated. This drastically improves performance by reducing network requests.

### Live updating

To send property updates to the server as a user types, append the `.live` modifier:

```edge
<input type="text" wire:model.live="title">
```

#### Customizing the debounce

By default, Livewire adds a 150ms debounce to `wire:model.live`. This means Livewire will wait until the user stops typing for 150 milliseconds before sending a request.

You can customize this timing by appending `.debounce.Xms`:

```edge
<input type="text" wire:model.live.debounce.250ms="title">
```

### Updating on "blur" event

The `.blur` modifier delays syncing until the user clicks away from the input (the `blur` DOM event). Unlike `.live`, this does not send a network request by default:

```edge
<input type="text" wire:model.blur="title">
```

To also send a network request on blur, combine with `.live`:

```edge
<input type="text" wire:model.blur.live="title">
```

### Updating on "change" event

The `.change` modifier is an alias for `.lazy`. It triggers on the `change` event, which is useful for `<select>` elements and other inputs where you want updates only on commit, not on every keystroke:

```edge
<select wire:model.change="state">
  <option value="AL">Alabama</option>
  <option value="AK">Alaska</option>
</select>
```

To also send a network request on change, combine with `.live`:

```edge
<select wire:model.change.live="state">
  <option value="AL">Alabama</option>
  <option value="AK">Alaska</option>
</select>
```

## Input fields

Livewire supports most native input elements out of the box. You should be able to attach `wire:model` to any standard HTML input element in the browser.

### Text inputs

```edge
<input type="text" wire:model="title">
```

### Textarea inputs

```edge
<textarea wire:model="content"></textarea>
```

If the `content` property is initialized with a string value, Livewire will automatically fill the textarea with that value. There is no need to include the initial value between the `<textarea>` tags.

:::warning
Do not include text content inside a `<textarea>` that uses `wire:model`. Livewire manages the textarea value entirely through the binding:

```edge
<!-- Do NOT do this -->
<textarea wire:model="content">{{ this.content }}</textarea>
```
:::

### Checkboxes

#### Single checkbox

For a boolean property, a single checkbox will bind `true` or `false`:

```ts
export default class Settings extends Component {
  receiveUpdates = false
}
```

```edge
<input type="checkbox" wire:model="receiveUpdates">
```

When `receiveUpdates` is `false`, the checkbox is unchecked. When `true`, it is checked.

#### Multiple checkboxes

For an array property, multiple checkboxes with different `value` attributes will add or remove values from the array:

```ts
export default class Settings extends Component {
  updateTypes: string[] = []
}
```

```edge
<input type="checkbox" value="email" wire:model="updateTypes">
<input type="checkbox" value="sms" wire:model="updateTypes">
<input type="checkbox" value="notification" wire:model="updateTypes">
```

If a user checks the first two but not the third, `updateTypes` will be `["email", "sms"]`.

### Radio buttons

```edge
<input type="radio" value="yes" wire:model="receiveUpdates">
<input type="radio" value="no" wire:model="receiveUpdates">
```

### Select dropdowns

When binding `wire:model` to a `<select>` element, Livewire automatically selects the matching `<option>` when the property has a value. There is no need to manually add `selected` to the option.

Static options:

```edge
<select wire:model="state">
  <option value="AL">Alabama</option>
  <option value="AK">Alaska</option>
  <option value="AZ">Arizona</option>
</select>
```

When the user selects "Alaska", the `state` property is set to `"AK"`. To set the value to `"Alaska"` instead, omit the `value=""` attribute on that option.

Dynamic options with Edge:

```edge
<select wire:model="state">
  @each(state in states)
    <option value="{{ state.id }}">{{ state.label }}</option>
  @endeach
</select>
```

Placeholder option (since there is no `placeholder` attribute for `<select>`):

```edge
<select wire:model="state">
  <option disabled value="">Select a state...</option>
  @each(state in states)
    <option value="{{ state.id }}">{{ state.label }}</option>
  @endeach
</select>
```

#### Dependent select dropdowns

For dependent selects (e.g., cities based on a selected state), add `wire:key` to the dependent select so Livewire properly refreshes its value when the options change:

```edge
<select wire:model.live="selectedState">
  @each(state in states)
    <option value="{{ state.id }}">{{ state.label }}</option>
  @endeach
</select>

<select wire:model.live="selectedCity" wire:key="{{ selectedState }}">
  @each(city in cities)
    <option value="{{ city.id }}">{{ city.label }}</option>
  @endeach
</select>
```

#### Multi-select dropdowns

```edge
<select wire:model="states" multiple>
  <option value="AL">Alabama</option>
  <option value="AK">Alaska</option>
  <option value="AZ">Arizona</option>
</select>
```

When the user selects multiple options, the `states` property is populated with an array of the selected values.

## Event propagation

By default, `wire:model` only listens for events originating directly on the element it is attached to, not events that bubble up from child elements. This prevents unexpected behavior when using `wire:model` on container elements.

### Listening to child events

To also respond to events that bubble up from child elements, use the `.deep` modifier:

```edge
<div wire:model.deep="value">
  <input type="text">
</div>
```

Changes to the nested input will now update the `value` property.

:::note
Most use cases do not require listening to child events. Only use `.deep` when you specifically need to capture events from nested elements.
:::

## Accessing nested properties

`wire:model` supports dot notation for accessing nested properties, array elements, and form object fields:

```edge
<input type="text" wire:model="address.city">
<input type="text" wire:model="items.0.name">
<input type="text" wire:model="form.title">
```

Bracket notation is also supported:

```edge
<input type="text" wire:model="address['city']">
<input type="text" wire:model="items[0].name">
```

Both notations are equivalent. Bracket and dot notation can be mixed freely.

## Type casting modifiers

### `.number`

Casts the input value to an integer on the client before syncing:

```edge
<input type="text" wire:model.number="age">
```

### `.boolean`

Casts the input value to a boolean on the client before syncing:

```edge
<input type="checkbox" wire:model.boolean="enabled">
```

## Skipping renders

The `.renderless` modifier sends a live update to the server without triggering a re-render:

```edge
<input type="text" wire:model.renderless.live="search">
```

This is useful for model updates that should be persisted on the server but should not morph the current DOM. Since `.renderless` only affects server messages, it should be combined with `.live`.

## Parent state binding (`$parent`)

In nested child components, you can bind inputs directly to properties on the parent component using the `$parent` prefix:

```edge
<input type="text" wire:model="$parent.search">
```

## Going deeper

For more complete form documentation, visit the [forms](forms) page.

## See also

- [Forms](forms) -- Complete guide to building forms with Livewire
- [Properties](properties) -- Understand data binding and property management
- [Validation](validation) -- Validate bound properties in real-time
- [Uploads](uploads) -- Bind file inputs with wire:model

## Reference

```edge
wire:model="propertyName"
wire:model="property.nested"
wire:model="property['nested']"
wire:model="property[0]"
```

### Modifiers

| Modifier | Description |
|---|---|
| `.live` | Send updates to the server as the user types |
| `.blur` | Only update on blur |
| `.change` | Only update on change event (alias for `.lazy`) |
| `.lazy` | Update on change and send network request |
| `.debounce.Xms` | Debounce updates (use with `.live`) |
| `.throttle.Xms` | Throttle updates (use with `.live`) |
| `.number` | Cast value to int on the client |
| `.boolean` | Cast value to bool on the client |
| `.deep` | Also listen to events from child elements |
| `.renderless` | Skip re-rendering after a live model update |
| `.preserve-scroll` | Maintain scroll position during updates |
