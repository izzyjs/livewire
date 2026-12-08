# Nesting

Livewire components support nesting — one component's template can render other components inside it. Nesting works a bit differently than in other component-based frameworks, so it's worth understanding the specific implications and rules involved.

> **Make sure you understand hydration first.** Before learning more about nesting, it helps to fully understand how components are hydrated between requests. See [Hydration](hydration).

## Every Component Is Independent

In **adonisjs-livewire**, every component on a page tracks its state and updates independently of other components.

For example, imagine a `Posts` component that renders a list of `ShowPost` child components:

```ts
// app/livewire/posts.ts
import { Component } from 'adonisjs-livewire'
import Post from '#models/post'

export default class Posts extends Component {
  postLimit = 2

  async render() {
    const posts = await Post.query().limit(this.postLimit)

    return this.view.renderRaw(
      `
      <div>
        Post Limit: <input type="number" wire:model.live="postLimit">

        @each(post in posts)
          <livewire:show-post :key="post.id" :post="post" />
        @end
      </div>
    `,
      { posts }
    )
  }
}
```

```ts
// app/livewire/show_post.ts
import { Component } from 'adonisjs-livewire'
import type Post from '#models/post'

export default class ShowPost extends Component {
  declare post: Post

  async render() {
    return this.view.renderRaw(`
      <div>
        <h1>{{ post.title }}</h1>
        <p>{{ post.content }}</p>
        <button type="button" wire:click="$refresh">Refresh post</button>
      </div>
    `)
  }
}
```

Rendered on initial page load, this outputs something like:

```html
<div wire:id="123" wire:snapshot="...">
  Post Limit: <input type="number" wire:model.live="postLimit" />

  <div wire:id="456" wire:snapshot="...">
    <h1>The first post</h1>
    <p>Post content</p>
    <button type="button" wire:click="$refresh">Refresh post</button>
  </div>

  <div wire:id="789" wire:snapshot="...">
    <h1>The second post</h1>
    <p>Post content</p>
    <button type="button" wire:click="$refresh">Refresh post</button>
  </div>
</div>
```

### Updating A Child

Clicking "Refresh post" on one of the `show-post` children sends only that component's own data to the server:

```js
{
  snapshot: { memo: { name: 'show-post', id: '456' }, data: { /* ... */ } },
  calls: [{ method: '$refresh', params: [] }],
}
```

And the server responds with only that component's re-rendered HTML:

```html
<div wire:id="456">
  <h1>The first post</h1>
  <p>Post content</p>
  <button type="button" wire:click="$refresh">Refresh post</button>
</div>
```

The important thing to note here: when an update is triggered on a child component, only that component's data is sent to the server, and only that component re-renders — `Posts` and every other `ShowPost` on the page are untouched.

### Updating The Parent

As a reminder, here's `Posts`'s template again:

```edge
<div>
  Post Limit: <input type="number" wire:model.live="postLimit">

  @each(post in posts)
    <livewire:show-post :key="post.id" :post="post" />
  @end
</div>
```

If a user changes "Post Limit" from `2` to `1`, the update is triggered solely on the parent:

```js
{
  updates: { postLimit: 1 },
  snapshot: { memo: { name: 'posts', id: '123' }, data: { postLimit: 2 /* ... */ } },
  calls: [],
}
```

The server re-renders `Posts`, but represents each `ShowPost` child as an empty placeholder instead of fully re-rendering it:

```html
<div wire:id="123">
  Post Limit: <input type="number" wire:model.live="postLimit" />

  <div wire:id="456"></div>
</div>
```

On the client, this placeholder — a `wire:id` with no `wire:snapshot` — gets swapped for the child's own already-existing DOM before the morph runs, instead of being rendered fresh. The final DOM ends up:

```html
<div wire:id="123">
  Post Limit: <input type="number" wire:model.live="postLimit" />

  <div wire:id="456">
    <h1>The first post</h1>
    <p>Post content</p>
    <button type="button" wire:click="$refresh">Refresh post</button>
  </div>
</div>
```

The child is not re-rendered — its own state, and any pending UI (unsaved input, in-flight animations, focus), survive the parent's update untouched.

> This swap only happens when the child has a stable `:key`/`wire:key` matching what the parent rendered last time (see [Nesting Components](nesting)) — without one, the server has no way to tell "this is the same child instance as before," and the child mounts fresh every time the parent re-renders.

## Performance Implications

This independent component architecture has both upsides and downsides.

The upside: expensive parts of your application can be isolated. A slow database query, for example, can be quarantined to its own independent component, and its performance overhead won't affect the rest of the page.

The downside: because components are entirely separate, inter-component communication and dependencies become harder. If a property is passed down from `Posts` to `ShowPost`, it isn't "reactive" — because each component is independent, if a request to the parent changes the value of a property being passed into `ShowPost`, it doesn't update inside `ShowPost`.

Three dedicated APIs cover these scenarios:

- [`@reactive()`](attribute-reactive): reactive properties
- `wire:model="$parent.prop"`: binding a child's input to a property on the parent (see [Nesting Components](nesting))
- `$wire.$parent`: directly accessing the parent from the child (Alpine-only; there's no server-side `getParent()`, see [Events](events))

## See Also

- [Nesting Components](nesting): `<livewire:x>` tag syntax, `wire:key`, `$parent` binding, and slots
- [Hydration](hydration): the memo/effects dehydrate-hydrate cycle behind snapshots
