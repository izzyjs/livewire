# @computed

`@computed()` turns an async method into a memoized, template-accessible derived value: the method runs at most once per request, and its result is cached for every subsequent read during that same request.

`@computed()` values are exposed as lazy thenables. Edge awaits them when a template expression reads them, so unused values (including values inside false branches and untouched lazy islands) do not run. The first read still runs at most once per request and remains memoized.

## Basic usage

Decorate an async method with `@computed()`:

```ts
import { Component, computed } from 'adonisjs-livewire'

export default class UserShow extends Component {
  userId!: number

  @computed()
  async user() {
    return User.find(this.userId)
  }

  async follow() {
    const currentUser = this.ctx.auth.user!
    await currentUser.related('following').attach([await (await this.user())?.id])
  }
}
```

```edge
<div>
  <h1>{{ user.name }}</h1>
  <span>{{ user.email }}</span>

  <button wire:click="follow">Follow</button>
</div>
```

The decorator shares the resolved value with the view under the method's name, so the template reads `user` directly — no `this.` prefix and no parentheses. The first time `user` is read during a request, `user()` runs; every later read during that same request reuses the cached result.

## Performance advantage

Because the value is cached for the whole request, reading a computed property multiple times only pays for the underlying work once:

```ts
export default class PostIndex extends Component {
  @computed()
  async posts() {
    return this.ctx.auth.user!.related('posts').query() // Only queries once per request
  }
}
```

This lets you reference the same computed property from several places — the template, other methods, `mount()` — without worrying about redundant queries.

## Busting the cache

If the underlying data changes mid-request, call `clearCache()` on the decorator instance to force the next read to recompute. In practice this is rarely needed directly, since the cache only lives for the duration of a single request — but the mechanism exists for cases where a computed value is read, the data changes, then it needs to be read again correctly within the same request:

```ts
import { Decorator } from 'adonisjs-livewire'
import Computed from 'adonisjs-livewire/features/support_computed/computed'

export default class PostIndex extends Component {
  @computed()
  async posts() {
    return this.ctx.auth.user!.related('posts').query()
  }

  async createPost(data: { title: string }) {
    await this.ctx.auth.user!.related('posts').create(data)

    const decorator = this.getDecorators().find(
      (d): d is Computed => d instanceof Computed && d.method === 'posts'
    )
    decorator?.clearCache()
  }
}
```

After `createPost` runs, clearing the cache means the next read of `posts` re-runs the query and picks up the new row instead of returning the stale cached list.

## Renaming the exposed property

By default the property shared with the view uses the method's own name. Pass a custom name as the first argument to expose it under a different key:

```ts
export default class Cart extends Component {
  items: { price: number }[] = []

  @computed('cartTotal')
  async calculateTotal() {
    return this.items.reduce((sum, item) => sum + item.price, 0)
  }
}
```

```edge
<p>Total: ${{ cartTotal }}</p>
```

## When to use

Computed properties are especially useful when:

- **Conditionally accessing expensive data**: a value only referenced inside a false `@if` branch or an untouched lazy island never runs; Edge only awaits it when the template actually reaches that point.
- **Reading the same derived value from multiple places**: the template, `mount()`, and action methods can all read it without triggering repeat work.
- **Deriving values from other properties**: keeping the derivation next to the properties it depends on, instead of recomputing it inline everywhere it's needed.

## Limitations

> ⚠️ **Cannot be called as an action.** A method decorated with `@computed()` cannot be invoked directly from `wire:click` or another client-triggered action binding. Doing so throws a `CannotCallComputedDirectlyException`:
>
> ```edge
> {{-- ❌ Invalid: fullName is a computed method, not an action --}}
> <button wire:click="fullName">Click Me</button>
> ```

By default the value is cached for the current request only. Pass `persist: true` to keep it across requests for the same component instance, or `cache: true` to share it across every instance through `@adonisjs/cache` (with optional `key` and `seconds`). See [Computed Properties](/computed-properties#component-level-persistence-persist-true) for the details.

## Reference

```ts
interface ComputedOptions {
  name?: string
  persist?: boolean
  cache?: boolean | string
  key?: string
  seconds?: number
}

function computed(nameOrOptions?: string | ComputedOptions, options?: ComputedOptions): PropertyDecorator
```

| Parameter | Type     | Default          | Description                                                          |
| :-------- | :------- | :--------------- | :--------------------------------------------------------------------- |
| `name`    | `string` | the method's name | Key used to share the resolved value with the Edge view/template.    |

## Learn more

See [Computed Properties](computed-properties) for a broader walkthrough, and [Actions](actions) for how the action/request cycle this cache is scoped to actually works.
