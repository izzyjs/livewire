# @isolate

By default, when multiple components on the same page update in the same tick — say, two `wire:poll`s firing together — their pending updates bundle into a single HTTP request. Bundling cuts network overhead and lets features that need cross-component coordination (like reactive props and `wire:model` bindings between parent and child) work in the first place.

`@isolate()` opts a component out of that bundling. It always sends its own request, in parallel with whatever else is happening, never waiting on — or being waited on by — sibling components.

```ts
import { Component, isolate } from 'adonisjs-livewire'

@isolate()
export default class PostStats extends Component {
  declare postId: number

  async refreshStats() {
    await Post.query().where('id', this.postId).update({ /* recalculate */ })
  }

  async render() {
    return this.view.render('livewire/post_stats')
  }
}
```

## When to use it

Reach for `@isolate()` when a component:

- runs an expensive action that shouldn't hold up sibling updates
- polls on its own independent interval (`wire:poll`)
- has event listeners that need to fire promptly, without waiting behind another component's in-flight request
- doesn't need to coordinate with other components on the page

## Example: polling components

A component that polls on its own interval is a natural fit for `@isolate()`. Without it, a slow API call in one polling component can hold up every other component's update in the same tick:

```ts
import { Component, isolate } from 'adonisjs-livewire'

@isolate()
export default class SystemStatus extends Component {
  declare status: string

  async mount() {
    this.status = await this.checkStatus()
  }

  async checkStatus() {
    // an external API call that can be slow
    return 'ok'
  }

  async render() {
    return this.view.render('livewire/system_status')
  }
}
```

```edge
<div wire:poll.5s>
  Status: {{ status }}
</div>
```

Because the component is isolated, its 5-second poll fires its own request every time, without waiting on — or blocking — any other component on the page.

## Lazy components are isolated by default

Components using `@lazy()` or `@defer()` are isolated by default: their load request never bundles with other components' updates. Pass `false` as the first argument to opt back into bundling:

```ts
import { Component, lazy } from 'adonisjs-livewire'

@lazy(false)
export default class PostStats extends Component {
  // ...
}
```

## The trade-off

Isolating a component means it can no longer coordinate with siblings in the same request cycle — features like [reactive props](attribute-reactive) and `wire:model` bindings between parent and child rely on that shared request to sync state. An isolated component still works fine standalone; it just can't participate in that cross-component collaboration. It also means more total HTTP requests on a busy page, since this component's updates never batch with anyone else's.
