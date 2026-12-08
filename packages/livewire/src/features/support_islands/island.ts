import { crc32, wrapWithFragmentMarkers } from '../support_slots/slot.js'

export type IslandMode = 'morph' | 'append' | 'prepend' | 'static'

/**
 * A single `@island`/`@endisland` region's rendered content, wrapped in
 * the same HTML comment fragment markers `Slot` uses — the client
 * (assets/livewire.js's supportIslands.js) locates the right DOM region
 * to patch by matching `type` + `token`, exactly like it does for slots.
 *
 * `'static'` isn't a real Livewire mode — it's a sentinel used only for
 * the copy of an island embedded inline in the component's own full
 * `html` effect (never sent through the `islandFragments` response path,
 * which always carries a real caller-requested mode). The client's
 * generic full-page morph already skips any fragment whose incoming
 * `mode !== 'morph'` (`getMorphConfig().updating` in assets/livewire.js —
 * built for protecting append/prepend regions from being clobbered), so
 * tagging a non-`always` island's inline copy `'static'` when it isn't
 * this request's direct target reuses that existing skip with zero
 * client changes — matching official Livewire's "islands don't re-render
 * on unrelated updates by default" behavior (see `SupportIslands`).
 */
export class Island {
  constructor(
    public name: string,
    public content: string,
    public componentId: string,
    public mode: IslandMode = 'morph'
  ) {}

  /**
   * Stable across renders of the same island (same name + component) —
   * the client needs the SAME token on the initial render's start marker
   * and on every subsequent re-render's fragment to find the right spot.
   */
  getToken(): string {
    return String(crc32(this.name + this.componentId))
  }

  toHtml(): string {
    return wrapWithFragmentMarkers(this.content, {
      name: this.name,
      type: 'island',
      id: this.componentId,
      token: this.getToken(),
      mode: this.mode,
    })
  }

  toString(): string {
    return this.toHtml()
  }
}
