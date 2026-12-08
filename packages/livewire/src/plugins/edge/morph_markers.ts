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
 * Tokenize and rewrite Edge template directives to inject morph HTML comment markers
 * around conditional branches and loops.
 */
export function processMorphMarkers(template: string): string {
  const directiveRegex =
    /(?<!@)@(if|unless|each|for|elseif|else\s+if|else|endif|endunless|endeach|endfor|slot|component|island|persist|teleport|end)\b/g

  const stack: string[] = []
  let result = ''
  let lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = directiveRegex.exec(template)) !== null) {
    const rawTagName = match[1]
    const tagName = rawTagName.replace(/\s+/g, '') // normalizes 'else if' to 'elseif'
    const index = match.index
    const tagEndIndex = index + match[0].length
    let callEndIndex = extractDirectiveCall(template, tagEndIndex)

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

    if (MORPH_START_TAGS.includes(tagName)) {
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
    } else {
      // Other block tags like slot, component, island, persist, teleport
      stack.push(tagName)
      result += fullMatch
    }

    lastIndex = callEndIndex
    directiveRegex.lastIndex = callEndIndex
  }

  result += template.slice(lastIndex)
  return result
}
