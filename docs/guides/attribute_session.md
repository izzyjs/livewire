# @session

`@session()` persists a property's value in the user's session across requests — private per-user state that doesn't belong in the URL. On mount, the property is hydrated from the session if a value is already stored; every update writes the new value back.

```ts
import { Component, session } from 'adonisjs-livewire'

export default class PostFilters extends Component {
  @session()
  declare sortBy: string

  async render() {
    return this.view.render('livewire/post_filters')
  }
}
```

## How it works

`@session()` hooks into the same two lifecycle points as `@url()`, but talks to `ctx.session` instead of the query string:

- **`mount`**: if a value already exists under the resolved key, the property is set from it before the component ever renders.
- **`update`**: whenever the decorated property changes, the new value is written back to the session under that same key.

If the request has no session (`ctx.session` is undefined — for example, session middleware isn't registered), the decorator silently no-ops instead of throwing.

## Session vs URL

`@session()` and [`@url()`](url) solve the same "remember this across requests" problem with different tradeoffs:

| | `@session()` | `@url()` |
|---|---|---|
| Where it lives | Server-side session store | Browser address bar (query string) |
| Shareable / bookmarkable | No | Yes |
| Visible in the URL | No | Yes |
| Scope | Private to the current user | Public to anyone with the link |

Reach for `@session()` when the value is a personal preference that would just clutter the URL; reach for `@url()` when a link needs to reproduce the exact same state for someone else.

## Custom key

By default the session key is `${componentName}.${propertyName}`. Pass your own:

```ts
@session('sort_preference')
declare sortBy: string
```

## Dynamic keys

The key supports `{propertyName}` placeholders, resolved against the component's own top-level properties — useful for scoping a value to something like a record ID:

```ts
export default class PostComments extends Component {
  declare postId: number

  @session('comments-sort-{postId}')
  declare sortBy: string
}
```

Each `postId` gets its own remembered sort order instead of sharing one session key across every post. Placeholder resolution is a single-level `{propertyName}` lookup against the component instance — there's no nested/dot-path access like `{author.id}`.

## When to use it

- Remembering a user's sort order, view mode, or per-page size across visits
- Keeping a search or filter selection sticky between navigations, without exposing it in a shareable link
- Protecting sensitive form input that shouldn't round-trip through the URL
- Any UI state that's personal to the current user rather than something worth bookmarking or sharing

## Example: dashboard filters

Multiple `@session()` properties can back a single filter panel — each one is hydrated independently on mount and persisted independently on update:

```ts
import { Component, session } from 'adonisjs-livewire'
import Transaction from '#models/transaction'

export default class Dashboard extends Component {
  @session()
  declare dateRange: string

  @session()
  declare category: string

  @session()
  declare sortOrder: string

  mount() {
    this.dateRange ??= 'last_30_days'
    this.category ??= 'all'
    this.sortOrder ??= 'desc'
  }

  get transactions() {
    return Transaction.query()
      .if(this.category !== 'all', (query) => query.where('category', this.category))
      .orderBy('createdAt', this.sortOrder)
  }

  async render() {
    return this.view.render('livewire/dashboard')
  }
}
```

Reopening the dashboard later restores the same date range, category, and sort order the user left it in, without any of that state ever touching the URL.

## What to store

Keep it to scalars, small arrays, and IDs — not full model instances or large collections. The session is loaded into memory on every request; stashing something heavy in it costs every subsequent request, not just this component's. If the value would be useful to share as a link, use [`@url()`](url) instead.

## Reference

| Parameter | Type | Default | Description |
|---|---|---|---|
| `key` | `string \| undefined` | `${componentName}.${propertyName}` | Session key to store the value under. Supports `{propertyName}` placeholders resolved against the component's own properties. |
