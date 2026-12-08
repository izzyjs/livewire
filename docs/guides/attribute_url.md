# @url

`@url()` stores a property's value in the URL's query string, so it can be shared, bookmarked, and restored on refresh — public, shareable state, as opposed to [`@session()`](attribute-session)'s private per-user state.

```ts
import { Component, url, computed } from 'adonisjs-livewire'
import User from '#models/user'

export default class UserSearch extends Component {
  @url()
  declare search: string

  @computed()
  async get users() {
    return User.query().where('name', 'like', `%${this.search}%`)
  }

  async render() {
    return this.view.render('livewire/user_search')
  }
}
```

```edge
<input type="text" wire:model.live="search" placeholder="Search users...">

<ul>
  @each(user in users)
    <li>{{ user.name }}</li>
  @end
</ul>
```

When the user types "bob", the address bar updates to `https://example.com/users?search=bob`. Refreshing the page, or sharing that link with someone else, reproduces the exact same search.

## How it works

`@url()` hooks into two lifecycle points on the decorated property:

- **`mount`**: reads the resolved query string key from the incoming request. If it's present, the property is set from it before the component ever renders. If the key is absent from the request entirely, the property keeps whatever value it was already initialized with.
- **`dehydrate`**: on the request that mounts the component, pushes a `url` effect describing how the client should keep this property synced to the query string (which key to use, `push` vs `replace` history, whether to always show it, and the `except` value).

The actual query-string reads and writes on subsequent interactions happen client-side, in the vendored Alpine `history` plugin: every time the property changes, the client serializes it back into the current URL under the resolved key.

## @url vs @session

`@url()` and [`@session()`](attribute-session) solve the same "remember this across requests" problem with different tradeoffs:

| | `@url()` | `@session()` |
|---|---|---|
| Where it lives | Browser address bar (query string) | Server-side session store |
| Shareable / bookmarkable | Yes | No |
| Visible in the URL | Yes | No |
| Scope | Public to anyone with the link | Private to the current user |

Reach for `@url()` when a link needs to reproduce the exact same state for someone else; reach for `@session()` when the value is a personal preference that would just clutter the URL.

## Using an alias

Pass `as` to shorten or rename the query string key, independent of the property's own name:

```ts
@url('q')
declare search: string
```

Typing in the search box now produces `?q=bob` instead of `?search=bob`.

## Excluding values

By default, Livewire only adds a query parameter once the property's value differs from what it started as — an untouched search box doesn't clutter the URL with `?search=`. `except` lets you also treat a specific value as "no different from empty," so the parameter is dropped from the URL whenever the current value serializes to the same thing:

```ts
@url(null, { except: [] })
declare tags: string[]
```

Here, as long as `tags` stays `[]`, the query string omits `tags` entirely; only a non-empty selection shows up in the URL.

## Always show in the URL

Pass `keep: true` to force the parameter to stay in the URL even when its value matches the initial/except value:

```ts
@url(null, { keep: true })
declare page: number
```

## Nullable properties

If the property should be able to hold `null` rather than falling back to an empty string, pass `nullable: true`:

```ts
@url(null, { nullable: true })
declare filter: string | null
```

Without `nullable`, a query string value that resolves to `null` (or a value that's later set back to `null`) is coerced to `''` instead — both on mount and on every subsequent update.

## Browser history

By default, changing the property replaces the current history entry (`replace`), so the back button skips over intermediate query-string states. Pass `history: true` to push a new entry on every change instead, so the back button steps back through previous values one at a time:

```ts
@url(null, { history: true })
declare search: string
```

## When to use it

- Search or filter inputs whose current state is worth sharing as a link
- Pagination (`page`, `perPage`)
- Any state a bookmark or a "share this view" button should be able to restore
- State that should survive a page refresh without touching the server-side session

## Example: product filters

Multiple `@url()` properties can back a single filter panel — each is hydrated independently on mount and kept in sync independently as the user interacts with the page:

```ts
import { Component, url, computed } from 'adonisjs-livewire'
import Product from '#models/product'

export default class ProductFilters extends Component {
  @url('q')
  declare search: string

  @url()
  declare category: string

  @url(null, { keep: true })
  declare sort: string

  mount() {
    this.search ??= ''
    this.category ??= 'all'
    this.sort ??= 'price'
  }

  @computed()
  async get products() {
    return Product.query()
      .if(this.search, (query) => query.where('name', 'like', `%${this.search}%`))
      .if(this.category !== 'all', (query) => query.where('category', this.category))
      .orderBy(this.sort)
  }

  async render() {
    return this.view.render('livewire/product_filters')
  }
}
```

A URL like `https://example.com/products?q=laptop&category=electronics&sort=price` reproduces that exact filtered, sorted view for anyone who opens it.

## Reference

| Parameter | Type | Default | Description |
|---|---|---|---|
| `as` | `string \| null` | `null` (property name) | Query string key to use instead of the property's own name. |
| `history` | `boolean` | `false` | When `true`, pushes a new browser history entry on each change (`push`) instead of replacing the current one (`replace`). |
| `keep` | `boolean` | `false` | When `true`, always includes the parameter in the URL, even when it matches the initial or `except` value. |
| `except` | `string[] \| null` | `null` | A value that, when the property's current value serializes to the same thing, is treated as "not present" and omitted from the URL. |
| `nullable` | `boolean \| null` | `null` | When `true`, a `null` value is kept as `null` instead of being coerced to `''`. |
