# URL Query Parameters (`@url`)

The `@url()` decorator binds component properties to URL query string parameters. This ensures that search filters, pagination tabs, or UI state are preserved in the browser's address bar and can be bookmarked or shared.

## Basic Usage

Decorate public component properties with `@url()`:

```ts
import { Component } from 'adonisjs-livewire'
import { url } from 'adonisjs-livewire/decorators'

export default class SearchPosts extends Component {
  @url()
  search = ''

  @url()
  page = 1

  async render() {
    return this.view.render('livewire/search_posts')
  }
}
```

When a user updates the `search` or `page` property via `wire:model`, **adonisjs-livewire** updates the URL query string in the browser address bar dynamically (`?search=adonis&page=2`). Conversely, when a user visits the URL directly, the initial values are read from query parameters during component initialization.

## Aliasing Query Parameters (`as`)

To expose a property in the URL under a different query parameter name, pass the alias string as the first argument:

```ts
import { Component } from 'adonisjs-livewire'
import { url } from 'adonisjs-livewire/decorators'

export default class FilterProducts extends Component {
  @url('q')
  search = ''

  @url('cat')
  category = 'all'
}
```

In the browser address bar, properties are formatted using the aliases: `?q=laptop&cat=electronics`.

## Advanced Options

A second, optional argument exposes the rest of the underlying binding's options:

```ts
@url('q', {
  history: true, // push a new browser history entry per change, instead of replacing the current one
  keep: true, // always show ?q=... in the URL, even for the default/empty value
  nullable: true, // allow the property to actually be null instead of coercing to ''
})
search = ''
```

> `except` also exists on the underlying binding, but its exact matching semantics (what counts as "the excepted value") aren't nailed down well enough yet to document with a working example — treat it as unstable until that's sorted out.
