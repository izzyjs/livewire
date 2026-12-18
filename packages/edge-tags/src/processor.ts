import type { Edge } from 'edge.js'

/**
 * Preprocessor for HTML-like component tag syntax — a raw-text regex
 * rewrite that runs before Edge tokenizes anything (via
 * `edge.processor.process('raw', ...)`), converting the tag into a real
 * `@component(...)`/`@!component(...)` call:
 *
 * - `<x-name>` / `<x-name.nested>` — no disk prefix, resolves against
 *   whatever disk Edge's default component resolution already uses.
 *   `<x-menu>` -> `@component('menu', {...})...@end`
 *   `<x-menu.item ... />` -> `@!component('menu/item', {...})`
 * - `<mount::name>` / `<mount::name.nested>` — explicit disk, `mount` is
 *   whatever was passed to `edge.mount(mount, ...)` (`ui`, `app`, or
 *   anything else a consuming app registers).
 *   `<ui::menu.item ... />` -> `@!component('ui::menu/item', {...})`
 *
 * Both forms use the SAME resolution rule: a dotted name replaces every dot
 * with a `/`, and the resulting path is then matched against the components
 * the loader actually knows about (see {@link resolveComponentPath}) when an
 * `edge` instance is supplied. Without one, the dot-to-slash path is used
 * verbatim — no implicit `/index`, no implicit `components/` prefix.
 *
 * `<x-slot:name>...</x-slot:name>` children become `@slot('name')...@end`
 * blocks.
 *
 * @example
 * ```edge
 * <ui::dropdown>
 *   <x-slot:trigger><x-button>Open</x-button></x-slot:trigger>
 *   <x-menu.item icon="plus">New post</x-menu.item>
 * </ui::dropdown>
 * ```
 *
 * @param raw The raw template source.
 * @param edge Optional Edge instance. When given, component paths are
 *   resolved against `edge.loader.listComponents()` so that a component
 *   living at `resources/views/components/button.edge` resolves from
 *   `<x-button>`.
 */
export function processComponentTags(raw: string, edge?: Edge): string {
  let current = raw
  let changed = true

  // Slots are converted once, up front — their bodies can themselves
  // contain component tags, which the loop below still reaches since
  // they're inline text by the time that loop runs.
  current = convertSlots(current)

  // A tag nested inside another tag's body isn't visible to a single
  // regex pass (the outer, non-greedy match already consumed that span
  // before the engine would look for further top-level matches inside
  // it) — loop until a full pass makes no more changes.
  while (changed) {
    const before = current
    current = convertSelfClosing(current, edge)
    current = convertBlocks(current, edge)
    changed = current !== before
  }

  return current
}

/**
 * Drop-in Edge plugin: `edge.use(edgeTags)` registers the raw-text processor
 * that rewrites `<x-name>` / `<mount::name>` component tags, mirroring how
 * the old third-party `edge-tags` package was registered.
 *
 * @example
 * ```ts
 * import edge from 'edge.js'
 * import { edgeTags } from '@izzyjs/edge-tags'
 *
 * edge.use(edgeTags)
 * ```
 */
export const edgeTags = (edge: Edge) => {
  edge.processor.process('raw', (data) => {
    data.raw = processComponentTags(data.raw, edge)
  })
}

function convertSlots(raw: string): string {
  let current = raw

  // Colon form: <x-slot:name>...</x-slot:name>
  current = current.replace(
    /<x-slot:([a-zA-Z0-9_-]+)>([\s\S]*?)<\/x-slot:\1>/g,
    (_match, name: string, body: string) => `@slot('${name}')\n${body}\n@end`
  )

  // Attribute form (edge-tags compatibility): <x-slot name="footer">...</x-slot>
  current = current.replace(
    /<x-slot\s+name=["']([a-zA-Z0-9_-]+)["']\s*>([\s\S]*?)<\/x-slot>/g,
    (_match, name: string, body: string) => `@slot('${name}')\n${body}\n@end`
  )

  return current
}

// Matches any of:
//   <x-name...            (prefix = "x-", no disk)
//   <x-diskName::name...  (prefix = "x-diskName::", edge-tags's disk-qualified form)
//   <diskName::name...    (prefix = "diskName::", bare disk-qualified form)
// Group 1 is the ENTIRE matched prefix (reused verbatim to build the
// closing tag), group 2 is the dotted component name.
const TAG_OPEN = /<(x-(?:[a-zA-Z0-9_-]+::)?|[a-zA-Z0-9_-]+::)([a-zA-Z0-9.-]+)/.source

/** Extracts the disk/mount name (if any) from a matched TAG_OPEN prefix. */
function extractMount(prefix: string): string | undefined {
  if (prefix === 'x-') return undefined
  const withoutXPrefix = prefix.startsWith('x-') ? prefix.slice(2) : prefix
  return withoutXPrefix.replace(/::$/, '')
}

/**
 * Emits a synthetic newline (Edge tags must start a line of their own)
 * while keeping the rendered output whitespace-exact: Edge consumes the
 * newline PRECEDING a tag line on its own, and a `~` trim marker glued to
 * the tag consumes the one FOLLOWING it — so neither ever reaches the
 * rendered output (critical inside `<pre>` and other whitespace-sensitive
 * content).
 */
function breakLineBeforeTag(before: string): string {
  return before.trim().length > 0 && !before.endsWith('\n') ? '\n' : ''
}

/**
 * Suffix that breaks the line after a tag while keeping the rendered
 * output whitespace-exact: the `~` trim marker glued to the tag consumes
 * the synthetic newline, so it never reaches the rendered output
 * (critical inside `<pre>` and other whitespace-sensitive content). Only
 * needed when authored text follows on the same line; an authored newline
 * is preserved verbatim (empty suffix).
 */
function trimmedBreakAfter(after: string): string {
  if (after.trim().length === 0 || after.startsWith('\n')) return ''
  return '~\n'
}

function convertSelfClosing(raw: string, edge?: Edge): string {
  const selfClosingRegex = new RegExp(`${TAG_OPEN}([^<]*?)\\/>`, 'g')
  let result = ''
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = selfClosingRegex.exec(raw)) !== null) {
    const [fullMatch, prefix, name, propsSource] = match
    const mount = extractMount(prefix)
    const { attrs, resolvedComponent } = parseComponentAttributes(mount, name, propsSource, edge)

    const before = raw.slice(lastIndex, match.index)
    const afterStart = match.index + fullMatch.length
    const after = raw.slice(afterStart)

    result += before + breakLineBeforeTag(before)
    result += `@!component(${resolvedComponent}, ${attrs})${trimmedBreakAfter(after)}`

    lastIndex = afterStart
    selfClosingRegex.lastIndex = lastIndex
  }

  result += raw.slice(lastIndex)
  return result
}

function convertBlocks(raw: string, edge?: Edge): string {
  const openRegex = new RegExp(`${TAG_OPEN}((?:\\s+[^<>]*)?)>`, 'g')
  let result = ''
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = openRegex.exec(raw)) !== null) {
    const [fullOpen, prefix, name, propsSource] = match
    const closeTag = `</${prefix}${name}>`
    const bodyStart = match.index + fullOpen.length
    const closeIndex = raw.indexOf(closeTag, bodyStart)
    if (closeIndex === -1) continue // unclosed — leave as-is, not our syntax to touch

    const mount = extractMount(prefix)
    const body = raw.slice(bodyStart, closeIndex)
    const { attrs, resolvedComponent } = parseComponentAttributes(mount, name, propsSource, edge)

    const before = raw.slice(lastIndex, match.index)
    const afterStart = closeIndex + closeTag.length
    const after = raw.slice(afterStart)

    // Body is emitted verbatim — its authored newlines and indentation are
    // exactly what the component's slots should receive (a `<pre>` body must
    // not be reflowed). Only break a line when the body doesn't already.
    result += before + breakLineBeforeTag(before)
    result += `@component(${resolvedComponent}, ${attrs})`
    result += body.startsWith('\n') ? body : `\n${body}`
    result += body.endsWith('\n') ? '@end' : '\n@end'
    result += trimmedBreakAfter(after)

    lastIndex = afterStart
    openRegex.lastIndex = lastIndex
  }
  result += raw.slice(lastIndex)
  return result
}

/**
 * Component names the loader knows about for a given disk, as the very same
 * strings you would pass to `@component()` (so disk-qualified entries already
 * carry their `disk::` prefix).
 *
 * Returns an empty list when no Edge instance is available — the caller then
 * falls back to the plain dot-to-slash path.
 */
function listDiskComponents(edge: Edge | undefined, diskName?: string): string[] {
  if (!edge) return []

  return (
    edge.loader
      .listComponents()
      .find((disk) =>
        diskName ? disk.diskName === diskName : !disk.diskName || disk.diskName === 'default'
      )
      ?.components.map((component) => component.componentName) || []
  )
}

/**
 * Resolves a (possibly dotted) tag name to a component path the loader can
 * actually load.
 *
 * `menu` -> `menu`, `menu.item` -> `menu/item` (dots become folder
 * separators). The resulting path is then matched — in this exact order —
 * against the components the loader reports for the relevant disk:
 *
 * 1. `name`
 * 2. `components/name`
 * 3. `name/index`
 * 4. `components/name/index`
 *
 * (each with the `disk::` prefix prepended when the tag was disk-qualified).
 * The first candidate the loader knows about wins; when none match — or when
 * no Edge instance was supplied — the plain dot-to-slash path is used, which
 * is exactly the behavior this processor had before loader awareness.
 */
function resolveComponentPath(dotted: string, mount?: string, edge?: Edge): string {
  const prefix = mount ? `${mount}::` : ''
  const path = dotted.split('.').join('/')
  const components = listDiskComponents(edge, mount)

  const candidates = [
    `${prefix}${path}`,
    `${prefix}components/${path}`,
    `${prefix}${path}/index`,
    `${prefix}components/${path}/index`,
  ]

  return candidates.find((candidate) => components.includes(candidate)) ?? `${prefix}${path}`
}

/**
 * Attribute keys owned by a client-side framework rather than by this
 * codebase's own `foo:bar` custom-prop convention. Their colons (and dashes)
 * are meaningful to the framework, so they must survive verbatim.
 */
export const FRAMEWORK_ATTRIBUTE_PREFIXES = ['wire:', 'x-', '@', 'v-', 'data-']

/**
 * Converts a colon-separated attribute key to camelCase.
 * `tooltip:position` -> `tooltipPosition`
 * `tooltip:kbd` -> `tooltipKbd`
 * `foo:bar:baz` -> `fooBarBaz`
 *
 * Framework directives are passed through untouched — `wire:model` (Livewire),
 * `x-on:click` / `@click` (Alpine), `v-on:click` (Vue) and `data-*`.
 */
function colonToCamelCase(key: string): string {
  if (FRAMEWORK_ATTRIBUTE_PREFIXES.some((prefix) => key.startsWith(prefix))) return key
  return key.replace(/:([a-z])/g, (_, char) => char.toUpperCase())
}

/**
 * Parses `name="value"` / `name=value` / `:name="expr"` / `@name="expr"` /
 * bare boolean attributes into a props object literal: `:name="expr"` passes
 * `expr` through as a live JS expression (unquoted) rather than a string, and
 * `{{ ... }}` inside an otherwise-string value is interpolated into a
 * template literal. Only a literal leading `:` means "bound" — a leading `@`
 * (Alpine) is kept as part of the attribute name and its value is treated as
 * a plain string, like every other non-bound attribute.
 *
 * Also supports colon-separated attribute keys which are converted to
 * camelCase: `tooltip:position="top"` becomes `tooltipPosition: "top"`
 * (framework directives excepted — see {@link colonToCamelCase}).
 */
function parseComponentAttributes(
  mount: string | undefined,
  name: string,
  propsSource: string,
  edge?: Edge
) {
  const attributes: Record<string, unknown> = {}

  if (propsSource) {
    const attrRegex = /([:@])?([a-zA-Z0-9\-:.]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^'"=<>\s]+))/g
    let remainder = propsSource
    let match: RegExpExecArray | null
    while ((match = attrRegex.exec(propsSource)) !== null) {
      const [full, sigil, key, doubleQuoted, singleQuoted, unquoted] = match
      const value = doubleQuoted ?? singleQuoted ?? unquoted
      const camelKey = colonToCamelCase(sigil === '@' ? `@${key}` : key)
      if (sigil === ':') {
        attributes[camelKey] = `_____${value}_____`
      } else {
        const curlyMatch = value.match(/(\\)?\{\{(.*?)\}\}/)
        if (curlyMatch) {
          attributes[camelKey] = `_____\`${value.replace(/\{\{\s*(.+?)\s*\}\}/g, '${$1}')}\`_____`
        } else {
          attributes[camelKey] = value
        }
      }
      remainder = remainder.replace(full, '')
    }

    remainder
      .split(/\s+/)
      .map((prop) => prop.trim())
      .filter(Boolean)
      .forEach((prop) => {
        attributes[colonToCamelCase(prop)] = true
      })
  }

  const attrs = JSON.stringify(attributes).replace(/"_____([^"]*)_____"/g, '$1')
  const resolvedComponent = `'${resolveComponentPath(name, mount, edge)}'`

  return { attrs, resolvedComponent }
}
