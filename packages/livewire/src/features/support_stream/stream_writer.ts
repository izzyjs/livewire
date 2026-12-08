import type { HttpContext } from '@adonisjs/core/http'
import { LivewireHeaders } from '../../headers.js'

/**
 * Writes `this.stream()` chunks straight to the raw HTTP response as they
 * happen, instead of buffering them until the action finishes — matching
 * PHP Livewire's `ob_flush()`-per-call behavior instead of this port's
 * previous "collect everything, send it all in one blob at the end"
 * approach (see architecture-overview memory / git history for why that
 * wasn't actually progressive).
 *
 * One instance per `/livewire/update` request (see `getStreamWriter()`),
 * shared across every component processed in that request — multiple
 * components streaming in the same batch interleave correctly because
 * `livewire.update()` is awaited sequentially per component, so writes
 * naturally happen in the order each component's action calls `stream()`.
 *
 * Headers are only sent on the FIRST actual `write()` call — a request
 * that never calls `this.stream()` looks exactly like it did before this
 * feature existed, no streaming headers, no behavior change.
 */
export class StreamWriter {
  #ctx: HttpContext
  #headersSent = false

  /** True once at least one chunk has been written. */
  used = false

  constructor(ctx: HttpContext) {
    this.#ctx = ctx
  }

  #ensureHeadersSent(): void {
    if (this.#headersSent) return
    this.#headersSent = true

    const res = this.#ctx.response.response
    res.setHeader(LivewireHeaders.Stream, 'true')
    res.setHeader('Cache-Control', 'no-cache, no-store')
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    // Committing the status/headers now is what makes this progressive —
    // everything written after this point reaches the browser immediately
    // (subject to Node's own internal buffering/backpressure), rather than
    // waiting for the handler to return.
    res.writeHead(200)
  }

  /**
   * Write one `this.stream()` call as an NDJSON-style frame. Matches the
   * client's `extractStreamObjects()` regex:
   * `{"stream":true,...,"endStream":true}`.
   *
   * Fire-and-forget: doesn't wait for Node's `drain` event on backpressure.
   * Acceptable for the small, infrequent text chunks this feature is for —
   * a component streaming megabytes per call would need real backpressure
   * handling, which isn't done here.
   */
  write(body: Record<string, unknown>): void {
    this.used = true
    this.#ensureHeadersSent()
    this.#ctx.response.response.write(
      JSON.stringify({ stream: true, body, endStream: true }) + '\n'
    )
  }

  /**
   * Write the final (normal) Livewire response as the last NDJSON line and
   * end the response. Only meaningful if `write()` was called at least
   * once — callers should check `.used` first and fall back to a normal
   * `return result` otherwise.
   */
  finish(result: unknown): void {
    this.#ctx.response.response.write(JSON.stringify(result))
    this.#ctx.response.response.end()
  }
}

const writers = new WeakMap<HttpContext, StreamWriter>()

/**
 * Get (or lazily create) the single `StreamWriter` for this request's
 * `HttpContext`. Safe to call repeatedly — every `this.stream()` call and
 * the provider's final response-assembly step share the same instance.
 */
export function getStreamWriter(ctx: HttpContext): StreamWriter {
  let writer = writers.get(ctx)
  if (!writer) {
    writer = new StreamWriter(ctx)
    writers.set(ctx, writer)
  }
  return writer
}
