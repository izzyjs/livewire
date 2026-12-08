# @async

`@async()` lets an action execute in parallel without queuing, running immediately even when other requests are processing.

## Basic usage

By default, every `wire:click` (and other `wire:*` action) request is queued: if a component fires a second action while the first one's request is still in-flight, the browser waits for the first to finish before sending the second — keeping every request building on a consistent snapshot of the component's state. `@async()` opts a specific action out of that queue:

```ts
import { Component, async } from 'adonisjs-livewire'

export default class PostShow extends Component {
  declare post: Post

  @async()
  logActivity() {
    Activity.log('post-viewed', this.post)
  }

  async render() {
    return this.view.render('livewire/post/show')
  }
}
```

```edge
<div wire:intersect="logActivity">
  <!-- Logs activity asynchronously when the element enters the viewport -->
</div>
```

When `logActivity()` is called, it executes immediately without blocking other requests or being blocked by them.

## When to use

Async methods suit fire-and-forget operations where the result doesn't influence what's displayed:

- **Analytics and logging**: tracking user behavior, page views, or interactions
- **Background operations**: triggering jobs, sending notifications, or updating external services
- **JavaScript-only results**: fetching data via `await $wire.getData()` consumed purely by JavaScript

```ts
export default class ExternalLink extends Component {
  declare url: string

  @async()
  trackClick() {
    Analytics.track('external-link-clicked', {
      url: this.url,
      userId: this.ctx.auth?.user?.id,
    })
  }
}
```

```edge
<a href="{{ url }}" target="_blank" wire:click="trackClick">
  Visit External Site
</a>
```

Because tracking happens asynchronously, the user's click isn't delayed by the network request.

## When NOT to use

> ⚠️ **Async actions and state mutations don't mix.** Never use async actions if they modify component state that's reflected in your UI. Because async actions run in parallel, you can end up with unpredictable race conditions where your component's state diverges across multiple simultaneous requests.

```ts
export default class Counter extends Component {
  count = 0

  // Don't do this!
  @async()
  increment() {
    this.count++ // State mutation in an async action
  }
}
```

If a user rapidly clicks the increment button, multiple async requests fire simultaneously. Each request starts with the same initial `count` value, leading to lost updates. You might click 5 times but only see the counter increment by 1.

Only use `@async()` for actions that perform pure side effects — operations that don't change any properties that affect your component's view.

## Alternative approach

### Using the `.async` modifier

Instead of the decorator, specific action calls can use the `.async` modifier:

```edge
<button wire:click.async="logActivity">Track Event</button>
```

This is useful when you want the action to be async in some places but synchronous in others.

## Learn more

See [Actions](actions) for more on how actions, race conditions, and the request queue work in general.
