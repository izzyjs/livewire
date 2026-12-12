import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Issue } from './rules.js'

/** `@name(` or `@!a.b(` after something that is not part of a word, an email or `@@`. */
const INLINE_TAG = /(^|[^\w@.!])@!?([A-Za-z]\w*(?:\.[A-Za-z]\w*)*)\s*\(/g

/** CSS at-rules written with a parenthesis right after them. */
const CSS_AT_RULES = new Set([
  'media',
  'supports',
  'container',
  'layer',
  'import',
  'document',
  'scope',
  'starting-style',
  'page',
])

interface SourceFile {
  path: string
  mtime: number
  lines: string[]
}

/**
 * The app's Edge templates, read on demand and cached until they change, to
 * point an issue at the template line it comes from.
 */
export class TemplateSources {
  #files = new Map<string, SourceFile>()

  constructor(
    protected appRoot: string,
    protected viewsDir: string
  ) {}

  #walk(dir: string, out: string[] = []): string[] {
    let entries: string[] = []
    try {
      entries = readdirSync(dir)
    } catch {
      return out
    }
    for (const entry of entries) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue
      const path = join(dir, entry)
      let stat
      try {
        stat = statSync(path)
      } catch {
        continue
      }
      if (stat.isDirectory()) this.#walk(path, out)
      else if (entry.endsWith('.edge')) out.push(path)
    }
    return out
  }

  /** Every template, freshly read when it changed on disk. */
  files(dir = this.viewsDir): SourceFile[] {
    return this.#walk(dir).map((path) => {
      const mtime = statSync(path).mtimeMs
      const cached = this.#files.get(path)
      if (cached && cached.mtime === mtime) return cached
      const file = { path, mtime, lines: readFileSync(path, 'utf-8').split('\n') }
      this.#files.set(path, file)
      return file
    })
  }

  relative(path: string): string {
    return relative(this.appRoot, path).split('\\').join('/')
  }

  /**
   * The first template line containing `text`. Files under the `prefer`
   * paths are searched first, in that order (a component's own template,
   * then the Livewire folder).
   */
  locate(text: string, prefer: string | string[] = []): { file: string; line: number } | undefined {
    const needle = text.trim().slice(0, 60)
    if (needle.length < 4) return
    const order = typeof prefer === 'string' ? [prefer] : prefer
    const rank = (path: string) => {
      const index = order.findIndex((prefix) => path.startsWith(prefix))
      return index === -1 ? order.length : index
    }
    const files = this.files().sort((a, b) => rank(a.path) - rank(b.path))
    for (const file of files) {
      const index = file.lines.findIndex((line) => line.includes(needle))
      if (index !== -1) return { file: this.relative(file.path), line: index + 1 }
    }
  }

  /**
   * `@each` loops in Livewire templates whose rows have no `wire:key`. Without
   * one Livewire pairs rows by position, so after a row is added, removed or
   * moved it updates the wrong one.
   */
  findEachWithoutKey(livewireDir: string): Issue[] {
    const issues: Issue[] = []
    for (const file of this.files(livewireDir)) {
      file.lines.forEach((line, index) => {
        if (!/^\s*@each\s*\(/.test(line)) return
        const row = this.#firstRow(file.lines, index + 1)
        if (!row || /wire:key/.test(row.text)) return
        issues.push({
          rule: 'livewire/each-without-key',
          level: 'warning',
          message: '@each without wire:key',
          why: 'Rows rendered by @each have no wire:key. When a row is added, removed or moved, Livewire pairs rows by position and can update the wrong one.',
          fix: 'Add wire:key with the row id to the first element inside @each, e.g. wire:key="deal-{{ deal.id }}".',
          found: row.text.trim().slice(0, 120),
          file: this.relative(file.path),
          line: row.line,
        })
      })
    }
    return issues
  }

  /**
   * Edge tags that do not start their line. Edge only reads a tag at the start
   * of a line, so `<span>@svg('x')</span>` prints `@svg('x')` as text. Found
   * in the template itself, so branches no render reached are covered too.
   */
  findInlineTags(dir = this.viewsDir): Issue[] {
    const issues: Issue[] = []
    for (const file of this.files(dir)) {
      let raw: string | undefined
      let comment = false
      file.lines.forEach((line, index) => {
        // Skip <script>, <style> and {{-- --}} blocks, where @name( is not Edge
        let text = line
        if (comment) {
          const end = text.indexOf('--}}')
          if (end === -1) return
          comment = false
          text = ' '.repeat(end + 4) + text.slice(end + 4)
        }
        text = text.replace(/\{\{--.*?--\}\}/g, (m) => ' '.repeat(m.length))
        const open = text.indexOf('{{--')
        if (open !== -1) {
          comment = true
          text = text.slice(0, open)
        }
        if (raw) {
          if (new RegExp(`</${raw}\\s*>`, 'i').test(text)) raw = undefined
          return
        }
        const block = /<(script|style)\b[^>]*>/i.exec(text)
        if (block && !new RegExp(`</${block[1]}\\s*>`, 'i').test(text.slice(block.index))) {
          raw = block[1].toLowerCase()
        }

        const start = text.length - text.trimStart().length
        for (const match of text.matchAll(INLINE_TAG)) {
          const at = match.index! + match[1].length
          if (at <= start) continue
          if (CSS_AT_RULES.has(match[2].toLowerCase())) continue
          if (block && at > block.index) continue
          const found = text.slice(at, at + 80).trim()
          issues.push({
            rule: 'edge/tag-as-text',
            level: 'error',
            message: `@${match[2]} is not at the start of its line, Edge prints it as text`,
            why: 'Edge only reads a tag at the start of a line (spaces before it are fine). Anywhere else the tag and its arguments are sent to the browser as plain text.',
            fix: 'Put the tag on its own line.',
            found,
            file: this.relative(file.path),
            line: index + 1,
          })
        }
      })
    }
    return issues
  }

  /** The first element or component a loop body renders, skipping @let, @if and comments. */
  #firstRow(lines: string[], from: number): { text: string; line: number } | undefined {
    for (let i = from; i < Math.min(lines.length, from + 12); i++) {
      const text = lines[i].trim()
      if (
        !text ||
        text.startsWith('{{--') ||
        /^@(let|assign|if|elseif|else|unless|eval)\b/.test(text)
      )
        continue
      if (/^@end\b/.test(text)) return
      if (text.startsWith('<') || /^@!?[\w.]+\(/.test(text)) {
        // A start tag can span lines: read up to its end
        let tag = text
        let k = i
        const open = () =>
          text.startsWith('<')
            ? !tag.includes('>')
            : (tag.match(/\(/g) ?? []).length > (tag.match(/\)/g) ?? []).length
        while (open() && k < i + 8) tag += ' ' + (lines[++k] ?? '').trim()
        return { text: tag, line: i + 1 }
      }
      return
    }
  }
}
