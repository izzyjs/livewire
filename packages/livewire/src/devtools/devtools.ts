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

export interface ReportedIssue extends Issue {
  /** How many times it was seen. */
  count: number
}

const PALETTE = {
  red: (s: string) => `\u001b[31m${s}\u001b[39m`,
  yellow: (s: string) => `\u001b[33m${s}\u001b[39m`,
  cyan: (s: string) => `\u001b[36m${s}\u001b[39m`,
  dim: (s: string) => `\u001b[2m${s}\u001b[22m`,
  bold: (s: string) => `\u001b[1m${s}\u001b[22m`,
}
const PLAIN = { red: String, yellow: String, cyan: String, dim: String, bold: String }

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

  /** Adds issues; returns the ones not seen before. */
  report(issues: Issue[]): Issue[] {
    const fresh: Issue[] = []
    for (const raw of issues) {
      const issue = this.#locate(raw)
      // One entry per problem: a component shown on many pages counts once, and an
      // unstable id is the same problem whatever random ids it got this time
      const where = issue.file ?? issue.component ?? issue.url
      const what =
        issue.rule === 'edge/tag-as-text' && issue.file
          ? ''
          : issue.rule === 'livewire/unstable-id'
            ? issue.message
            : issue.found ?? issue.message
      const key = [issue.rule, where, issue.line, what].join('|')
      const existing = this.#issues.get(key)
      if (existing) {
        existing.count++
        continue
      }
      this.#issues.set(key, { ...issue, count: 1 })
      fresh.push(issue)
    }
    if (fresh.length) {
      if (this.options.print) {
        const write = this.options.write ?? ((text: string) => process.stderr.write(text))
        write('\n' + fresh.map((issue) => formatIssue(issue)).join('\n\n') + '\n')
        if (this.options.reportFile) {
          write(colors().dim(`  details: ${this.sources.relative(this.options.reportFile)}`) + '\n')
        }
      }
      this.#scheduleWrite()
    }
    return fresh
  }

  /** A full page: Edge tags shown as text, duplicate ids. Remembers its components. */
  checkPage(url: string, html: string): Issue[] {
    const found = checkHtml(html).map((issue) => ({ ...issue, url }))
    for (const component of extractComponents(html)) {
      if (component.id) this.#baselines.set(component.id, component.html)
    }
    return this.report(found)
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
    return this.report(found)
  }

  /** Template checks that need no render: tags not at the start of a line, @each without wire:key. */
  checkTemplates(): Issue[] {
    return this.report([
      ...this.sources.findInlineTags(),
      ...this.sources.findEachWithoutKey(this.options.livewireDir),
    ])
  }

  toJSON() {
    return {
      generatedAt: new Date().toISOString(),
      summary: this.summary(),
      issues: this.issues,
    }
  }

  writeReport(file = this.options.reportFile) {
    if (!file) return
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(this.toJSON(), null, 2) + '\n')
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
