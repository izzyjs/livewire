import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'
import { attachPaginationLinks } from './attach_links.js'

/**
 * A duck-typed slice of Lucid's ModelQueryBuilder — just the one method
 * `paginate()` actually calls. Avoids a hard dependency on
 * `@adonisjs/lucid` from this package's public surface; any object
 * shaped like this (a real Lucid query builder, a hand-rolled one) works.
 */
export interface Paginatable<TResult> {
  paginate(page: number, perPage: number): Promise<TResult>
}

/**
 * Opt-in trait, applied via `compose(Component, WithPagination)` — not
 * composed into the base `Component`, matching how PHP Livewire's
 * `WithPagination` is `use`d only by components that actually paginate.
 *
 * Declares a real `page = 1` property (so `Post.paginate(10)`-style
 * usage works with zero extra setup, matching the official trait's
 * every example) and the navigation methods (`setPage`/`gotoPage`/
 * `nextPage`/`previousPage`/`resetPage`) plus a `paginate()` helper.
 *
 * Query-string sync is NOT automatic, unlike the PHP trait — a mixin
 * can declare a plain property fine, but it can't reach into a further
 * subclass and register a `@url()`-style decorator on it (decorators
 * are only visible on the exact class they're applied to, not
 * inherited through a mixin's own class — verified empirically, not
 * assumed). Add `@url()` yourself on top if you want `page` synced to
 * the address bar:
 *
 * ```ts
 * export default class ShowPosts extends compose(Component, WithPagination) {
 *   @url()
 *   declare page: number
 * }
 * ```
 */
export function WithPagination<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    page: number = 1

    /** Jump directly to a page number, floored at 1. */
    setPage(page: number, pageName: string = 'page'): void {
      ;(this as any)[pageName] = Math.max(1, page)
    }

    /** Alias of `setPage`, as in PHP Livewire (`wire:click="gotoPage(3)"`). */
    gotoPage(page: number, pageName: string = 'page'): void {
      this.setPage(page, pageName)
    }

    /** Go to the next page. */
    nextPage(pageName: string = 'page'): void {
      const current = (this as any)[pageName] ?? 1
      ;(this as any)[pageName] = current + 1
    }

    /** Go to the previous page, floored at 1. */
    previousPage(pageName: string = 'page'): void {
      const current = (this as any)[pageName] ?? 1
      ;(this as any)[pageName] = Math.max(1, current - 1)
    }

    /** Reset the page back to 1 — call from an action that changes a filter/search property. */
    resetPage(pageName: string = 'page'): void {
      ;(this as any)[pageName] = 1
    }

    /**
     * Wraps Lucid's native `queryBuilder.paginate(page, perPage)` —
     * pagination logic itself isn't reimplemented here, just the glue
     * between the component's current page property and the call.
     *
     * `pageName` targets a different property than `page` — declare it
     * yourself (e.g. `invoicesPage = 1`) for a second paginator in the
     * same component; every method above accepts the same parameter.
     */
    async paginate<TResult>(
      queryBuilder: Paginatable<TResult>,
      perPage: number = 20,
      pageName: string = 'page'
    ): Promise<TResult> {
      const page = (this as any)[pageName] ?? 1
      const result = await queryBuilder.paginate(page, perPage)
      attachPaginationLinks(result, this as unknown as BaseComponent, pageName)
      return result
    }
  }
}
