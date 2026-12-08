import ComponentHook from '../../component_hook.js'
import type ComponentContext from '../../component_context.js'
import { getLivewireContext, store } from '../../store.js'
import { markScopedElements } from './element_marker.js'
import { scopeCss } from './style_scoper.js'

/**
 * The raw (unscoped) `<style>` blocks extracted from a component's rendered
 * HTML, cached per component *name* (type) for the lifetime of the process.
 * The block text comes straight from the Edge template, which is identical
 * across every instance of a given component — so extracting it is pure,
 * repeated work per render. Caching it means each render only has to run
 * the (cheap) per-instance `scopeCss()` pass, not the HTML regex scan too.
 *
 * Each `<style>` is still scoped to `data-lw-scope="..."` (the instance, not
 * the name) — one instance's styles never leak into another's markup —
 * this cache only avoids re-*extracting* identical block text, it doesn't
 * change what gets scoped or sent.
 */
const styleBlocksByComponentName = new Map<string, StyleBlock[]>()

/**
 * Tracks which component *instances* (by wire:id) have already had their
 * styles emitted during the current request. Styles are scoped to the
 * instance's `data-lw-scope="..."` marker, so dedup must key on the same
 * instance id — deduping by component name would strip the `<style>` block
 * from every instance after the first while only the first instance's id
 * actually matches the emitted selector, leaving the rest unstyled.
 * Keyed by request ID.
 */
const alreadyScopedByRequest = new Map<string, Set<string>>()

export class SupportStyles extends ComponentHook {
  /**
   * Reset all cached/per-request state. Called by the provider between
   * requests (or from tests).
   */
  static flushState(): void {
    styleBlocksByComponentName.clear()
    alreadyScopedByRequest.clear()
  }

  /**
   * Drop the dedup set for a single finished request. Called by the
   * provider once a request's response has been built, so the map doesn't
   * grow unbounded across the app's lifetime (PHP parity concern only
   * `flushState()` — testing/reset — cannot cover on its own). Does NOT
   * touch `styleBlocksByComponentName` — that cache is meant to survive
   * requests.
   */
  static clearRequest(reqId: string | undefined): void {
    if (reqId) alreadyScopedByRequest.delete(reqId)
  }

  async dehydrate(context: ComponentContext): Promise<void> {
    const livewireCtx = getLivewireContext()
    if (!livewireCtx?.ctx) return

    // `request.id()` is only undefined if request-id generation was
    // disabled; the provider forces it on (`generateRequestId: true`), but
    // fall back to a shared key rather than throw if it somehow isn't set.
    const reqId = livewireCtx.ctx.request.id() ?? '__no_request_id__'
    const componentName = this.component.getName()
    // A component is always assigned an id by the time it dehydrates.
    const componentId = this.component.getId() as string

    const s = store(this.component)
    const html: string = s.get('html') || ''

    // Look for the rendered HTML in effects (it may have been set by the
    // request handler) or fall back to the store. `effects['html']` isn't
    // always a string — island/slot fragment flows can leave an array or
    // object there instead — so only treat it as markup to scan/strip when
    // it actually is one.
    const rawHtml = context.effects['html'] || html
    const renderedHtml: string = typeof rawHtml === 'string' ? rawHtml : ''

    if (!renderedHtml) return

    let styleBlocks = styleBlocksByComponentName.get(componentName)
    if (styleBlocks === undefined) {
      styleBlocks = extractStyleBlocks(renderedHtml)
      styleBlocksByComponentName.set(componentName, styleBlocks)
    }

    const strippedHtml = stripStyleBlocks(renderedHtml)
    const hasScopedStyles = styleBlocks.some((block) => !block.global)

    if (hasScopedStyles) {
      const markedHtml = markScopedElements(strippedHtml, componentId)
      context.addEffect('html', markedHtml)
    } else if (renderedHtml !== strippedHtml) {
      context.addEffect('html', strippedHtml)
    }

    if (styleBlocks.length === 0) return

    // Deduplicate: only send styles once per component instance per request
    // (re-dehydration of the same instance, e.g. nested renders).
    let requestSet = alreadyScopedByRequest.get(reqId)
    if (!requestSet) {
      requestSet = new Set()
      alreadyScopedByRequest.set(reqId, requestSet)
    }

    if (requestSet.has(componentId)) return
    requestSet.add(componentId)

    const scopeSelector = `[data-lw-${componentId}]`
    const scopedCss = styleBlocks
      .map((block) => (block.global ? block.css : scopeCss(block.css, scopeSelector)))
      .join('\n')

    // Emit scoped styles as an effect
    context.pushEffect('styles', scopedCss, componentId)
  }
}

interface StyleBlock {
  css: string
  global: boolean
}

/**
 * Extract `<style>...</style>` blocks from rendered HTML.
 */
function extractStyleBlocks(html: string): StyleBlock[] {
  const blocks: StyleBlock[] = []
  const regex = /<style(\s[^>]*)?>([\s\S]*?)<\/style>/gi
  let match: RegExpExecArray | null

  while ((match = regex.exec(html)) !== null) {
    const attrs = match[1] || ''
    const css = match[2]
    const global = /\bglobal\b/i.test(attrs)
    blocks.push({ css, global })
  }

  return blocks
}

/**
 * Remove `<style>...</style>` blocks from rendered HTML.
 */
function stripStyleBlocks(html: string): string {
  return html.replace(/<style(\s[^>]*)?>[\s\S]*?<\/style>/gi, '')
}
