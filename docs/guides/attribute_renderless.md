# @renderless

The `@renderless()` decorator skips the rendering phase of the component lifecycle when an action is called, improving performance for actions that don't modify anything the view depends on.

## Basic usage

Apply `@renderless()` to any action method that doesn't need to re-render the component:

```ts
import { Component, renderless } from 'adonisjs-livewire'
import Post from '#models/post'

export default class ShowPost extends Component {
  declare post: Post

  async mount({ post }: { post: Post }) {
    this.post = post
  }

  @renderless()
  async incrementViewCount() {
    await this.post.incrementViewCount()
  }

  async render() {
    return this.view.render('livewire/post/show')
  }
}
```

```edge
<div>
  <h1>{{ post.title }}</h1>
  <p>{{ post.content }}</p>

  <div wire:intersect="incrementViewCount"></div>
</div>
```

The example above uses [`wire:intersect`](wire-intersect) to call `incrementViewCount()` when the user scrolls to the element. Since `@renderless()` is applied, the view count is logged but the template doesn't re-render — no part of the page is affected.

## When to use

Use `@renderless()` when an action:

- Only performs backend operations (logging, analytics, tracking)
- Doesn't modify any properties that affect the rendered view
- Needs to run frequently without causing unnecessary re-renders

Common use cases include:

- Tracking user interactions (clicks, scrolls, time on page)
- Sending analytics events
- Updating counters or metrics
- Performing background operations

## Using skipRender()

If you need to conditionally skip rendering or prefer not to use decorators, you can call `skipRender()` directly in your action:

```ts
export default class ShowPost extends Component {
  declare post: Post

  async incrementViewCount() {
    await this.post.incrementViewCount()

    this.skipRender()
  }
}
```

`@renderless()` is implemented as a decorator that calls this exact same method — see `packages/livewire/src/features/support_renderless/renderless.ts`, which delegates to `component.skipRender()` under the hood.

## Using the .renderless modifier

You can also skip rendering directly from the element using the [`.renderless`](wire-click#wireclickrenderless) modifier:

```edge
<button type="button" wire:click.renderless="incrementViewCount">
  Track View
</button>
```

This approach is useful for one-off cases where you don't want to add a decorator to the method.
