# Validation

**adonisjs-livewire** provides server-side validation using **VineJS**, the official validation library for AdonisJS. You can define validation rules using property decorators or by defining a `rules()` method on your component class.

## Basic Example

Decorate component properties with `@validate()` and call `this.validate()` inside your action method. The `validate()` method returns the validated data you can safely persist:

```ts
import { Component, validate, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class CreatePost extends Component {
  @validate(() => vine.string().minLength(3))
  declare title: HasValidate<string>

  @validate(() => vine.string().minLength(3))
  declare content: HasValidate<string>

  async save() {
    const data = await this.validate()

    // data.title and data.content are validated and typed
    await Post.create(data)
  }

  async render() {
    return this.view.render('livewire/create_post')
  }
}
```

In the Edge template, bind inputs with `wire:model` and display errors with the `hasError()` / `getFirstError()` helper methods:

```edge
<form wire:submit="save">
  <div>
    <input type="text" wire:model="title" />
    @if(hasError('title'))
      <span class="error">{{ getFirstError('title') }}</span>
    @endif
  </div>

  <div>
    <textarea wire:model="content"></textarea>
    @if(hasError('content'))
      <span class="error">{{ getFirstError('content') }}</span>
    @endif
  </div>

  <button type="submit">Create Post</button>
</form>
```

## The `@validate` Attribute

The `@validate()` decorator co-locates a VineJS schema with the property it validates. By default, **validation runs automatically** on every `wire:model` update (`onUpdate: true`). You should still call `this.validate()` before persisting so that unmodified properties are also checked.

```ts
import { Component, validate, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class CreatePost extends Component {
  @validate(() => vine.string().minLength(3))
  declare title: HasValidate<string>

  @validate(() => vine.string().email())
  declare email: HasValidate<string>

  async save() {
    const data = await this.validate()
    // ...
  }
}
```

> **Note:** The `@validate` decorator accepts a **factory function** that returns a VineJS schema. The factory is called each time validation runs, so you can use runtime VineJS APIs like `vine.string()` or `vine.object()` freely.

### Disabling real-time validation

Pass `{ onUpdate: false }` to validate a property only when `this.validate()` is called explicitly:

```ts
@validate(() => vine.string().email(), { onUpdate: false })
declare email: HasValidate<string>
```

## Defining a `rules()` Method

As an alternative to `@validate` decorators, define a `rules()` method on your component that returns a VineJS object schema. This is useful when validation logic is dynamic or when you prefer a single, centralised rule definition:

```ts
import { Component } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class ContactForm extends Component {
  name = ''
  email = ''
  message = ''

  rules() {
    return vine.object({
      name: vine.string().minLength(2),
      email: vine.string().email(),
      message: vine.string().minLength(10),
    })
  }

  async submit() {
    const data = await this.validate()
    // data is typed as { name: string; email: string; message: string }
  }

  async render() {
    return this.view.render('livewire/contact_form')
  }
}
```

> **Note:** The `rules()` method does **not** validate on individual property updates. Rules apply only when `this.validate()` is called. To enable per-update validation, use `@validate` decorators instead, or combine both: `@validate` decorators handle real-time feedback while `rules()` provides the full schema on submit.

> **Warning:** Your component should **not** have properties or methods named `rules`, `messages`, `validationAttributes`, or `validationCustomValues` unless you are intentionally overriding validation behaviour, as these names conflict with Livewire internals.

## Real-Time Validation

Real-time validation means validating inputs as users fill out forms rather than waiting for submission. When you use `@validate()` decorators (the default `onUpdate: true`), validation runs automatically on every server roundtrip triggered by `wire:model`.

For immediate feedback without waiting for the user to submit, combine `@validate` with `wire:model.live` or `wire:model.live.blur` on your inputs:

```edge
<form wire:submit="save">
  <input type="text" wire:model.live.blur="title" />
  @if(hasError('title'))
    <span class="error">{{ getFirstError('title') }}</span>
  @endif

  <button type="submit">Save</button>
</form>
```

With `wire:model.live.blur`, the input value is sent to the server when the user tabs away from the field, and the `@validate` decorator's schema runs immediately. If validation fails, the error message appears without the user having submitted the form.

## Custom Schema Validation (`validateUsing`)

To validate data against an ad-hoc schema without altering the component's own rules, use `this.validateUsing(schema, data?)`:

```ts
import { Component } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class QuickSubscribe extends Component {
  email = ''

  async subscribe() {
    const schema = vine.object({
      email: vine.string().email(),
    })

    const validated = await this.validateUsing(schema)
    // validated.email is typed and safe
  }
}
```

`validateUsing()` automatically catches VineJS validation errors, populates the error bag, and re-throws the exception. On success it clears any previous errors.

Pass a second argument to validate arbitrary data instead of component properties:

```ts
const schema = vine.object({ email: vine.string().email() })
const validated = await this.validateUsing(schema, { email: 'user@example.com' })
```

Messages follow the language of the request when `@adonisjs/i18n` is installed: Livewire hands VineJS the same messages provider `request.validateUsing` uses. This applies to `validate()`, `validateUsing()`, Form Objects and real-time validation.

## Validation Errors From Services

A VineJS validation error does not need to come from `validate()`. Thrown anywhere in an action, by a service for instance, its messages reach the error bag under the field names of the schema, as a `ValidationException` does in Livewire:

```ts
export default class CreateCompany extends Component {
  document = ''

  async save() {
    // the service validates with its own VineJS schema
    await companies.create({ document: this.document })
  }
}
```

```edge
<input wire:model="document" />
@if(errors.default.document)
  <span>{{ errors.default.document[0] }}</span>
@end
```

A business rule can throw the same error:

```ts
import { errors } from '@vinejs/vine'

throw new errors.E_VALIDATION_ERROR([
  { field: 'document', message: 'Already registered', rule: 'unique' },
])
```

For other exception classes, see [Handling Exceptions](actions#handling-exceptions).

## Inheritance

Components and Form Objects inherit decorators (`@validate`, `@locked`, `@on`, `@layout`, ...) from their parent classes. A subclass replaces a parent's decorator by declaring the same decorator for the same property or method (for class decorators, the same decorator on the class); everything else is kept. Where two entries compete for one thing (the same `@on` event, `@computed` name, `@modelable` or `@lazy`/`@defer`), the most derived class wins, even on a different member.

`@js`, `@json`, `@async`, `@renderless` and `@transition` describe how a method body behaves on the client: a subclass that redefines the method without the decorator does not inherit it. `@on`, `@computed`, `@validate` and `@locked` are kept.

```ts
class BasePost extends Component {
  @validate(() => vine.string().minLength(3))
  declare title: HasValidate<string>
}

class DraftPost extends BasePost {
  // replaces the parent's rule for `title`
  @validate(() => vine.string())
  declare title: HasValidate<string>
}
```

## Displaying Validation Errors in Templates

Validation errors are automatically shared with Edge templates via the `errors` object. You can also use the `hasError()` and `getFirstError()` component methods directly:

```edge
<form wire:submit="save">
  <div>
    <label for="username">Username</label>
    <input type="text" id="username" wire:model="username" />
    @if(hasError('username'))
      <span class="error">{{ getFirstError('username') }}</span>
    @endif
  </div>

  <div>
    <label for="email">Email</label>
    <input type="email" id="email" wire:model="email" />
    @if(hasError('email'))
      <span class="error">{{ getFirstError('email') }}</span>
    @endif
  </div>

  <button type="submit">Create User</button>
</form>
```

You can also iterate over all errors for a field:

```edge
@if(hasError('email'))
  @each(error in getError('email'))
    <span class="error">{{ error }}</span>
  @end
@endif
```

## Form Objects

When components manage complex forms with many fields and validation rules, extract form logic into a **Form Object**. Form Objects encapsulate properties, validation rules, and reset logic in a reusable class. See [Forms](forms) for the full Form Object API.

```ts
import { Form, validate, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export class PostForm extends Form {
  @validate(() => vine.string().minLength(3))
  declare title: HasValidate<string>

  @validate(() => vine.string().minLength(10))
  declare content: HasValidate<string>
}
```

```ts
import { Component, form } from 'adonisjs-livewire'
import { PostForm } from './forms/post_form.js'

export default class CreatePost extends Component {
  @form()
  declare postForm: PostForm

  async save() {
    const data = await this.postForm.validate()
    // ...
  }
}
```

In the template, prefix form properties with the form name:

```edge
<form wire:submit="save">
  <input type="text" wire:model="postForm.title" />
  @if(postForm.hasError('title'))
    <span class="error">{{ postForm.getFirstError('title') }}</span>
  @endif

  <button type="submit">Save</button>
</form>
```

## Manually Controlling Validation Errors

Component classes provide methods for adding, querying, and clearing validation errors programmatically:

```ts
export default class CustomForm extends Component {
  email = ''

  async checkAvailability() {
    if (this.email === 'admin@example.com') {
      this.addError('email', 'This email address is reserved.')
    }
  }
}
```

### Accessing the Validator Instance

adonisjs-livewire does **not** currently expose a `withValidator()` hook like Laravel Livewire. If you need to run custom after-validation logic, wrap `this.validate()` in a try/catch and inspect the thrown error, or use `this.validateUsing()` with a custom VineJS schema that includes your constraints.

## Testing Validation

The testing API includes `assertHasErrors()` and `assertHasNoErrors()` for asserting validation state on components. These are available on any testable component instance:

```ts
test('title is required', async ({ visit }) => {
  const page = await visit(CreatePost)

  await page.set('title', '')
  await page.call('save')

  page.assertHasErrors('title')
})

test('email must be valid', async ({ visit }) => {
  const page = await visit(ContactForm)

  await page.set('email', 'not-an-email')
  await page.call('submit')

  page.assertHasErrors({ email: 'email' })
})

test('form has no errors on valid input', async ({ visit }) => {
  const page = await visit(CreatePost)

  await page.set('title', 'Hello World')
  await page.set('content', 'This is a valid post.')
  await page.call('save')

  page.assertHasNoErrors()
})
```

`assertHasErrors()` accepts:
- No arguments: asserts that **any** errors exist.
- A `string`: asserts errors exist for that field.
- A `string[]`: asserts errors exist for each listed field.
- A `Record<string, string | string[]>`: asserts specific rules failed for each field.

`assertHasNoErrors()` accepts the same argument shapes and asserts the opposite.

## Error Bag API Reference

Component classes provide methods for manually querying and manipulating validation errors:

| Method | Description |
|---|---|
| `this.getErrorBag()` | Returns the complete error bag object (`Record<string, string[]>`). |
| `this.setErrorBag(bag)` | Sets or replaces the component error bag. |
| `this.addError('field', 'Message')` | Adds a validation error message to a specific field. |
| `this.resetErrorBag(fields?)` | Clears errors for specified fields (or all fields if omitted). |
| `this.resetValidation(fields?)` | Alias for `resetErrorBag()`. |
| `this.clearValidation(fields?)` | Alias for `resetErrorBag()`. |
| `this.hasError('field')` | Returns `true` if specified field has validation errors. |
| `this.getError('field')` | Returns an array of error messages for specified field. |
| `this.getFirstError('field')` | Returns the first error message for specified field or `undefined`. |
| `this.validate(data?)` | Validates component state against `rules()` or `@validate` schemas. Returns validated data. |
| `this.validateUsing(schema, data?)` | Validates against an arbitrary VineJS schema. |
