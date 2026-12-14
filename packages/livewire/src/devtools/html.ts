/**
 * A small, forgiving HTML scanner for the devtools checks. It is not a full
 * parser: it splits the markup into start tags, end tags, text and comments,
 * which is all the checks need, and never throws on broken markup.
 */

export interface StartTag {
  type: 'start'
  name: string
  attrs: Record<string, string>
  selfClosing: boolean
  start: number
  end: number
}

export interface EndTag {
  type: 'end'
  name: string
  start: number
  end: number
}

export interface TextNode {
  type: 'text'
  text: string
  /** Names of the open elements around this text, outermost first. */
  parents: string[]
  start: number
}

export type Token = StartTag | EndTag | TextNode | { type: 'comment'; start: number; end: number }

export const VOID = new Set([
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
  'source',
  'track',
  'wbr',
])

/** Elements whose content is raw text (not markup). */
const RAW = new Set(['script', 'style', 'textarea', 'title'])

const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

export function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, '&')
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  ATTR.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = ATTR.exec(source))) {
    const name = match[1].toLowerCase()
    if (name in attrs) continue
    attrs[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '')
  }
  return attrs
}

export function tokenize(html: string): Token[] {
  const tokens: Token[] = []
  const stack: string[] = []
  let i = 0

  const pushText = (from: number, to: number) => {
    if (to > from)
      tokens.push({ type: 'text', text: html.slice(from, to), parents: [...stack], start: from })
  }

  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      pushText(i, html.length)
      break
    }
    pushText(i, lt)

    if (html.startsWith('<!--', lt)) {
      const close = html.indexOf('-->', lt + 4)
      const end = close === -1 ? html.length : close + 3
      tokens.push({ type: 'comment', start: lt, end })
      i = end
      continue
    }

    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const close = html.indexOf('>', lt)
      i = close === -1 ? html.length : close + 1
      continue
    }

    const endMatch = /^<\/([a-zA-Z][\w:-]*)\s*>/.exec(html.slice(lt, lt + 200))
    if (endMatch) {
      const name = endMatch[1].toLowerCase()
      const end = lt + endMatch[0].length
      tokens.push({ type: 'end', name, start: lt, end })
      const at = stack.lastIndexOf(name)
      if (at !== -1) stack.length = at
      i = end
      continue
    }

    const nameMatch = /^<([a-zA-Z][\w:.-]*)/.exec(html.slice(lt, lt + 200))
    if (!nameMatch) {
      pushText(lt, lt + 1)
      i = lt + 1
      continue
    }

    // Find the end of the start tag, skipping quoted attribute values
    let j = lt + nameMatch[0].length
    let quote: string | null = null
    while (j < html.length) {
      const char = html[j]
      if (quote) {
        if (char === quote) quote = null
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
      j++
    }
    const end = Math.min(j + 1, html.length)
    const name = nameMatch[1].toLowerCase()
    const inner = html.slice(lt + nameMatch[0].length, j)
    const selfClosing = inner.trimEnd().endsWith('/') || VOID.has(name)
    tokens.push({ type: 'start', name, attrs: parseAttrs(inner), selfClosing, start: lt, end })
    i = end

    if (selfClosing) continue

    if (RAW.has(name)) {
      const close = html.toLowerCase().indexOf(`</${name}`, i)
      const stop = close === -1 ? html.length : close
      stack.push(name)
      pushText(i, stop)
      stack.pop()
      i = stop
      continue
    }
    stack.push(name)
  }

  return tokens
}

/**
 * The markup of the element starting at `startIndex` (a start tag), up to its
 * matching end tag.
 */
export function outerHtml(html: string, tokens: Token[], startIndex: number): string {
  const first = tokens[startIndex] as StartTag
  if (first.selfClosing) return html.slice(first.start, first.end)
  let depth = 0
  for (let k = startIndex; k < tokens.length; k++) {
    const token = tokens[k]
    if (token.type === 'start' && token.name === first.name && !token.selfClosing) depth++
    if (token.type === 'end' && token.name === first.name) {
      depth--
      if (depth === 0) return html.slice(first.start, token.end)
    }
  }
  return html.slice(first.start)
}
