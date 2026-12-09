# Pagination

Query a subset of data and let your users navigate between pages of results without a full page reload — pagination handles updating the URL query string and re-rendering behind the scenes.

## Basic Usage

Unlike most of this framework's other capabilities, pagination is **opt-in** — compose the `WithPagination` mixin explicitly into any component that needs it:

```ts
import { Component, WithPagination, compose } from 'adonisjs-livewire'
import Post from '#models/post'

export default class ShowPosts extends compose(Component, WithPagination) {
  async render() {
    const posts = await this.paginate(Post.query().orderBy('createdAt', 'desc'), 10)

    return this.view.render('livewire/show_posts', { posts })
  }
}
```

```edge
{{-- resources/views/livewire/show_posts.edge --}}
<div>
  @each(post in posts.all())
    <article>{{ post.title }}</article>
  @end

  {{{ await posts.links() }}}
</div>
```

`WithPagination` gives the component a `page` property (starting at `1`), the navigation methods below, and — as of `paginate()` returning — a `.links()` on the paginator itself, rendering ready-made Previous/Next controls. See [Using Custom Pagination Views](#using-custom-pagination-views) for how `.links()` actually works and how to customize it.

## Syncing The Page To The URL

This is where the two frameworks diverge most: **PHP Livewire syncs the page number to the URL query string by default**, and offers a `WithoutUrlPagination` trait to opt back out. Here it's the reverse — `page` is **not** synced by default, and you opt in with [`@url()`](url):

```ts
import { Component, WithPagination, compose } from 'adonisjs-livewire'
import { url } from 'adonisjs-livewire/decorators'
import Post from '#models/post'

export default class ShowPosts extends compose(Component, WithPagination) {
  @url()
  declare page: number

  async render() {
    const posts = await this.paginate(Post.query(), 10)
    return this.view.render('livewire/show_posts', { posts })
  }
}
```

Why the inversion: a mixin can hand a component a plain property, but it can't reach into whatever further subclasses it to register a decorator the way `@url()` needs — that's a real TypeScript/JavaScript constraint, not a corner cut. Without `@url()`, `page` still works for in-session navigation; it just won't survive a full page reload or be shareable as a link. See [URL Query Parameters](url) for `@url()` itself.

## Customizing Scroll Behavior

**Not currently supported.** PHP Livewire's version of this is an argument to `->links()` (`$posts->links(data: ['scrollTo' => '#id'])`) — `.links()` here doesn't accept a `scrollTo` option, and nothing scrolls the page automatically on a page change either way.

## Resetting The Page

When a search or filter changes, you typically want to jump back to page 1 — otherwise the user can be left on a page number past the end of the new, smaller result set:

```ts
import { Component, WithPagination, compose } from 'adonisjs-livewire'
import Post from '#models/post'

export default class SearchPosts extends compose(Component, WithPagination) {
  query = ''

  search() {
    this.resetPage()
  }

  async render() {
    const posts = await this.paginate(
      Post.query().where('title', 'like', `%${this.query}%`),
      10
    )
    return this.view.render('livewire/search_posts', { posts })
  }
}
```

```edge
<form wire:submit="search">
  <input type="text" wire:model="query" />
  <button type="submit">Search posts</button>
</form>
```

### Available Page Navigation Methods

| Method | Description |
|---|---|
| `this.setPage(page)` | Set the paginator to a specific page number (floored at `1`) |
| `this.gotoPage(page)` | Alias of `setPage`, as in PHP Livewire |
| `this.resetPage()` | Reset the page back to `1` |
| `this.nextPage()` | Go to the next page |
| `this.previousPage()` | Go to the previous page |

## Multiple Paginators

Because a single component can only have one property literally named `page`, a second paginated list needs its own property name — pass it as the last argument to every navigation method and to `paginate()`:

```ts
export default class Dashboard extends compose(Component, WithPagination) {
  invoicesPage = 1

  async render() {
    const posts = await this.paginate(Post.query(), 10) // uses "page"
    const invoices = await this.paginate(Invoice.query(), 10, 'invoicesPage')

    return this.view.render('livewire/dashboard', { posts, invoices })
  }
}
```

```edge
<button wire:click="nextPage">Next Post Page</button>
<button wire:click="nextPage('invoicesPage')">Next Invoice Page</button>
```

Each navigation method — `nextPage`, `previousPage`, `setPage`, `gotoPage`, `resetPage` — takes the property name as its last parameter, defaulting to `'page'`. Add `@url('invoices-page')` on `invoicesPage` too if you also want that one synced to the address bar.

> This works differently from PHP Livewire, where a single `WithPagination` trait transparently tracks any number of named paginators internally. Here, each extra paginator is just another property you declare — `compose(Component, WithPagination)` only needs to happen once per component regardless of how many lists you paginate.

## Hooking Into Page Updates

Since `page` (or whatever property name a second paginator uses) is a regular component property, the existing [property update hooks](lifecycle-hooks) already fire for it — no pagination-specific hook API needed:

```ts
export default class ShowPosts extends compose(Component, WithPagination) {
  updatingPage(value: number) {
    // Runs before the page changes
  }

  updatedPage(value: number) {
    // Runs after the page changes
  }
}
```

### Named Paginator Hooks

For a named paginator, the hook name follows the property name the same way: `updatingInvoicesPage`/`updatedInvoicesPage`.

### General Paginator Hooks

**Not currently supported.** PHP Livewire has a generic `updatingPaginators($page, $pageName)` / `updatedPaginators($page, $pageName)` pair that fires for *any* paginator regardless of its property name. There's no equivalent here — the per-property hooks above already cover the same need, just declared once per paginator instead of once for all of them.

## Using The Simple Theme

**Not currently supported.** Lucid's query builder doesn't expose a `simplePaginate()` equivalent (prev/next only, skipping the total-count query) — `this.paginate()` only wraps Lucid's standard `.paginate(page, perPage)`.

## Using Cursor Pagination

**Not currently supported**, for the same reason — no `cursorPaginate()` equivalent on Lucid's query builder.

## Using Bootstrap Instead Of Tailwind

Set `pagination_theme` in `config/livewire.ts` to switch the default `.links()` output for every paginator in the app:

```ts
// config/livewire.ts
export default defineConfig({
  pagination_theme: 'bootstrap',
  // ...
})
```

Bundled themes: `'tailwind'` (default) and `'bootstrap'`.

## Modifying The Default Pagination Views

There's nothing to *publish* — the two bundled partials aren't copied into your app's `resources/views` at any point, they're rendered straight from the package (`livewire::pagination/tailwind`/`livewire::pagination/bootstrap`, an Edge disk this package mounts pointing at its own bundled views). To change how they look, don't edit them in place — write your own view and point `.links()` at it instead, either per-call or per-component (see below).

## Using Custom Pagination Views

### Via `.links()`

Pass a view name directly to override the theme for one call:

```edge
{{{ await posts.links('livewire/pagination/custom') }}}
```

The view receives `paginator` (the Lucid paginator itself — `.currentPage`, `.lastPage`, `.getUrl(page)`, etc.), plus `pageName`, `previousPageCall`, and `nextPageCall` (pre-built `wire:click` expressions that already account for a [named paginator](#multiple-paginators)'s `pageName`, e.g. `nextPage('invoicesPage')` instead of plain `nextPage`).

### Via `paginationView()` Or `paginationSimpleView()`

Define `paginationView()` on the component to set the default for every `.links()` call in it, without passing a view name each time:

```ts
export default class ShowPosts extends compose(Component, WithPagination) {
  paginationView() {
    return 'livewire/pagination/custom'
  }
}
```

> `paginationSimpleView()` has no equivalent — it exists in PHP Livewire only to pair with `simplePaginate()`, which [isn't supported here](#using-the-simple-theme) either.

Precedence: an explicit `.links('view-name')` argument wins, then `paginationView()`, then the `pagination_theme` config default.

### Sample Pagination View

The two bundled partials (`resources/views/pagination/tailwind.edge`/`bootstrap.edge` in the package source) are a reasonable starting point to copy into your own app and adapt — both combine [`wire:loading.attr`](loading-states) to disable the buttons mid-request:

```edge
@if(paginator.lastPage > 1)
  <nav role="navigation" aria-label="Pagination Navigation">
    @if(paginator.currentPage === 1)
      <span>Previous</span>
    @else
      <button type="button" wire:click="{{ previousPageCall }}" wire:loading.attr="disabled" rel="prev">Previous</button>
    @endif

    @if(paginator.currentPage === paginator.lastPage)
      <span>Next</span>
    @else
      <button type="button" wire:click="{{ nextPageCall }}" wire:loading.attr="disabled" rel="next">Next</button>
    @endif
  </nav>
@endif
```

## `paginate()`

```ts
paginate<TResult>(queryBuilder: { paginate(page, perPage): Promise<TResult> }, perPage?: number, pageName?: string): Promise<TResult>
```

A thin wrapper over Lucid's own `queryBuilder.paginate(page, perPage)` — the pagination query logic itself is entirely Lucid's; this just reads the current page from the component and passes it through. Returns whatever Lucid returns (a `SimplePaginator`: `.all()` for the rows, plus `.currentPage`, `.lastPage`, `.perPage`, `.total`, `.getUrl(page)`, `.getNextPageUrl()`, `.getPreviousPageUrl()`), with one addition: a `.links()` method (see [Using Custom Pagination Views](#using-custom-pagination-views)).

`perPage` defaults to `20` (Lucid's own default) if omitted.

> `.links()` isn't added to Lucid's paginator classes globally — neither `SimplePaginator` nor `ModelPaginator` extend `Macroable` (they only `extends Array`), so there's no class-wide `.macro()` to hook into. `paginate()` attaches `.links()` directly to each result instance instead (non-enumerable, so it doesn't show up in `Object.keys()`/`JSON.stringify()` on the paginator) — same effect, without patching a shared prototype from a third-party library.

## See Also

- [URL Query Parameters](url): sync pagination state with the URL
- [Loading States](loading-states): show feedback during page changes (`wire:loading.attr="disabled"` above)
- [Computed Properties](computed-properties): memoize the paginated query itself if it's expensive
