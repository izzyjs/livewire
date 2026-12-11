import { readFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import type { LivewireDevtools } from '../devtools/devtools.js'
import { formatIssue } from '../devtools/devtools.js'
import type { Issue } from '../devtools/rules.js'
import { TemplateSources } from '../devtools/sources.js'

export interface LivewireViteOptions {
  /** Edge views folder, relative to the Vite root. */
  views?: string
  /** Livewire templates folder, relative to the Vite root. */
  livewire?: string
  /** Show template errors in Vite's error overlay. */
  overlay?: boolean
}

/** The part of Vite's dev server this plugin uses, so Vite stays an optional dependency. */
interface DevServer {
  config: {
    root: string
    logger: {
      info(message: string, options?: { timestamp?: boolean }): void
      warn(message: string, options?: { timestamp?: boolean }): void
      error(message: string, options?: { timestamp?: boolean }): void
    }
  }
  watcher: { on(event: 'add' | 'change' | 'unlink', listener: (file: string) => void): unknown }
  ws: {
    send(payload: Record<string, unknown>): void
    on(event: 'connection', listener: () => void): unknown
  }
}

/** The devtools of the Adonis server, when Vite runs in its process (`node ace serve`). */
function serverDevtools(): LivewireDevtools | undefined {
  return (globalThis as any).__adonisLivewireDevtools
}

/** A few template lines around the issue, the way Vite shows code in its overlay. */
function codeFrame(file: string, line: number, found = ''): string {
  let lines: string[]
  try {
    lines = readFileSync(file, 'utf-8').split('\n')
  } catch {
    return ''
  }
  const from = Math.max(1, line - 2)
  const to = Math.min(lines.length, line + 2)
  const width = String(to).length
  const out: string[] = []
  for (let n = from; n <= to; n++) {
    out.push(`${n === line ? '>' : ' '} ${String(n).padStart(width)} | ${lines[n - 1]}`)
    if (n === line) {
      const text = lines[n - 1]
      const at = found ? text.indexOf(found.slice(0, 12)) : -1
      const column = at === -1 ? text.indexOf('@') : at
      out.push(`  ${' '.repeat(width)} | ${' '.repeat(Math.max(0, column))}^`)
    }
  }
  return out.join('\n')
}

/** Vite's error payload for an issue: shown in the overlay, with a link to the file. */
export function overlayError(issue: Issue, root: string) {
  const file = issue.file ? (isAbsolute(issue.file) ? issue.file : join(root, issue.file)) : ''
  return {
    type: 'error',
    err: {
      plugin: 'adonisjs-livewire',
      message: `${issue.message}\n\n${issue.why}\n\nFix: ${issue.fix}`,
      id: file,
      frame: file && issue.line ? codeFrame(file, issue.line, issue.found) : issue.found ?? '',
      stack: '',
      loc: file && issue.line ? { file, line: issue.line, column: 1 } : undefined,
    },
  }
}

const keyOf = (issue: Issue) => [issue.rule, issue.file, issue.line, issue.found].join('|')

/**
 * Checks Edge templates as they are saved: a tag that is not at the start of
 * its line (printed as text by Edge), `@each` without `wire:key`. Problems
 * show in the terminal, in the Livewire devtools panel and, for errors, in
 * Vite's error overlay.
 *
 * ```ts
 * // vite.config.ts
 * import livewire from 'adonisjs-livewire/vite'
 *
 * export default defineConfig({ plugins: [adonisjs({ ... }), livewire()] })
 * ```
 */
export default function livewire(options: LivewireViteOptions = {}) {
  return {
    name: 'adonisjs-livewire:devtools',
    apply: 'serve' as const,

    configureServer(server: DevServer) {
      const root = server.config.root
      const viewsDir = resolve(root, options.views ?? 'resources/views')
      const livewireDir = resolve(root, options.livewire ?? 'resources/views/livewire')
      const logger = server.config.logger
      const overlay = options.overlay ?? true

      // Used when Vite runs on its own, without the Adonis server's devtools
      const sources = new TemplateSources(root, viewsDir)
      const standalone = () => [
        ...sources.findInlineTags(),
        ...sources.findEachWithoutKey(livewireDir),
      ]
      let known = new Map<string, Issue>()

      /** Checks the templates; returns the errors to show in the overlay. */
      const check = (print: boolean): Issue[] => {
        const devtools = serverDevtools()
        if (devtools) {
          // Prints new and fixed issues once, and updates the browser panel
          devtools.checkTemplates()
          return devtools.issues.filter((issue) => issue.level === 'error' && issue.file)
        }
        const found = standalone()
        const next = new Map(found.map((issue) => [keyOf(issue), issue]))
        if (print) {
          for (const [key, issue] of next) {
            if (known.has(key)) continue
            const log = issue.level === 'error' ? logger.error : logger.warn
            log.call(logger, formatIssue(issue), { timestamp: true })
          }
          for (const [key, issue] of known) {
            if (!next.has(key)) {
              logger.info(`✔ livewire  fixed: ${issue.message} ${issue.file}:${issue.line}`, {
                timestamp: true,
              })
            }
          }
        }
        known = next
        return found.filter((issue) => issue.level === 'error')
      }

      let errors: Issue[] = []
      const showOverlay = () => {
        if (overlay && errors.length) server.ws.send(overlayError(errors[0], root))
      }

      // The first check prints nothing: the Adonis server reports what it finds on boot
      setTimeout(() => {
        try {
          errors = check(false)
        } catch {}
      }, 0)

      const onFile = (file: string) => {
        if (!file.endsWith('.edge') || !resolve(file).startsWith(viewsDir)) return
        try {
          errors = check(true)
        } catch {
          return
        }
        // Edge changes reload the page: the overlay is sent again once it reconnects
        setTimeout(showOverlay, 50)
      }
      server.watcher.on('change', onFile)
      server.watcher.on('add', onFile)
      server.watcher.on('unlink', onFile)

      // Each page load opens a new connection: keep the overlay up until the error is fixed
      server.ws.on('connection', () => setTimeout(showOverlay, 100))
    },
  }
}
