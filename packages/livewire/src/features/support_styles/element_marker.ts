/**
 * Stamps every element that belongs to a component's OWN template with a
 * `data-lw-scope="<componentId>"` attribute — excluding any nested child
 * component's subtree.
 *
 * This is what makes scoped `<style>` actually respect component
 * boundaries (see style_scoper.ts's docblock and architecture-overview
 * memory's "cross-component leak" note): a parent's `.box` rule used to be
 * a `[wire:id="parent"] .box` descendant selector, which matches ANY
 * `.box` in the parent's DOM subtree — including one belonging to a
 * wholly separate child component embedded inside it, since CSS
 * descendant selectors don't know about component boundaries. Real
 * per-element marking (the same technique Vue's `scoped` `<style>`
 * attribute uses) fixes this structurally: only elements this component
 * itself rendered get the stamp, so `.box[data-lw-scope="parent"]` cannot
 * match a `.box` that only carries `data-lw-scope="child"`.
 *
 * A "nested child component" is identified structurally: any tag with a
 * `wire:id` attribute that ISN'T the very first tag encountered (which is
 * always this component's own root — every rendered component root
 * carries `wire:id`, see `request_handler.ts`'s `insertAttributesIntoHtmlRoot`
 * call). Everything inside that nested tag is left untouched — it was
 * already stamped with the CHILD's own id during the child's own
 * dehydrate(), which always completes before the parent's (children mount
 * synchronously during the parent's own render pass, so their finished,
 * already-stamped HTML is what gets embedded into the parent's markup).
 */

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

const OPEN_TAG_PATTERN = /^<([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>/
const CLOSE_TAG_PATTERN = /^<\/([a-zA-Z][a-zA-Z0-9-]*)\s*>/
const TEXT_ELEMENTS = new Set(['script', 'style', 'textarea', 'title'])

function hasWireIdAttribute(attrs: string): boolean {
  let i = 0

  while (i < attrs.length) {
    while (/\s/.test(attrs[i] ?? '')) i++

    const nameStart = i
    while (i < attrs.length && !/[\s=]/.test(attrs[i])) i++

    const name = attrs.slice(nameStart, i).toLowerCase()
    while (/\s/.test(attrs[i] ?? '')) i++

    if (attrs[i] !== '=') continue
    if (name === 'wire:id') return true

    i++
    while (/\s/.test(attrs[i] ?? '')) i++

    const quote = attrs[i]
    if (quote === '"' || quote === "'") {
      i++
      while (i < attrs.length && attrs[i] !== quote) i++
      if (i < attrs.length) i++
    } else {
      while (i < attrs.length && !/\s/.test(attrs[i])) i++
    }
  }

  return false
}

function hasComponentScopeAttribute(attrs: string, componentId: string): boolean {
  const pattern = new RegExp(`\\bdata-lw-${componentId}\\b`, 'i')
  return pattern.test(attrs)
}

function stampAttribute(full: string, stampAttr: string, selfClose: boolean): string {
  const closeLen = selfClose ? 2 : 1
  let insertAt = full.length - closeLen
  while (insertAt > 0 && /\s/.test(full[insertAt - 1] ?? '')) {
    insertAt--
  }
  return full.slice(0, insertAt) + stampAttr + full.slice(insertAt)
}

export function markScopedElements(html: string, componentId: string): string {
  const stampAttr = ` data-lw-${componentId}`
  let result = ''
  let i = 0
  let depth = 0
  let childBoundaryDepth: number | null = null
  let seenOwnRoot = false

  while (i < html.length) {
    if (html[i] !== '<') {
      result += html[i]
      i++
      continue
    }

    // Comments / doctype — copy verbatim, don't scan inside.
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i)
      const stop = end === -1 ? html.length : end + 3
      result += html.slice(i, stop)
      i = stop
      continue
    }

    // Closing tag.
    if (html[i + 1] === '/') {
      const closeMatch = CLOSE_TAG_PATTERN.exec(html.slice(i))
      if (!closeMatch) {
        result += html[i]
        i++
        continue
      }
      result += closeMatch[0]
      i += closeMatch[0].length
      depth--
      if (childBoundaryDepth !== null && depth <= childBoundaryDepth) {
        childBoundaryDepth = null
      }
      continue
    }

    // Opening or self-closing tag.
    const openMatch = OPEN_TAG_PATTERN.exec(html.slice(i))
    if (!openMatch) {
      // A tag-shaped sequence with an unterminated quote cannot be parsed
      // safely. Preserve the remainder instead of treating a later `<` in
      // that quoted value as a new element and corrupting it with a stamp.
      if (/[a-zA-Z]/.test(html[i + 1] ?? '')) {
        result += html.slice(i)
        break
      }
      result += html[i]
      i++
      continue
    }

    const [full, tagName, attrs, selfClose] = openMatch
    const isVoid = VOID_ELEMENTS.has(tagName.toLowerCase()) || !!selfClose
    const hasWireId = hasWireIdAttribute(attrs)
    const startsChildBoundary = childBoundaryDepth === null && hasWireId && seenOwnRoot

    if (startsChildBoundary) {
      if (!hasComponentScopeAttribute(attrs, componentId)) {
        result += stampAttribute(full, stampAttr, !!selfClose)
      } else {
        result += full
      }
      if (!isVoid) childBoundaryDepth = depth
    } else if (childBoundaryDepth === null) {
      if (!hasComponentScopeAttribute(attrs, componentId)) {
        result += stampAttribute(full, stampAttr, !!selfClose)
      } else {
        result += full
      }
      seenOwnRoot = true
    } else {
      result += full
    }

    i += full.length

    const normalizedTagName = tagName.toLowerCase()
    if (!isVoid && TEXT_ELEMENTS.has(normalizedTagName)) {
      // Raw-text and RCDATA bodies are not element markup. Consume their
      // matching close tag with the body so tag-shaped text remains verbatim.
      const closePattern = new RegExp(`<\\/${normalizedTagName}\\s*>`, 'i')
      const closeMatch = closePattern.exec(html.slice(i))
      const stop = closeMatch ? i + closeMatch.index + closeMatch[0].length : html.length
      result += html.slice(i, stop)
      i = stop
      if (startsChildBoundary) childBoundaryDepth = null
      continue
    }

    if (!isVoid) depth++
  }

  return result
}
