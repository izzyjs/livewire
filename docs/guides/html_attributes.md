# HTML Attribute Forwarding

Livewire components support forwarding HTML attributes from a parent tag to the child component's template, using the `attributes` variable that's automatically shared into every component view.

## Basic usage

Pass extra attributes on the `<livewire:...>` tag, just like you would on a plain HTML element:

```edge
<livewire:button class="bg-indigo-600 px-4 py-2" id="submit-btn" />
```

Apply them inside the child component's template with `attributes.class(...)`, which merges the child's own default classes with whatever `class` value the parent passed in:

```edge
{{-- resources/views/livewire/button.edge --}}
<button {{{ attributes.class('font-bold text-white rounded-md') }}}>
  Submit
</button>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class Button extends Component {
  async render() {
    return this.view.render('livewire/button')
  }
}
```

This produces:

```html
<button class="font-bold text-white rounded-md bg-indigo-600 px-4 py-2" id="submit-btn">
  Submit
</button>
```

Note that `attributes.class(...)` prepends the child's defaults and appends whatever the parent passed, and it preserves every other attribute (like `id` above) untouched.

## Attributes that match public properties are excluded

Attributes matching a public property name on the component are treated as **props**, not forwarded HTML attributes — they're assigned to the property instead and excluded from `attributes`. Only the leftover attributes (`class`, `id`, `data-*`, and any other attribute that isn't a component property, an event listener starting with `@`, or a `wire:` directive) end up in `attributes`.

```ts
import { Component } from 'adonisjs-livewire'

export default class Comment extends Component {
  comment!: Comment

  async render() {
    return this.view.render('livewire/comment')
  }
}
```

```edge
<livewire:comment :comment="comment" class="border-b" />
```

Here, `comment` is consumed as a prop (bound to the `comment` property) while `class="border-b"` is left over and available through `attributes`:

```edge
{{-- resources/views/livewire/comment.edge --}}
<div {{{ attributes.class('bg-white rounded-md') }}}>
  <p>{{ comment.author }}</p>
  <p>{{ comment.body }}</p>
</div>
```

## Reading individual attributes

`attributes` is an `AttributeBag` instance, so besides `.class(...)` you can inspect individual values directly:

```edge
@if(attributes.has('id'))
  <p>id was passed: {{ attributes.get('id') }}</p>
@end
```

- `attributes.has(name)`: returns `true` if the attribute was passed.
- `attributes.get(name, defaultValue)`: returns the attribute's value, or `defaultValue` (default `null`) if it wasn't passed.
- `attributes.class(defaultClasses)`: returns a new bag with `defaultClasses` merged with any passed-in `class` value.

See also [components](components) for how the `<livewire:...>` tag resolves props, and [understanding-nesting](understanding-nesting) for how parent-child data passing works alongside attribute forwarding.
