/*
 * In development, the first element of each component template gets
 * `data-dev-src="resources/views/components/ui/button.edge:7"`, so the panel's inspector can
 * go from an element on the page to the template that rendered it.
 *
 * Only the first element of a template is marked, when it is a plain tag (`<button`) or a
 * dynamic one (`<{{ tag }}`).
 */

export const SOURCE_ATTRIBUTE = 'data-dev-src'

/**
 * Adds the source attribute to the first element of an Edge template, or returns it as is.
 * `source` is the path shown in the panel (relative to the app root).
 */
export function markTemplateSource(raw: string, source: string): string {
  let index = 0
  while (index < raw.length) {
    const next = raw.indexOf('<', index)
    if (next === -1) return raw
    /* Edge comments and HTML comments, doctype and closing tags come before the first element */
    const before = raw.slice(index, next)
    const commentStart = before.indexOf('{{--')
    if (commentStart !== -1) {
      const end = raw.indexOf('--}}', index + commentStart)
      if (end === -1) return raw
      index = end + 4
      continue
    }
    if (raw.startsWith('<!--', next)) {
      const end = raw.indexOf('-->', next)
      if (end === -1) return raw
      index = end + 3
      continue
    }
    if (raw.startsWith('<!', next) || raw.startsWith('</', next)) return raw
    /* A plain tag, or a dynamic one: `<{{ tag }}` renders as `<a` or `<button` */
    const match = /^<([a-zA-Z][\w:.-]*|\{\{(?!\{)[^}<>]{1,80}\}\}(?!\}))/.exec(
      raw.slice(next, next + 120)
    )
    if (!match) return raw
    /* Edge component tags (`<x-…>`, `<ui::…>`) and `<script>`/`<style>` are not elements we can mark */
    const tag = match[1].toLowerCase()
    if (tag.includes('::') || tag.startsWith('x-') || tag === 'script' || tag === 'style')
      return raw
    if (
      raw
        .slice(next, next + 400)
        .split('>')[0]
        .includes(SOURCE_ATTRIBUTE)
    )
      return raw
    const line = raw.slice(0, next).split('\n').length
    const at = next + match[0].length
    return `${raw.slice(0, at)} ${SOURCE_ATTRIBUTE}="${escapeAttribute(`${source}:${line}`)}"${raw.slice(at)}`
  }
  return raw
}

function escapeAttribute(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}
