# @validate

`@validate()` attaches a [VineJS](https://vinejs.dev/) validation rule directly to a component property, enabling automatic, real-time validation without declaring a separate `rules()` method.

```ts
import { Component, validate, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class CreatePost extends Component {
  @validate(() => vine.string().minLength(6))
  declare title: HasValidate<string>

  @validate(() => vine.string())
  declare description: HasValidate<string>

  async save() {
    const data = await this.validate()

    // Create the post using `data.title` and `data.description`...
  }
}
```

In this example, `title` must be at least 6 characters long, and `description` is required. Calling `this.validate()` inside `save()` validates every property decorated with `@validate()` and returns the validated, typed data. If validation fails, an error is thrown and the errors are made available through the error bag.

## How it works

The first argument to `@validate()` is a schema factory function that returns a VineJS schema for that property. It's called lazily, when the full validation schema is being built - not at the moment the decorator is applied to the class.

A property decorated with `@validate()` should be declared with the `HasValidate<T>` utility type. This only brands the type at the TypeScript level so that `this.validate()` can correctly infer the shape of the returned data - it has no effect on the property at runtime.

By default, `@validate()` also triggers validation automatically whenever the property is updated from the frontend (e.g. via `wire:model`), giving the user real-time feedback. This behavior is controlled by the `onUpdate` option (see below).

## Disabling automatic validation

If you don't want the property validated on every update - only when `this.validate()` is called explicitly - pass `onUpdate: false` as the second argument:

```ts
export default class CreatePost extends Component {
  @validate(() => vine.string().minLength(6), { onUpdate: false })
  declare title: HasValidate<string>

  async save() {
    const data = await this.validate()

    // ...
  }
}
```

With `onUpdate: false`, the field is only validated when `this.validate()` (or `this.validateUsing()`) is called manually - never automatically when the property is updated.

## Custom error messages

`@validate()` has no dedicated parameters for a custom attribute name or message (unlike Livewire's PHP `#[Validate]`). Because the schema is a plain VineJS schema, use VineJS's own facilities to customize messages - for example, configuring custom messages through VineJS's error reporter/messages provider, or composing the rule with `.parse()`/custom rules:

```ts
@validate(() => vine.string().minLength(6))
declare title: HasValidate<string>
```

For fully custom, per-rule messages, prefer `rules()` with a more expressive VineJS schema, as described below.

## Multiple properties

You can apply `@validate()` to as many properties as you need. Each one contributes a field to the validation schema that's automatically built by the component:

```ts
export default class CreatePost extends Component {
  @validate(() => vine.string().minLength(3))
  declare name: HasValidate<string>

  @validate(() => vine.string().email())
  declare email: HasValidate<string>

  @validate(() => vine.number().min(18))
  declare age: HasValidate<number>

  async save() {
    const data = await this.validate()
    // data.name, data.email, and data.age are validated and typed
  }
}
```

## Limitations

Unlike Livewire's PHP `#[Validate]` attribute, this port's `@validate()`:

- Has no `as` (custom attribute name) or `message` (custom message) parameters - use VineJS's own message customization instead.
- Doesn't give special treatment to array validation with `'tasks.*'`-style dot notation; to validate arrays and their items, compose the schema with `vine.array()` directly inside the `schemaFactory`.
- Doesn't accept Laravel-style Rule objects (they don't exist in VineJS); more complex or conditional rules should be expressed with VineJS's schema API instead.

For more elaborate validation scenarios - conditional rules, dynamic values, or validation that doesn't map 1:1 to a public property - override the `rules()` method on the component instead:

```ts
export default class CreatePost extends Component {
  title = ''
  description = ''

  rules() {
    return vine.object({
      title: vine.string().minLength(6),
      description: vine.string(),
    })
  }

  async save() {
    const data = await this.validate()
    // ...
  }
}
```

When `rules()` is defined, it takes priority over any `@validate()` decorators present on the component.

## When to use @validate vs rules()

Use `@validate()` when:

- You want real-time validation feedback as the user types (paired with `wire:model.live` in the template).
- The rules are simple and don't depend on other component data.

Use `rules()` when:

- Validation depends on conditional logic or other component properties.
- You want to reuse the same schema in multiple places.
- The data being validated doesn't map directly to simple public component properties.

For more on how validation works overall - the error bag, `validateUsing()`, and how errors are hydrated/dehydrated across requests - see the [Validation](validation) page.
