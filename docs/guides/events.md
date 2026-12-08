# Events

**adonisjs-livewire** provides an event system allowing components to communicate with each other across the page — even components that aren't directly nested inside one another.

## Dispatching Events

Dispatch events from component methods using `this.dispatch()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class CreateUser extends Component {
  async save() {
    // Save user logic...

    // Dispatch event to all listeners on page
    this.dispatch('user-created', { id: 1, name: 'Alice' })
  }
}
```

### Event Payload

Pass event payloads as key-value objects in the second argument of `dispatch()`:

```ts
this.dispatch('post-published', {
  id: 42,
  title: 'My First Post',
})
```

### Scoped Dispatching

The `this.dispatch()` method accepts optional arguments to target specific components or restrict event dispatching to the current component:

```ts
// 1. Global dispatch (notifies all listening components)
this.dispatch('user-updated', { userId: 42 })

// 2. Targeted dispatch (notifies only components registered as 'user-dashboard')
this.dispatch('user-updated', { userId: 42 }, 'user-dashboard')

// 3. Self dispatch (notifies only the current component instance)
this.dispatch('user-updated', { userId: 42 }, undefined, true)
```

> Note: Separate `dispatchSelf()` or `dispatchTo()` helper methods do not exist server-side. Use the `to` and `self` parameters of `this.dispatch(name, params, to, self)`.

## Listening for Events

Components can register event listeners using either the `@on()` decorator or by overriding the `getListeners()` method.

### Using the `@on()` Decorator

Decorate method handlers with `@on('event-name')`:

```ts
import { Component } from 'adonisjs-livewire'
import { on } from 'adonisjs-livewire/decorators'

export default class UserList extends Component {
  users: any[] = []

  @on('user-created')
  handleUserCreated(user: any) {
    this.users.push(user)
  }

  @on()
  onUserDeleted(data: { id: number }) {
    // Omitting event name uses the method name as the event name ("onUserDeleted")
    this.users = this.users.filter((u) => u.id !== data.id)
  }
}
```

### Using `getListeners()`

Alternatively, override `getListeners()` on your component class to return an object mapping event names to handler method names:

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

### Listening for Dynamic Event Names

Because `getListeners()` is a regular instance method, its return value can reference the component's own properties — which is how you build a listener name at runtime (for example, scoping a listener to a specific model ID):

```ts
import { Component } from 'adonisjs-livewire'

export default class ShowPost extends Component {
  postId!: number

  getListeners() {
    return {
      [`post-updated.${this.postId}`]: 'handlePostUpdated',
    }
  }

  handlePostUpdated(payload: any) {
    // ...
  }
}

// Elsewhere, another component dispatches to that same dynamic name:
this.dispatch(`post-updated.${post.id}`, { title: post.title })
```

Dynamic placeholders in `@on()` are evaluated during component boot against component state:

```ts
class PostShow extends Component {
  post = { id: 42, title: 'My Post' }

  @on('post-updated.{post.id}')
  handlePostUpdated(payload: { title: string }) {
    this.post.title = payload.title
  }
}
```

### Listening for Events from Specific Child Components

A parent can listen for an event dispatched by one specific child by putting the listener on the child's tag. The handler runs on the parent:

```edge
<livewire:edit-post :post="post" @saved="$refresh" />
<livewire:edit-post :post="post" @saved="postSaved" />
```

The child dispatches the event as usual:

```ts
async save() {
  // ...
  this.dispatch('saved')
}
```

Only events from that child trigger the handler, so two children dispatching `saved` do not interfere with each other.

## Using JavaScript to Interact with Events

### Listening for Events Inside Component Scripts

Inside a `@script` block, `this` is bound to the component's `$wire` object, so you can call `this.$on()` to listen for events scoped to that component's root element:

```edge
@script
  this.$on('post-created', (post) => {
    console.log('New post:', post)
  })
@end
```

### Dispatching Events from Component Scripts

Use `this.$dispatch()` to trigger events, or `this.$dispatchSelf()` to restrict the event to the current component instance without it bubbling to ancestors:

```edge
@script
  this.$dispatch('post-created', { id: 1, title: 'Hello World' })

  this.$dispatchSelf('post-created', { id: 1, title: 'Hello World' })
@end
```

### Listening for Livewire Events from Global JavaScript

Use `Livewire.on()` from any script on the page to listen for a dispatched event globally. It returns a `cleanup` function you can call to remove the listener:

```html
<script>
  document.addEventListener('livewire:init', () => {
    let cleanup = Livewire.on('post-created', (post) => {
      console.log(post.title)
    })

    // Later, if needed:
    // cleanup()
  })
</script>
```

## Events in Alpine

Because the client-side runtime is Alpine.js under the hood, Livewire events are plain DOM `CustomEvent`s and can be listened to and dispatched using standard Alpine directives.

### Listening for Livewire Events in Alpine

Use `x-on:event-name` (or the `@event-name` shorthand) with the `.window` modifier to catch events dispatched anywhere on the page, and read the payload from `$event.detail`:

```html
<div x-data x-on:post-created.window="console.log($event.detail)">
  ...
</div>
```

### Dispatching Livewire Events from Alpine

Use Alpine's `$dispatch()` magic to fire a Livewire event, passing the payload as the second argument:

```html
<button x-data @click="$dispatch('post-created', { id: 1, title: 'Hello World' })">
  Create post
</button>
```

## Dispatching Directly to Another Component

Pass a component name as the third argument of `this.dispatch()` to restrict delivery to components registered under that name:

```ts
this.dispatch('post-created', { id: 1, title: 'Hello World' }, 'post-list')
```

## Dispatching a Component Event to Itself

Pass `true` as the fourth argument of `this.dispatch()` to restrict the event to the dispatching component instance only, without it bubbling to any parent listeners:

```ts
this.dispatch('post-created', { id: 1, title: 'Hello World' }, undefined, true)
```

## Dispatching Events from Edge Templates

Trigger events directly from Alpine expressions inside your component's Edge template, for example on a click handler:

```edge
<button x-data @click="$dispatch('post-created', { id: 1, title: 'Hello World' })">
  Create post
</button>
```

`$dispatchTo()` is also available for dispatching a JavaScript-side event straight to a named component:

```edge
<button x-data @click="$dispatchTo('post-list', 'post-created', { id: 1 })">
  Create post
</button>
```

## Testing Dispatched Events

Use `dispatch()` on the test object to simulate an incoming event, and `assertDispatched()` / `assertNotDispatched()` / `assertDispatchedTo()` to assert on events your component fired:

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'
import CreateUser from '#app/livewire/create_user'
import UserList from '#app/livewire/user_list'

test.group('Events', () => {
  test('save dispatches a user-created event', async () => {
    await Livewire.test(CreateUser)
      .call('save')
      .assertDispatched('user-created')
      .assertDispatched('user-created', { id: 1, name: 'Alice' })
      .assertDispatched('user-created', (_name, params) => params.name === 'Alice')
      .assertNotDispatched('user-deleted')
  })

  test('dispatch can be scoped to a target component', async () => {
    await Livewire.test(CreateUser)
      .call('save')
      .assertDispatchedTo('user-dashboard', 'user-updated')
  })
})
```

### Testing Event Listeners

Call `.dispatch()` on the test instance to simulate an event being received, then assert the component reacted to it:

```ts
await Livewire.test(UserList)
  .dispatch('user-created', { id: 1, name: 'Alice' })
  .assertSee('Alice')
```

## Real-Time Events Using Laravel Echo

The vendored client bundle ships with the same `echo:`/`echo-private:`/`echo-presence:` listener syntax as upstream Livewire, driven entirely on the client by [Laravel Echo](https://laravel.com/docs/broadcasting) (`window.Echo`):

```ts
import { Component } from 'adonisjs-livewire'
import { on } from 'adonisjs-livewire/decorators'

export default class OrderTracker extends Component {
  @on('echo:orders,OrderShipped')
  handleShipped(event: any) {
    // ...
  }
}
```

For a channel name that depends on component state, use `getListeners()` instead of the decorator:

```ts
getListeners() {
  return {
    [`echo:orders.${this.orderId},OrderShipped`]: 'handleShipped',
  }
}
```

Private and presence channels use the same prefixes as upstream Livewire:

```ts
getListeners() {
  return {
    [`echo-private:orders.${this.orderId},OrderShipped`]: 'handleShipped',
    [`echo-presence:orders.${this.orderId},here`]: 'handleHere',
    [`echo-presence:orders.${this.orderId},joining`]: 'handleJoining',
    [`echo-presence:orders.${this.orderId},leaving`]: 'handleLeaving',
  }
}
```

> ⚠️ Not yet implemented: adonisjs-livewire does not ship a server-side broadcasting layer or a `broadcastAs()` equivalent — the `echo:`/`echo-private:`/`echo-presence:` handling above is purely client-side plumbing inherited from the vendored Livewire JS bundle (`packages/livewire/assets/livewire.js`). It only does anything once your app loads its own `window.Echo` instance wired up to a real broadcaster (Pusher, Reverb, a Socket.IO bridge, etc.) — this package does not provide or configure that broadcaster for you.

## Parent-Child Communication

Component trees communicate using event dispatching and listeners:

1. **Child to Parent**: A child component dispatches an event using `this.dispatch('child-updated')`. The parent component listens for the event using `@on('child-updated')`.
2. **Parent to Child**: A parent component dispatches a targeted event to a child using `this.dispatch('refresh-child', {}, 'child-component-name')`.

> Client-Side Note: `$wire.$parent` exists **only on the client side** in Alpine.js. A server-side `getParent()` method is not provided on the `Component` class.

## Listening in Client-Side JavaScript

Listen for Livewire events in client-side JavaScript or Alpine.js components:

```html
<div 
  x-data 
  @user-created.window="console.log('User created:', $event.detail)"
>
  User Manager
</div>
```

Or using Alpine `$wire`:

```js
$wire.on('user-created', (data) => {
  console.log('New user created:', data)
})
```
