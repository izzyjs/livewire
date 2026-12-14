import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { LivewireDevtools } from './devtools.js'
import type { RequestProfiler } from './profiler.js'
import { commandArgv, type DevtoolsPanel } from './panel.js'
import type { CommandRunner } from './commands.js'
import { listRoutes, type RouteRow } from './routes.js'
import type { Issue } from './rules.js'

export interface CoreOptions {
  appRoot: string
  classNamespace: string
  doctor: { skip: string[]; visit: string[] }
  /** Where `livewire:doctor` writes its report, relative to the app root. */
  doctorReport: string
  router: {
    toJSON(): Record<string, any[]>
    match(uri: string, method: string, decode: boolean, hostname?: string | null): any
  }
  /** Lifecycle and queries of each request (the Timeline and this page's card). */
  profiler?: RequestProfiler
  /** Whether a Lucid connection reports its queries; null without Lucid. */
  queriesOn?: () => boolean | null
  /** Where axe-core is installed in the app, for the Accessibility tab. */
  resolveAxe?: () => string | null
  /** Class file, locked and computed properties of a component (the Components tab). */
  componentMeta?: (name: string) => Promise<unknown>
}

/** Packages whose version the Overview shows, when the app has them. */
const PACKAGES: Array<[string, string]> = [
  ['@adonisjs/core', 'AdonisJS'],
  ['adonisjs-livewire', 'adonisjs-livewire'],
  ['edge.js', 'Edge'],
  ['@adonisjs/lucid', 'Lucid'],
  ['@izzyjs/ui', '@izzyjs/ui'],
  ['vite', 'Vite'],
]

export function installedVersion(appRoot: string, name: string): string | null {
  try {
    return JSON.parse(readFileSync(join(appRoot, 'node_modules', name, 'package.json'), 'utf-8'))
      .version
  } catch {
    return null
  }
}

function countFiles(dir: string, test: (name: string) => boolean): number {
  if (!existsSync(dir)) return 0
  let count = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) count += countFiles(join(dir, entry.name), test)
    else if (test(entry.name)) count++
  }
  return count
}

function readJson(file: string): any {
  try {
    return JSON.parse(readFileSync(file, 'utf-8'))
  } catch {
    return null
  }
}

/** The route that serves a path, as the Routes tab lists it. */
function routeFor(rows: RouteRow[], options: CoreOptions, path: string, method = 'GET') {
  let matched: any = null
  try {
    matched = options.router.match(path, method, false)
  } catch {}
  if (!matched?.route) return null
  return (
    rows.find(
      (row) =>
        row.pattern === matched.route.pattern &&
        row.methods.includes(method) &&
        row.domain === (matched.route.domain ?? 'root')
    ) ??
    rows.find((row) => row.pattern === matched.route.pattern && row.methods.includes(method)) ??
    null
  )
}

/** The data of the Overview tab. */
export async function overview(
  panel: DevtoolsPanel,
  devtools: LivewireDevtools,
  options: CoreOptions,
  path?: string
) {
  const rows = await listRoutes(options.router, options)
  const versions = PACKAGES.map(([name, label]) => ({
    name,
    label,
    version: installedVersion(options.appRoot, name),
  })).filter((entry) => entry.version)
  versions.push({ name: 'node', label: 'Node.js', version: process.versions.node })

  const classDir = isAbsolute(options.classNamespace)
    ? options.classNamespace
    : join(options.appRoot, options.classNamespace)
  const report = readJson(join(options.appRoot, options.doctorReport))

  return {
    versions,
    counts: {
      components: countFiles(
        classDir,
        (name) => /\.(ts|js)$/.test(name) && !name.endsWith('.d.ts')
      ),
      routes: rows.filter((row) => !row.internal).length,
      issues: devtools.summary(),
    },
    doctor: report
      ? {
          at: report.generatedAt ?? null,
          summary: report.summary ?? { errors: 0, warnings: 0 },
          pages: Array.isArray(report.pages) ? report.pages.length : null,
          file: options.doctorReport,
        }
      : null,
    request: path ? routeFor(rows, options, path) : null,
    page: path && options.profiler ? options.profiler.latestPage(path) : null,
    queries: options.queriesOn?.() ?? null,
    sections: await panel.overviewSections(),
  }
}

/**
 * The built-in tabs, server functions and commands: Overview, Issues,
 * Timeline, Components, Routes and Commands, and `livewire:doctor`.
 */
export function registerCore(
  panel: DevtoolsPanel,
  devtools: LivewireDevtools,
  runner: CommandRunner,
  options: CoreOptions
) {
  panel
    .registerBuiltinTab({ id: 'overview', title: 'Overview', order: 10 })
    .registerBuiltinTab({ id: 'issues', title: 'Issues', order: 20 })
    .registerBuiltinTab({ id: 'timeline', title: 'Timeline', order: 30 })
    .registerBuiltinTab({ id: 'components', title: 'Components', order: 40 })
    .registerBuiltinTab({ id: 'a11y', title: 'Accessibility', order: 45 })
    .registerBuiltinTab({ id: 'routes', title: 'Routes', order: 50 })
    .registerBuiltinTab({ id: 'commands', title: 'Commands', order: 60 })

  panel.rpc('livewire:overview', (input: any) =>
    overview(panel, devtools, options, typeof input?.path === 'string' ? input.path : undefined)
  )
  panel.rpc('livewire:routes', () => listRoutes(options.router, options))
  panel.rpc('livewire:a11y', () => {
    const file = options.resolveAxe?.() ?? null
    return {
      available: Boolean(file),
      version: file ? installedVersion(options.appRoot, 'axe-core') : null,
    }
  })

  // State the browser saw an update throw away (an open menu, the focus, a typed value)
  panel.rpc('livewire:issues.browser', (input: any) => {
    const text = (value: unknown, max = 300) =>
      typeof value === 'string' ? value.slice(0, max) : undefined
    const issues = (Array.isArray(input?.issues) ? input.issues.slice(0, 20) : [])
      .filter((issue: any) => issue?.rule === 'livewire/recreated-element')
      .map((issue: any) => ({
        rule: 'livewire/recreated-element',
        level: 'warning' as const,
        message: text(issue.message) ?? 'An element lost its state on an update',
        why: 'Livewire threw this element away and put a new one in its place, so what the browser gave it (open, focus, typed text) is gone. It happens when the id or wire:key of the element, or of one around it, changes between renders.',
        fix: 'Give the element and the ones around it fixed ids or a wire:key. To keep state across updates on purpose, keep it on the server (entangle it with a property).',
        found: text(issue.found, 200),
        component: text(issue.component, 100),
        action: text(issue.action, 200),
        url: text(issue.url, 500),
      }))
    return { added: devtools.report(issues, 'update').length }
  })

  const componentMeta = options.componentMeta
  if (componentMeta) {
    panel.rpc('livewire:components.meta', async (input: any) => {
      const names = Array.isArray(input?.names) ? input.names.slice(0, 50) : []
      return Promise.all(
        names
          .filter((name: unknown) => typeof name === 'string' && /^[\w.:/-]{1,200}$/.test(name))
          .map((name: string) => componentMeta(name))
      )
    })
  }

  const profiler = options.profiler
  if (profiler) {
    panel.rpc('livewire:requests', () => ({
      requests: profiler.list(),
      queries: options.queriesOn?.() ?? null,
      thresholds: { slow: profiler.options.slow, repeated: profiler.options.repeated },
    }))
    panel.rpc('livewire:requests.get', (input: any) => {
      const profile = profiler.get(String(input?.id ?? ''))
      if (!profile) throw new Error('This request is no longer kept')
      return { ...profile, queriesOn: options.queriesOn?.() ?? null }
    })
    panel.rpc('livewire:requests.clear', () => {
      profiler.clear()
      return { cleared: true }
    })
  }

  panel.registerCommand({
    name: 'livewire:doctor',
    title: 'livewire:doctor',
    source: 'adonisjs-livewire',
    description:
      'Renders every GET route without parameters, plays a $refresh on each Livewire component and checks all templates. Its issues show in the Issues tab.',
  })

  panel.rpc('livewire:commands', () => ({
    commands: panel.commands(),
    running: runner.running?.id ?? null,
    runs: runner.runs(),
  }))
  panel.rpc('livewire:commands.run', (input: any) => {
    const command = panel.command(String(input?.name ?? ''))
    if (!command) throw new Error('This command is not available from the panel')
    const variant =
      input?.variant === undefined || input?.variant === null ? undefined : Number(input.variant)
    const argv = commandArgv(command, input?.args, variant)
    if (typeof argv === 'string') throw new Error(argv)
    const run = runner.start(argv)
    if (typeof run === 'string') throw new Error(run)
    return run
  })
  panel.rpc('livewire:commands.stop', () => {
    runner.stop()
    return { stopped: true }
  })

  // What the doctor found joins the Issues tab once it ends
  runner.onExit((run) => {
    if (run.name !== 'livewire:doctor') return
    const report = readJson(join(options.appRoot, options.doctorReport))
    if (!Array.isArray(report?.issues)) return
    const bySource = new Map<string, Issue[]>()
    for (const issue of report.issues) {
      const source = ['page', 'update', 'template'].includes(issue.source) ? issue.source : 'page'
      const rest: Issue = { ...issue }
      for (const key of ['id', 'source', 'count', 'lastSeen']) delete (rest as any)[key]
      bySource.set(source, [...(bySource.get(source) ?? []), rest])
    }
    for (const [source, issues] of bySource) devtools.report(issues, source as any)
  })
}
