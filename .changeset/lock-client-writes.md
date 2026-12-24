---
'adonisjs-livewire': patch
---

**Security release. Upgrade as soon as possible.**

- Updating a `@form()` property as a whole object now only writes the form's own fields.
- `@locked()` is now enforced for file uploads and for the `WithPagination` methods.
- `@locked()` declared on a parent component class now also applies to its subclasses.
- `@locked()` now works on the fields of a Form Object.
- File uploads can now be bound to a Form Object field, such as `wire:model="form.avatar"`.

**Upgrade notes**

- A Form field declared with only `declare`, without `@validate()` and without an initial value, is no longer updated when the whole form is sent by the browser. Give it an initial value or add `@validate()`.
