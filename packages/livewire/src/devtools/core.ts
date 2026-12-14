import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type { LivewireDevtools } from './devtools.js'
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
    .registerBuiltinTab({ id: 'routes', title: 'Routes', order: 50 })
    .registerBuiltinTab({ id: 'commands', title: 'Commands', order: 60 })

  panel.rpc('livewire:overview', (input: any) =>
    overview(panel, devtools, options, typeof input?.path === 'string' ? input.path : undefined)
  )
  panel.rpc('livewire:routes', () => listRoutes(options.router, options))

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
