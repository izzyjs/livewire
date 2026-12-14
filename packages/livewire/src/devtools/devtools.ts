import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkHtml, extractComponents, findUnstableIds, type Issue } from './rules.js'
import { TemplateSources } from './sources.js'

export interface DevtoolsOptions {
  /** App root, absolute. */
  appRoot: string
  /** Edge views folder, absolute. */
  viewsDir: string
  /** Livewire templates folder, absolute. */
  livewireDir: string
  /** JSON report, absolute. `false` writes none. */
  reportFile: string | false
  /** Print new issues as they are found. */
  print: boolean
  write?: (text: string) => void
}

/** Where an issue was found: a rendered page, a Livewire update or a template file. */
export type IssueSource = 'page' | 'update' | 'template'

export interface ReportedIssue extends Issue {
  /** Stable for the same problem, e.g. to follow it in the browser panel. */
  id: string
  source: IssueSource
  /** How many times it was seen. */
  count: number
  lastSeen: string
}

const PALETTE = {
  red: (s: string) => `\u001b[31m${s}\u001b[39m`,
  green: (s: string) => `\u001b[32m${s}\u001b[39m`,
  yellow: (s: string) => `\u001b[33m${s}\u001b[39m`,
  cyan: (s: string) => `\u001b[36m${s}\u001b[39m`,
  dim: (s: string) => `\u001b[2m${s}\u001b[22m`,
  bold: (s: string) => `\u001b[1m${s}\u001b[22m`,
}
const PLAIN = {
  red: String,
  green: String,
  yellow: String,
  cyan: String,
  dim: String,
  bold: String,
}

function colors() {
  if (process.env.NO_COLOR) return PLAIN
  if (process.env.FORCE_COLOR || process.stderr.isTTY) return PALETTE
  return PLAIN
}

/** One issue as terminal lines. */
export function formatIssue(issue: Issue, c = colors()): string {
  const mark =
    issue.level === 'error' ? c.red(c.bold('✖ livewire')) : c.yellow(c.bold('⚠ livewire'))
  const lines = [`${mark}  ${issue.message}`]
  if (issue.file) lines.push(`  ${c.cyan(`${issue.file}${issue.line ? `:${issue.line}` : ''}`)}`)
  const where = [issue.url, issue.component, issue.action].filter(Boolean).join(' · ')
  if (where) lines.push(`  ${c.dim(where)}`)
  if (issue.found) lines.push(`  ${c.dim('found')}  ${issue.found}`)
  lines.push(`  ${c.dim('fix')}    ${issue.fix}`)
  return lines.join('\n')
}

/**
 * Collects problems found in rendered pages and Livewire updates: points each
 * at its template line, keeps one entry per problem, prints new ones and
 * keeps a JSON report agents can read.
 */
export class LivewireDevtools {
  readonly sources: TemplateSources
  #issues = new Map<string, ReportedIssue>()
  #baselines = new Map<string, string>()
  #writeTimer?: NodeJS.Timeout
  #changeTimer?: NodeJS.Timeout
  #listeners = new Set<() => void>()
  #templatesCheckedAt = 0

  constructor(public options: DevtoolsOptions) {
    this.sources = new TemplateSources(options.appRoot, options.viewsDir)
  }

  get issues(): ReportedIssue[] {
    return [...this.#issues.values()]
  }

  summary() {
    const issues = this.issues
    return {
      errors: issues.filter((issue) => issue.level === 'error').length,
      warnings: issues.filter((issue) => issue.level === 'warning').length,
    }
  }

  clear() {
    this.#issues.clear()
    this.#baselines.clear()
    this.#changed()
  }

  /** Calls `listener` (at most every 100ms) when issues are added, seen again or fixed. */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #changed() {
    if (!this.#listeners.size || this.#changeTimer) return
    this.#changeTimer = setTimeout(() => {
      this.#changeTimer = undefined
      for (const listener of this.#listeners) {
        try {
          listener()
        } catch {}
      }
    }, 100)
    this.#changeTimer.unref?.()
  }

  /** Where to look first for an issue's source: its component template, then the Livewire folder. */
  #preferred(issue: Issue): string[] {
    if (!issue.component) return []
    const { livewireDir } = this.options
    const name = issue.component.split('.').join('/')
    const snake = name.replace(/-/g, '_')
    return [
      ...new Set([join(livewireDir, `${name}.edge`), join(livewireDir, `${snake}.edge`)]),
    ].concat(livewireDir)
  }

  #locate(issue: Issue): Issue {
    if (issue.file) return issue
    const prefer = this.#preferred(issue)
    if (issue.rule === 'livewire/unstable-id') {
      const name = /name="([^"]+)"/.exec(issue.message)?.[1]
      if (name) {
        const found =
          this.sources.locate(`name: '${name}'`, prefer) ??
          this.sources.locate(`name="${name}"`, prefer)
        if (found) return { ...issue, ...found }
      }
      return issue
    }
    if (issue.found) {
      const found = this.sources.locate(issue.found, prefer)
      if (found) return { ...issue, ...found }
    }
    return issue
  }

  #key(issue: Issue): string {
    // One entry per problem: a component shown on many pages counts once, and an
    // unstable id is the same problem whatever random ids it got this time
    const where = issue.file ?? issue.component ?? issue.url
    const what =
      issue.rule === 'edge/tag-as-text' && issue.file
        ? ''
        : issue.rule === 'livewire/unstable-id'
          ? issue.message
          : issue.found ?? issue.message
    return [issue.rule, where, issue.line, what].join('|')
  }

  #write(text: string) {
    const write = this.options.write ?? ((chunk: string) => process.stderr.write(chunk))
    write(text)
  }

  /**
   * Adds issues and returns the ones not seen before. With `scope`, issues from
   * the same source matching it and not found this time are fixed: removed.
   */
  report(
    issues: Issue[],
    source: IssueSource = 'page',
    scope?: (issue: ReportedIssue) => boolean
  ): Issue[] {
    const fresh: Issue[] = []
    const seen = new Set<string>()
    const now = new Date().toISOString()
    for (const raw of issues) {
      const issue = this.#locate(raw)
      const key = this.#key(issue)
      seen.add(key)
      const existing = this.#issues.get(key)
      if (existing) {
        existing.count++
        existing.lastSeen = now
        continue
      }
      this.#issues.set(key, { ...issue, id: key, source, count: 1, lastSeen: now })
      fresh.push(issue)
    }

    const fixed: ReportedIssue[] = []
    if (scope) {
      for (const [key, issue] of this.#issues) {
        if (issue.source === source && !seen.has(key) && scope(issue)) {
          this.#issues.delete(key)
          fixed.push(issue)
        }
      }
    }

    if (this.options.print) {
      const c = colors()
      if (fresh.length) {
        this.#write('\n' + fresh.map((issue) => formatIssue(issue)).join('\n\n') + '\n')
        if (this.options.reportFile) {
          this.#write(c.dim(`  details: ${this.sources.relative(this.options.reportFile)}`) + '\n')
        }
      }
      for (const issue of fixed) {
        const where = issue.file
          ? ` ${c.dim(`${issue.file}${issue.line ? `:${issue.line}` : ''}`)}`
          : ''
        this.#write(`${c.green(c.bold('✔ livewire'))}  fixed: ${issue.message}${where}\n`)
      }
    }
    if (fresh.length || fixed.length) this.#scheduleWrite()
    if (issues.length || fixed.length) this.#changed()
    return fresh
  }

  /** A full page: Edge tags shown as text, duplicate ids. Remembers its components. */
  checkPage(url: string, html: string): Issue[] {
    const found = checkHtml(html).map((issue) => ({ ...issue, url }))
    for (const component of extractComponents(html)) {
      if (component.id) this.#baselines.set(component.id, component.html)
    }
    return this.report(found, 'page', (issue) => issue.url === url)
  }

  /** A component re-rendered by a Livewire update, compared with its previous render. */
  checkUpdate(
    url: string,
    component: { id: string; name: string; action?: string },
    html: string
  ): Issue[] {
    const context = { url, component: component.name, action: component.action }
    const found: Issue[] = checkHtml(html)
      .filter((issue) => issue.rule !== 'html/duplicate-id')
      .map((issue) => ({ ...issue, ...context }))
    const before = this.#baselines.get(component.id)
    if (before)
      found.push(...findUnstableIds(before, html).map((issue) => ({ ...issue, ...context })))
    this.#baselines.set(component.id, html)
    // Without an earlier render to compare with, unstable ids were not checked: keep them
    return this.report(
      found,
      'update',
      (issue) =>
        issue.component === component.name &&
        issue.url === url &&
        (before !== undefined || issue.rule !== 'livewire/unstable-id')
    )
  }

  /** Template checks that need no render: tags not at the start of a line, @each without wire:key. */
  checkTemplates(): Issue[] {
    this.#templatesCheckedAt = Date.now()
    return this.report(
      [
        ...this.sources.findInlineTags(),
        ...this.sources.findEachWithoutKey(this.options.livewireDir),
      ],
      'template',
      () => true
    )
  }

  /** `checkTemplates`, at most once per `interval` ms: templates change while the server runs. */
  checkTemplatesThrottled(interval = 1000): Issue[] {
    if (Date.now() - this.#templatesCheckedAt < interval) return []
    return this.checkTemplates()
  }

  toJSON<Extra extends Record<string, unknown>>(extra?: Extra) {
    return {
      generatedAt: new Date().toISOString(),
      summary: this.summary(),
      issues: this.issues,
      ...(extra ?? ({} as Extra)),
    }
  }

  /** Writes the JSON report, with `extra` keys (the doctor adds the pages it visited). */
  writeReport(file = this.options.reportFile, extra?: Record<string, unknown>) {
    if (!file) return
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(this.toJSON(extra), null, 2) + '\n')
  }

  #scheduleWrite() {
    if (!this.options.reportFile) return
    clearTimeout(this.#writeTimer)
    this.#writeTimer = setTimeout(() => {
      try {
        this.writeReport()
      } catch {}
    }, 200)
    this.#writeTimer.unref?.()
  }
}

/** Describes the action of a Livewire update for the report, e.g. `kind = "email"` or `save()`. */
export function describeAction(component: {
  updates?: Record<string, unknown>
  calls?: any[]
}): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(component.updates ?? {})) {
    parts.push(`${key} = ${JSON.stringify(value)}`.slice(0, 60))
  }
  for (const call of component.calls ?? []) {
    if (call?.method) parts.push(`${call.method}()`)
  }
  return parts.join(', ')
}

export function defaultReportFile(tmpPath: string) {
  return join(tmpPath, 'livewire-devtools.json')
}
