# Security

It's important to make sure your Livewire apps are secure and don't expose any application vulnerabilities. Livewire has internal security features to handle many cases, however, there are times when it's up to your application code to keep your components secure.

## Authorizing action parameters

Any parameters passed to Livewire actions are mutable on the client and should be treated as un-trusted user input. The most common security pitfall in Livewire apps is failing to validate and authorize action calls before persisting changes.

Take this insecure `ShowPost` component:

```ts
import { Component } from 'adonisjs-livewire'
import Post from '#models/post'

export default class ShowPost extends Component {
  async delete(id: number) {
    // INSECURE!
    const post = await Post.find(id)
    await post?.delete()
  }
}
```

```edge
<button wire:click="delete({{ post.id }})">Delete Post</button>
```

Because `wire:click="delete(...)"` is just an HTML attribute, a malicious user can open their browser's devtools and change the argument to any post ID, deleting posts they have no right to touch.

To fix this, authorize the action before performing it. If you're using [`@adonisjs/bouncer`](https://docs.adonisjs.com/guides/digging-deeper/bouncer), define a policy:

```ts
// app/policies/post_policy.ts
import User from '#models/user'
import Post from '#models/post'
import { BasePolicy } from '@adonisjs/bouncer'

export default class PostPolicy extends BasePolicy {
  delete(user: User, post: Post) {
    return user.id === post.userId
  }
}
```

Then check it at the top of the action, before touching the database:

```ts
async delete(id: number) {
  const post = await Post.find(id)
  if (!post) return

  // If the user doesn't own the post, this throws and the
  // request is rejected before the delete ever runs...
  await bouncer.authorize('delete', post)

  await post.delete()
}
```

If you don't use Bouncer, a plain manual check works just as well — the important part is that the check happens inside the action itself, not just by hiding the button in the template.

## Authorizing public properties

Similar to action parameters, public properties on a Livewire component should be treated as un-trusted input from the user.

Take this insecure `ShowPost` component:

```ts
import { Component } from 'adonisjs-livewire'
import Post from '#models/post'

export default class ShowPost extends Component {
  postId!: number

  async mount({ postId }: { postId: number }) {
    this.postId = postId
  }

  async delete() {
    // INSECURE!
    const post = await Post.find(this.postId)
    await post?.delete()
  }
}
```

```edge
<button wire:click="delete">Delete Post</button>
```

Even though nothing in this template lets the user change `postId`, a malicious user could inject a rogue element into the page (or intercept the request) to bind that property directly:

```edge
<input type="text" wire:model="postId">
```

This would let them set `postId` to any value before calling `delete`, and delete a post that isn't theirs.

There are a few ways to protect against this.

### Using model properties

When hydrating public properties, some synthesizers protect the underlying value more strongly than plain values like strings and numbers. Storing the entire model as a property — instead of just its ID — means there's no primitive ID field on the wire for a user to tamper with in the first place:

```ts
import { Component } from 'adonisjs-livewire'
import Post from '#models/post'

export default class ShowPost extends Component {
  post!: Post

  async mount({ postId }: { postId: number }) {
    this.post = await Post.findOrFail(postId)
  }

  async delete() {
    await this.post.delete()
  }
}
```

```edge
<button wire:click="delete">Delete Post</button>
```

### Locking the property

Another way to prevent a property from being set to an unwanted value is the [`@locked()`](attribute-locked) decorator. Apply it to `postId` and any attempt to write to it from the client throws a `CannotUpdateLockedPropertyException` before the update is ever applied:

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
  }
}
```

> [!info]
> Properties decorated with `@locked()` can still be changed freely from your own TypeScript code. The lock only blocks tampering coming from the client — you still need to make sure you never assign untrusted user input to a locked property from inside your own methods. See [`@locked`](attribute-locked) for the full behavior.

### Authorizing the property

If using a model property isn't a good fit for your case, you can fall back to authorizing manually inside the `delete` action itself:

```ts
async delete() {
  const post = await Post.find(this.postId)
  if (!post) return

  await bouncer.authorize('delete', post)

  await post.delete()
}
```

```edge
<button wire:click="delete">Delete Post</button>
```

Now, even though a malicious user can still freely tamper with `postId`, calling `delete` will reject the request unless the user actually owns the post being pointed at.

## Middleware

When a Livewire component is rendered on a route protected by middleware, for example:

```ts
// start/routes.ts
router
  .get('/posts/:id/edit', [UpdatePostController, 'show'])
  .use(middleware.can(['update', 'post']))
```

Livewire re-runs that same route's middleware on every subsequent update request for the component — not just on the initial page load. This is what keeps components on protected routes protected even after the request leaves the original page.

This matters in exactly the scenario you'd expect: a user loads the edit page while they're still authorized, their permissions are revoked (or their session expires) a few seconds later, and only then do they submit an update. Without persistent middleware, that update would go through, because Livewire's update endpoint (`POST /livewire/update`) isn't the route the permission check was attached to — it's a single shared endpoint that every component on every page talks to.

Under the hood, every component snapshot stores the URL of the page it was mounted on (`memo.path`, set from `ctx.request.url()` — see [Hydration](hydration)). On each subsequent request, `RequestHandler.fromSnapshot()` looks that path up with `router.find(path)` and, if the route resolves, runs **all** of that route's middleware — via the route's own `middleware.runner()` — before touching the component. If any middleware in that chain writes a redirect or error response (any status `>= 300`), the Livewire request is aborted right there with an `E_HTTP_REQUEST_ABORTED` exception, and the component update never runs.

Because this walks the actual middleware stack attached to the matched route, there's no separate allow-list of middleware classes to maintain (unlike Laravel's `addPersistentMiddleware()`) — whatever protects the page on first load protects every subsequent Livewire request against that component too, automatically.

> [!warning]
> This lookup only works when `router.find(path)` can resolve the stored URL back to a route. If a component is rendered outside of a normal registered route (for example, mounted manually with no matching route pattern), no middleware can be replayed and this protection doesn't apply — make sure any component holding sensitive actions is served from a real, middleware-protected route.

## What the browser may write

Property updates come without a checksum, so Livewire refuses the ones no page would send:

- a path into something that is not an object (`name.x`, `flag.x`, `profile.toString.x`);
- an array index, or `length`, far past the end of the array. `limits.maxArrayLength` (default `10000`) is how far a list may grow this way.

The type of a whole property is not enforced: a property declared as text may still receive an object. Validate what you use.

## Snapshot checksums

Between every Livewire request, a snapshot of the component's public state is sent to the browser and returned on the next request. This snapshot is used to rebuild the component server-side without touching the database again for values that haven't changed (see [Hydration](hydration)).

Because that snapshot is a plain JSON payload sitting in the browser, it can be intercepted and edited before being sent back. To guard against that, Livewire attaches an HMAC checksum to every snapshot, computed by `Checksum.generate()` (`packages/livewire/src/checksum.ts`) over the JSON-serialized snapshot, keyed with your app's `APP_KEY`:

```ts
generate(snapshot: any) {
  const json = JSON.stringify(snapshot)
  return createHmac('sha256', this.key).update(json).digest('hex')
}
```

On the next request, `Checksum.verify()` recomputes the checksum from the incoming snapshot and compares it against the one the client sent back. If they don't match, Livewire throws a `CorruptComponentPayloadException` and the request fails outright, before any of the snapshot's data is trusted or used to rehydrate the component:

```ts
verify(snapshot: any) {
  const checksum = snapshot['checksum']
  delete snapshot['checksum']

  if (checksum !== this.generate(snapshot)) {
    throw new CorruptComponentPayloadException()
  }
}
```

This protects against a whole class of tampering: a malicious user editing the snapshot's `memo` (component name, ID, locked property flags, the mounted route's `path`) or `data` before sending it back has no way to produce a checksum that matches, since they don't have the server's `APP_KEY`.

---

Related: [`@locked`](attribute-locked), [Hydration](hydration), [Troubleshooting](troubleshooting), [CSP](csp)
