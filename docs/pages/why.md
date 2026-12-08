---
description: Why AdonisJS needed its own Livewire, and what the server-driven component model gets right.
---

# Why AdonisJS Livewire

Building products on Laravel keeps getting easier, and Livewire is a large part of why. This page explains what that model gets right, and why AdonisJS deserved its own.

## The distance between a click and its answer

I ship applications with Inertia, the adapter the AdonisJS team maintains, and it works. But even with mature Vue and React bindings, understanding what a click commits is harder than it should be. You add an API route, add a controller method, reach into a business rule, then thread the response back into component state. One button's behaviour ends up spread across four files, and you hold the whole path in your head to change any part of it.

## Logic that stays in one place

The first time I reached for Livewire in Laravel it was slow, and I kept using it anyway, because I could read it. State, transitions, and computed values sat in the component class. Nothing about a button was hidden in a route file.

That is the trade I wanted in AdonisJS. You change server code, and you almost never write client JavaScript. Alpine covers what genuinely belongs in the browser, with a few attributes instead of a store, a fetch call, and a loading flag you maintain by hand.

```ts
import { Component, url, computed } from 'adonisjs-livewire'
import Post from '#models/post'

export default class SearchPosts extends Component {
  // Kept in the query string, so a search survives a refresh or a shared link
  @url()
  query: string = ''

  @computed()
  async results() {
    return Post.query().whereILike('title', `%${this.query}%`).exec()
  }

  async render() {
    return this.view.render('livewire/search_posts')
  }
}
```

The input binds straight to `query`, the list reads `results`, and there is no route, no controller, and no client state to keep in sync.

```edge
<div>
  <input type="text" wire:model.live="query" />

  @each(post in results)
    <p>{{ post.title }}</p>
  @end
</div>
```

## Livewire 3 removed the last objection

Speed stopped being the price of admission. What arrived with it mattered more. Entire pages became components, `@renderless` components could carry logic with no markup of their own, and islands could load in isolation and decide for themselves whether they mutate the parent at all.

At that point the open question was no longer whether the model was good. It was why AdonisJS did not have it.

## Building it for AdonisJS

Georges KABBOUCHI had already published a Livewire prototype for AdonisJS, which proved the idea fit Edge and the AdonisJS request lifecycle. I started from there and kept building.

`adonisjs-livewire` is now on its first stable release, carrying the feature set you expect from Laravel's Livewire: component state and hydration, actions, forms and validation, computed properties, events, islands, lazy loading, loading states, file uploads, pagination, and the full `wire:` directive surface.

Start with the [Quickstart](/quickstart) if you want to see it running, or [Components](/components) for how state and actions fit together.

## Credits

This package exists because other people did the hard thinking first.

- [Georges KABBOUCHI](https://github.com/KABBOUCHI) for the original AdonisJS Livewire prototype, and for `edge-tags`, which this project still builds on.
- [Caleb Porzio](https://github.com/calebporzio) for Livewire and Alpine.js. The model, the naming, and most of the good ideas here are his.
