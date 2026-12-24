# @locked

`@locked()` prevents a property from being modified from the client side, protecting sensitive data — like model IDs — from tampering by users.

## Basic usage

Apply `@locked()` to any public property that should never change from the frontend:

```ts
import { Component, locked } from 'adonisjs-livewire'
import Post from '#models/post'

export default class ShowPost extends Component {
  @locked()
  postId!: number

  async mount({ postId }: { postId: number }) {
    this.postId = postId
  }

  async delete() {
    const post = await Post.find(this.postId)
    await post?.delete()

    return this.redirect('/posts')
  }
}
```

If a user tries to modify a locked property through browser DevTools or by tampering with the request payload, Livewire throws `CannotUpdateLockedPropertyException` and blocks the update before it's applied.

> [!info]
> Properties decorated with `@locked()` can still be changed freely from your component's own TypeScript code. The lock only blocks tampering coming from the client. Be careful not to feed untrusted user input into a locked property from inside your own methods.

## When to use it

Reach for `@locked()` when you need to:

- Store model IDs that should never be changed by the user
- Preserve authorization-sensitive data across the component's lifecycle
- Protect any public property that acts as a security boundary

## How it works

`@locked()` (`packages/livewire/src/decorators/index.ts`) registers a `Locked` decorator (`packages/livewire/src/features/support_locked_properties/locked.ts`) on the property. On every incoming update, it checks the property name being written against the locked name — including "deep" paths like `postId.nested.key` — and throws `CannotUpdateLockedPropertyException` (`Cannot update locked property: [postId]`) whenever they match. Updates to any other property, even one with a similar name (`count` vs `count2`), pass through untouched.

The same check covers file uploads and the `WithPagination` methods. A lock also applies to subclasses of the component that declares it, and it can be used on the fields of a [Form Object](forms).

## Why not just use a private property?

You might wonder why you can't just keep sensitive data in a private property instead.

Livewire only persists **public** properties between requests. A private property works fine for a static, hard-coded value, but any data that needs to live across requests has to be a public property to survive the dehydrate/hydrate cycle.

That's exactly where `@locked()` earns its place: it gives you the persistence of a public property together with protection against client-side tampering.

## Couldn't Livewire do this automatically?

In an ideal world, Livewire would lock properties by default and only allow modification when `wire:model` is bound to that property.

Unfortunately, that would require Livewire to parse every Edge template to figure out whether a property is written to by `wire:model` or a similar directive. Beyond the technical and performance overhead that would add, it would still be impossible to detect a property being mutated by Alpine.js or any other custom client-side JavaScript.

So Livewire keeps public properties freely mutable by default, and gives you `@locked()` to lock down the ones that need it.

---

Official equivalent page (Livewire 4.x): [@locked](https://livewire.laravel.com/docs/4.x/attribute-locked)
