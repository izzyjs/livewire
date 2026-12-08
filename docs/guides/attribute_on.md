# @on

The `@on()` decorator allows a component method to listen for an event and run automatically whenever that event is dispatched.

## Basic usage

```ts
import { Component } from 'adonisjs-livewire'
import { on } from 'adonisjs-livewire/decorators'

export default class Dashboard extends Component {
  @on('post-created')
  updatePostList(title: string) {
    // React to the "post-created" event...
  }
}
```

When another component dispatches the `post-created` event, the `updatePostList()` method will be called automatically.

## Dispatching events

```ts
import { Component } from 'adonisjs-livewire'

export default class CreatePost extends Component {
  title = ''

  async save() {
    // Save the post...

    this.dispatch('post-created', { title: this.title })
  }
}
```

The `post-created` event will trigger any method decorated with `@on('post-created')`.

## Passing data to listeners

Events can pass data as the second argument to `dispatch()`, and that payload is delivered as the listener method's first parameter:

```ts
this.dispatch('post-updated', { id: post.id, title: post.title })
```

```ts
@on('post-updated')
handlePostUpdate(payload: { id: number; title: string }) {
  // Use payload.id and payload.title...
}
```

## Omitting the event name

If you call `@on()` without an argument, the method name itself is used as the event name:

```ts
@on()
onUserDeleted(data: { id: number }) {
  // Listens for the "onUserDeleted" event
}
```

## Multiple event listeners

Because `@on()` is a regular decorator, you can stack it on the same method to have it respond to more than one event:

```ts
@on('post-created')
@on('post-updated')
@on('post-deleted')
refreshStats() {
  // Runs whenever any of the three events is dispatched
}
```

## Alternative: `getListeners()`

Instead of (or alongside) `@on()`, you can override `getListeners()` on your component to map event names to handler method names:

```ts
import { Component } from 'adonisjs-livewire'

export default class NotificationBadge extends Component {
  unreadCount = 0

  getListeners() {
    return {
      'notification-received': 'incrementUnread',
      'notifications-cleared': 'resetUnread',
    }
  }

  incrementUnread(payload: any) {
    this.unreadCount++
  }

  resetUnread() {
    this.unreadCount = 0
  }
}
```

## Listening in client-side JavaScript

Events dispatched from a component also reach plain JavaScript and Alpine.js, so `@on()` is not the only way to react to them:

```html
<div x-data @user-created.window="console.log('User created:', $event.detail)">
  User Manager
</div>
```

```js
$wire.on('user-created', (data) => {
  console.log('New user created:', data)
})
```

## Alternative: listening in the template

You can also listen for a child component's events directly from a template with `@`-bindings, without touching the child at all:

```edge
<livewire:post.edit @saved="refresh" />
```

This listens for the `saved` event dispatched by the `post.edit` child component and refreshes the parent when it fires.

## When to use `@on()`

Reach for `@on()` when:

- One component needs to react to an action performed in another component
- You're building loosely coupled components that communicate purely through events
- You want a component to react to a browser-dispatched `CustomEvent`
- You need a component to refresh itself when something external changes

## Example: real-time notification counter

```ts
import { Component } from 'adonisjs-livewire'
import { on } from 'adonisjs-livewire/decorators'

export default class NotificationBell extends Component {
  unreadCount = 0

  async mount() {
    this.unreadCount = await this.countUnread()
  }

  @on('notification-sent')
  incrementCount() {
    this.unreadCount++
  }

  @on('notifications-read')
  resetCount() {
    this.unreadCount = 0
  }

  private async countUnread() {
    // Fetch the unread count...
    return 0
  }
}
```

Any other component in the page can bump the bell without knowing it exists:

```ts
this.dispatch('notification-sent')
```

## Learn more

For dispatching to specific components with `to`, restricting an event to the current component with `self`, and parent/child event patterns, see [Events](events).

## Reference

| Parameter | Type                  | Default     | Description                         |
| --------- | --------------------- | ----------- | ----------------------------------- |
| `name`    | `string \| undefined` | method name | The name of the event to listen for |

Dynamic placeholders are supported in event names using `{property}` or nested `{model.property}` syntax (e.g. `@on('post-updated.{post.id}')`), evaluated against component properties during mount.
