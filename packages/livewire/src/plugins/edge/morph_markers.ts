export const BLOCK_START_MARKER = '<!--[if BLOCK]><![endif]-->'
export const BLOCK_END_MARKER = '<!--[if ENDBLOCK]><![endif]-->'

const MORPH_START_TAGS = ['if', 'unless', 'each', 'for']

/**
 * Scans balanced parentheses starting immediately after directive tag if present.
 */
function extractDirectiveCall(template: string, tagEndIndex: number): number {
  let i = tagEndIndex
  // Skip any optional whitespace between directive name and argument parenthesis (e.g. @if (condition))
  while (i < template.length && (template[i] === ' ' || template[i] === '\t')) {
    i++
  }
  if (i < template.length && template[i] === '(') {
    let depth = 0
    let inString: string | null = null
    while (i < template.length) {
      const char = template[i]
      if (inString) {
        if (char === '\\') {
          i += 2
          continue
        }
        if (char === inString) {
          inString = null
        }
      } else {
        if (char === '"' || char === "'" || char === '`') {
          inString = char
        } else if (char === '(') {
          depth++
        } else if (char === ')') {
          depth--
          if (depth === 0) {
            return i + 1
          }
        }
      }
      i++
    }
  }
  return tagEndIndex
}

/**
 * Block tags that need a matching `@end` and are not morph boundaries
 * themselves. Used when the caller does not pass the Edge tag registry.
 */
const DEFAULT_BLOCK_TAGS = [
  'component',
  'slot',
  'island',
  'persist',
  'teleport',
  'placeholder',
  'pushTo',
  'pushOnceTo',
  'can',
  'cannot',
  'error',
  'inputError',
  'flashMessage',
]

export type MorphMarkerOptions = {
  /**
   * Tells whether a non-dotted tag is a block tag (closed by `@end`).
   * The Edge plugin passes the registry of registered tags. Dotted tags
   * (`@ui.button(...)`, components used as tags) are always blocks.
   */
  isBlockTag?: (name: string) => boolean
}

/**
 * Tokenize and rewrite Edge template directives to inject morph HTML comment markers
 * around conditional branches and loops.
 *
 * Every block tag is tracked, not only the morph ones: an `@end` closes the
 * innermost open block, so a component tag such as `@ui.menuItem(...)` nested
 * in an `@if` must be on the stack, or its `@end` would close the `@if` and
 * leave the markers unbalanced. Self-closing tags (`@!name(...)`) open nothing.
 */
export function processMorphMarkers(template: string, options: MorphMarkerOptions = {}): string {
  const isBlockTag = options.isBlockTag ?? ((name: string) => DEFAULT_BLOCK_TAGS.includes(name))
  const directiveRegex = /(?<![@\w])@(!?)(else\s+if\b|[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*)/g

  const stack: string[] = []
  let result = ''
  let lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = directiveRegex.exec(template)) !== null) {
    const selfClosing = match[1] === '!'
    const tagName = match[2].replace(/\s+/g, '') // normalizes 'else if' to 'elseif'
    const index = match.index
    const tagEndIndex = index + match[0].length
    let callEndIndex = extractDirectiveCall(template, tagEndIndex)
    const hasCall = callEndIndex !== tagEndIndex

    /**
     * Edge treats a "~" right after a directive as a newline trim marker
     * (e.g. "@each(node in nodes)~"). Keep it glued to the directive,
     * otherwise the injected marker separates them and Edge outputs the
     * tilde as literal text.
     */
    if (template[callEndIndex] === '~') {
      callEndIndex++
    }

    const fullMatch = template.slice(index, callEndIndex)

    result += template.slice(lastIndex, index)

    if (selfClosing) {
      result += fullMatch
    } else if (MORPH_START_TAGS.includes(tagName) && hasCall) {
      stack.push(tagName)
      result += `${fullMatch}\n${BLOCK_START_MARKER}`
    } else if (tagName === 'elseif' || tagName === 'else') {
      result += `${BLOCK_END_MARKER}\n${fullMatch}\n${BLOCK_START_MARKER}`
    } else if (
      tagName === 'endif' ||
      tagName === 'endunless' ||
      tagName === 'endeach' ||
      tagName === 'endfor'
    ) {
      stack.pop()
      result += `${BLOCK_END_MARKER}\n${fullMatch}`
    } else if (tagName === 'end') {
      const top = stack.pop()
      if (top && MORPH_START_TAGS.includes(top)) {
        result += `${BLOCK_END_MARKER}\n${fullMatch}`
      } else {
        result += fullMatch
      }
    } else if (hasCall && (tagName.includes('.') || isBlockTag(tagName))) {
      // Other block tags: components as tags, slot, component, island, persist…
      stack.push(tagName)
      result += fullMatch
    } else {
      // Inline tags (@include, @let, @svg…) and plain text such as "@handle"
      result += fullMatch
    }

    lastIndex = callEndIndex
    directiveRegex.lastIndex = callEndIndex
  }

  result += template.slice(lastIndex)
  return result
}
