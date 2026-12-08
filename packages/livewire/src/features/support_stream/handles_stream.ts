import { type BaseComponent } from '../../base_component.js'
import { getLivewireContext } from '../../store.js'
import { type Constructor } from '../../types.js'
import { getStreamWriter } from './stream_writer.js'

/**
 * Mixin that adds `this.stream(name, content, mode?)` to Component.
 *
 * Calling `stream()` writes an NDJSON frame straight to the raw HTTP
 * response, immediately — not buffered until the action finishes. This is
 * what makes it actually progressive: a slow action that calls `stream()`
 * three times, 1 second apart, delivers each chunk to the browser as it
 * happens, the same way PHP Livewire's `ob_flush()`-per-call does.
 *
 * The client already handles this protocol: it detects the
 * `X-Livewire-Stream` header, reads the response body as a stream,
 * extracts JSON objects matching `{"stream":true,...,"endStream":true}`,
 * and applies each chunk to the matching `wire:stream="name"` element.
 *
 * IMPORTANT: the target element's content must ALSO come from real
 * component state that `render()` outputs — Livewire's post-action morph
 * doesn't special-case `wire:stream` elements (only `wire:ignore`), so if
 * nothing in real state reflects what was streamed, morph wipes it back
 * out the moment the action completes. See wire_stream.md.
 */
export function HandlesStream<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    /**
     * Push an incremental HTML update to the client, right now.
     *
     * @param name - The `wire:stream="name"` target element's name
     * @param content - HTML content to send
     * @param mode - `'append'` (default) adds to the element; `'replace'` replaces its innerHTML
     */
    stream(name: string, content: string, mode: 'replace' | 'append' = 'append') {
      const ctx = getLivewireContext()?.ctx
      // No HTTP context (e.g. called outside a real request, in a unit
      // test that doesn't set one up) — nothing to write to, so no-op
      // rather than throw. Real requests always have one.
      if (!ctx) return

      getStreamWriter(ctx).write({
        id: this.getId(),
        type: 'directive',
        name,
        content,
        mode,
      })
    }
  }
}
