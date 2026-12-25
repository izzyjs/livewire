# Forms

Forms are the primary way users interact with your application: creating records, updating settings, submitting search queries. **adonisjs-livewire** binds `<form>` elements to your component properties and action methods with almost no boilerplate, and lets you extract that logic into reusable Form Objects once it grows.

## Submitting a Form

Bind inputs to component properties with `wire:model`, then handle submission with `wire:submit`:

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
    // Persist this.title / this.content, redirect, flash a message, etc.
  }

  async render() {
    return this.view.render('livewire/create_post')
  }
}
```

`wire:submit` automatically prevents the browser's native form submission (`event.preventDefault()`), so `save()` runs over the wire instead of triggering a full page reload. See [Actions](actions) and [wire:submit](wire-submit) for parameter passing, form-disabling behavior during submission, and `wire:ignore`.

### Adding Validation

Decorate properties with `@validate()` and call `this.validate()` before persisting:

```ts
import { Component, validate, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export default class CreatePost extends Component {
  @validate(() => vine.string().minLength(5))
  declare title: HasValidate<string>

  @validate(() => vine.string().minLength(10))
  declare content: HasValidate<string>

  async save() {
    const data = await this.validate()

    // data is typed as { title: string; content: string }
  }
}
```

```edge
<form wire:submit="save">
  <input type="text" wire:model="title" />
  @if(hasError('title'))
    <span class="error">{{ getFirstError('title') }}</span>
  @endif

  <textarea wire:model="content"></textarea>
  @if(hasError('content'))
    <span class="error">{{ getFirstError('content') }}</span>
  @endif

  <button type="submit">Save Post</button>
</form>
```

See the [Validation](validation) page for the full `@validate`/`rules()`/`validateUsing()` API and the error bag reference.

## Why Form Objects?

When components manage complex forms with dozens of fields and validation rules, component classes can quickly become bloated. Form Objects resolve this by extracting:

1. Form properties
2. VineJS validation rules
3. Form reset and fill logic
4. Specific persistence methods (e.g. `store()`, `update()`)

## Defining a Form Object

To create a Form Object, define a class extending `Form` from **adonisjs-livewire**. Decorate form fields with `@validate()` to associate VineJS validation schemas:

```ts
import { Form, type HasValidate } from 'adonisjs-livewire'
import { validate } from 'adonisjs-livewire/decorators'
import vine from '@vinejs/vine'

export class ContactForm extends Form {
  @validate(() => vine.string().minLength(2).maxLength(100))
  declare name: HasValidate<string>

  @validate(() => vine.string().email())
  declare email: HasValidate<string>

  @validate(() => vine.string().minLength(10))
  declare message: HasValidate<string>

  async store() {
    // Validates form properties against VineJS schema
    const data = await this.validate()

    // Process form data (e.g., send email or persist to DB)
  }
}
```

## Attaching Form Objects to Components

To use a Form Object in a component, declare a public property typed as the Form Object and decorate it with `@form()`:

```ts
import { Component } from 'adonisjs-livewire'
import { form } from 'adonisjs-livewire/decorators'
import { ContactForm } from '#app/livewire/forms/contact_form'

export default class ContactPage extends Component {
  @form()
  declare form: ContactForm

  async submit() {
    await this.form.store()
  }

  async render() {
    return this.view.render('livewire/contact')
  }
}
```

The `@form()` decorator automatically instantiates the `ContactForm` object, registers its validation schemas with the parent component, and proxies property changes and validation errors seamlessly.

> [!info]
> The browser can only update fields the form knows about: those with `@validate()` or an initial value (`note = ''`). A field with only `declare` is ignored. Fields marked `@locked()` are never updated from the browser.

## Binding Form Fields in Edge Templates

In your Edge template, bind input elements to form properties using dot notation (`wire:model="form.<field>"`):

```edge
<form wire:submit.prevent="submit">
  <div>
    <label for="name">Name</label>
    <input type="text" id="name" wire:model="form.name" />
    @if(form.hasError('name'))
      <span class="error">{{ form.getError('name')[0] }}</span>
    @endif
  </div>

  <div>
    <label for="email">Email</label>
    <input type="email" id="email" wire:model="form.email" />
    @if(form.hasError('email'))
      <span class="error">{{ form.getError('email')[0] }}</span>
    @endif
  </div>

  <div>
    <label for="message">Message</label>
    <textarea id="message" wire:model="form.message"></textarea>
    @if(form.hasError('message'))
      <span class="error">{{ form.getError('message')[0] }}</span>
    @endif
  </div>

  <button type="submit">Send Message</button>
</form>
```

## Resetting Form Fields

Call `this.reset()` on a Form Object to restore its properties to the values they held when the form was first mounted:

```ts
async store() {
  const data = await this.validate()

  // ... persist data ...

  this.form.reset()
}
```

Pass a field name or array of field names to reset only specific properties:

```ts
this.form.reset('message')
this.form.reset(['name', 'email'])
```

Use `this.form.resetExcept(['email'])` to reset every property except the ones listed.

## Pulling Form Fields

`pull()` returns a property's current value and resets it back to its initial value in one call — handy for "submit and clear" flows like a comment box:

```ts
async postComment() {
  const comment = this.form.pull('comment')

  await this.comments.create({ text: comment })
}
```

## Custom Validation Logic

For validation rules that don't map cleanly onto individual `@validate()` schemas (cross-field checks, dynamic rules), define a `rules()` method instead — it takes priority over `@validate()` decorators when `this.validate()` is called. A form with neither throws. With `rules()`, fields without `@validate` need an initializer (`title = ''`), not `declare`. A successful `validate()` clears only the errors of the schema's fields (and their nested keys); errors you added for other fields or sub-forms stay:

```ts
import { Form, type HasValidate } from 'adonisjs-livewire'
import vine from '@vinejs/vine'

export class PostForm extends Form {
  title = ''
  slug = ''

  rules() {
    return vine.object({
      title: vine.string().minLength(5),
      slug: vine.string().regex(/^[a-z0-9-]+$/),
    })
  }

  async store() {
    const data = await this.validate()
    // ...
  }
}
```

See [Validation](validation) for the full breakdown of `@validate` vs. `rules()` vs. `validateUsing()`.

## Showing a Loading Indicator

Prevent duplicate submissions by showing feedback while the request is in flight, using `wire:loading` scoped to the form's submit action:

```edge
<form wire:submit="store">
  <input type="text" wire:model="form.title" />

  <button type="submit">
    <span wire:loading.remove wire:target="store">Save</span>
    <span wire:loading wire:target="store">Saving...</span>
  </button>
</form>
```

Note that `wire:submit` already disables the submit button automatically while the request is pending — see [wire:submit](wire-submit#automatic-form-disabling) and [wire:loading](wire-loading) for delay thresholds and display modifiers.

## Live-Updating Fields

By default, `wire:model` only sends the property to the server on the next request (deferred). Add `.live` to synchronize on every keystroke instead — useful for live search or previews:

```edge
<input type="text" wire:model.live="search" />
```

## Only Updating Fields on Blur

`.blur` is a network-cheaper alternative to `.live` that only fires when the input loses focus:

```edge
<input type="email" wire:model.blur="form.email" />
```

## Real-Time Validation

Combine a live-updating input with `@validate()` to validate a field as soon as it's updated, rather than waiting for full form submission. `@validate()` runs on every property update by default (`onUpdate: true`):

```ts
export class ContactForm extends Form {
  @validate(() => vine.string().email())
  declare email: HasValidate<string>
}
```

```edge
<input type="email" wire:model.live.blur="form.email" />
@if(form.hasError('email'))
  <span class="error">{{ form.getError('email')[0] }}</span>
@endif
```

Set `{ onUpdate: false }` on `@validate()` to opt a field out of per-update validation and only check it when `this.validate()` is called explicitly. See [Validation](validation#real-time-validation).

## Real-Time Form Saving

Persist individual fields as the user edits them by implementing the `updated()` lifecycle hook on the Form Object:

```ts
export class PostForm extends Form {
  title = ''
  content = ''

  updated(property: string, value: any) {
    // Called after any form property is updated (e.g. via wire:model.live)
  }
}
```

Combine with `wire:model.live` or `wire:model.live.blur` in the template to control exactly when `updated()` fires for a given field.

## Showing Dirty Indicators

Use `wire:dirty` to indicate that an input's current value hasn't been synced to the server yet — for instance while a `.live` update or debounce timer is pending:

```edge
<input
  type="text"
  wire:model.live.debounce.500ms="form.title"
  wire:dirty.class="border-amber-500"
/>
```

See [wire:dirty](wire-dirty) for `.class`, `.attr`, `.remove`, and scoping with `wire:target`.

## Debouncing and Throttling Input

For fields bound with `.live`, add `.debounce` or `.throttle` to control how often requests are sent while the user types:

```edge
{{-- Wait 500ms after the last keystroke before sending --}}
<input type="text" wire:model.live.debounce.500ms="form.title" />

{{-- Send at most once every 500ms while typing continuously --}}
<input type="text" wire:model.live.throttle.500ms="form.title" />
```

See [wire:model](wire-model#customizing-the-debounce) for the full modifier reference, including default timings.

## Form Object Methods Reference

The `Form` base class provides utility methods for state manipulation and validation:

| Method | Description |
|---|---|
| `await this.validate()` | Validates form fields against `@validate` schemas (or a `rules()` method) and populates error bags on failure. Returns typed validated data. |
| `this.all()` | Returns an object containing all form property values. |
| `this.only(['name', 'email'])` | Returns an object containing only the specified fields. |
| `this.except(['password'])` | Returns an object containing all fields except specified ones. |
| `this.fill({ name: 'Jane' })` | Fills form properties from an object. |
| `this.reset()` | Resets form properties back to their initial values. |
| `this.resetExcept(['email'])` | Resets all form properties except specified ones. |
| `this.pull('name')` | Returns current property value and resets it back to initial value. |
| `this.toArray()` | Alias for `this.all()`. |
| `this.getErrorBag()` | Returns all validation errors associated with form fields. |
| `this.resetErrorBag(field?)` | Clears validation errors for form fields. |
| `this.addError(field, message)` | Manually pushes a validation error to a form field. |
| `this.hasError(field)` | Returns `true` if specified field has validation errors. |
| `this.getError(field)` | Returns array of error messages for specified field. |

## Form Lifecycle Hooks

Form Objects can implement optional lifecycle hooks to execute custom logic during component execution:

```ts
export class ContactForm extends Form {
  boot() {
    // Called once when form object is booted
  }

  mount() {
    // Called when parent component mounts
  }

  hydrate() {
    // Called after form is hydrated from request snapshot
  }

  dehydrate() {
    // Called before form is dehydrated into snapshot
  }

  updating(property: string, value: any) {
    // Called before a form property is updated
  }

  updated(property: string, value: any) {
    // Called after a form property is updated
  }
}
```

## See Also

- [Validation](validation): `@validate`, `rules()`, `validateUsing()`, and the error bag API
- [Actions](actions): triggering methods like `save()`/`submit()` from template events
- [wire:submit](wire-submit): form submission, automatic disabling, and `wire:ignore`
- [wire:model](wire-model): `.live`, `.blur`, `.debounce`, `.throttle` modifiers and `$parent`/Form Object binding
- [wire:dirty](wire-dirty): unsaved-change indicators
- [wire:loading](wire-loading) / [Loading States](loading-states) — loading indicators during requests
- [@modelable](attribute-modelable): building custom, reusable input components that work with `wire:model`

---

Official equivalent page (Livewire 4.x): [Forms](https://livewire.laravel.com/docs/4.x/forms)
