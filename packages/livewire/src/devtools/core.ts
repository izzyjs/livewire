import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { LivewireDevtools } from './devtools.js'
import type { RequestProfiler } from './profiler.js'
import type { RequestHistory } from './history.js'
import { RecordingStore, recordingTest } from './recordings.js'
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
  /** Requests kept across restarts (the History tab). */
  history?: RequestHistory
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
    .registerBuiltinTab({ id: 'history', title: 'History', order: 35 })
    .registerBuiltinTab({ id: 'recorder', title: 'Recorder', order: 38 })
    .registerBuiltinTab({ id: 'components', title: 'Components', order: 40 })
    .registerBuiltinTab({ id: 'a11y', title: 'Accessibility', order: 45 })
    .registerBuiltinTab({ id: 'routes', title: 'Routes', order: 50 })
    .registerBuiltinTab({ id: 'commands', title: 'Commands', order: 60 })

  panel.rpc('livewire:overview', (input: any) =>
    overview(panel, devtools, options, typeof input?.path === 'string' ? input.path : undefined)
  )
  panel.rpc('livewire:routes', () => listRoutes(options.router, options), {
    mcp: {
      name: 'get_routes',
      description:
        'Routes of the app: methods, pattern, name, handler, middleware, and whether livewire:doctor visits each one (or why not).',
    },
  })

  panel.rpc(
    'livewire:issues',
    (input: any) => {
      const limit = Math.min(Math.max(Number(input?.limit) || 50, 1), 200)
      const matches = devtools.issues.filter(
        (issue) =>
          (!input?.level || issue.level === input.level) &&
          (!input?.rule || issue.rule === input.rule) &&
          (!input?.file || issue.file === input.file) &&
          (!input?.url || issue.url === input.url)
      )
      // Errors first, then the most recent
      matches.sort(
        (a, b) =>
          Number(b.level === 'error') - Number(a.level === 'error') ||
          String(b.lastSeen).localeCompare(String(a.lastSeen))
      )
      return {
        summary: devtools.summary(),
        total: matches.length,
        issues: matches.slice(0, limit),
      }
    },
    {
      mcp: {
        name: 'get_issues',
        description:
          'Problems the dev server found in the pages, Livewire updates and Edge templates it saw: Edge tags printed as text, ids that change on every render, @each without wire:key, duplicate ids, elements an update threw away. Each issue says why it matters, how to fix it, and the template file and line when known. Errors first.',
        inputSchema: {
          type: 'object',
          properties: {
            level: { type: 'string', enum: ['error', 'warning'] },
            rule: { type: 'string', description: 'e.g. edge/tag-as-text' },
            file: { type: 'string', description: 'Template, relative to the app root' },
            url: { type: 'string', description: 'Page path where the issue was seen' },
            limit: { type: 'number', description: 'At most this many (default 50, max 200)' },
          },
        },
      },
    }
  )

  panel.rpc(
    'livewire:source',
    (input: any) => readSource(options.appRoot, input?.file, input?.line, input?.around),
    {
      mcp: {
        name: 'get_template_source',
        description:
          'Lines of a file of the app around a line, numbered, e.g. the template and line of an issue. Only files inside the app (not .env, node_modules or .git).',
        inputSchema: {
          type: 'object',
          properties: {
            file: { type: 'string', description: 'Path relative to the app root' },
            line: { type: 'number', description: 'Line to center on (1-based)' },
            around: { type: 'number', description: 'Lines before and after (default 10)' },
          },
          required: ['file'],
        },
      },
    }
  )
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
  panel.rpc(
    'livewire:components.list',
    async (input: any) => {
      const manifest = readJson(join(options.appRoot, '.adonisjs', 'livewire', 'components.json'))
      if (!manifest?.components)
        throw new Error(
          'No component manifest yet: it is written to .adonisjs/livewire/components.json by `node ace serve`.'
        )
      const name = typeof input?.name === 'string' ? input.name : null
      const entries = Object.values<any>(manifest.components).filter(
        (component) => !name || component.name === name
      )
      if (name && !entries.length) throw new Error(`No component named ${name}`)
      const components = await Promise.all(
        entries.map(async (component) => {
          const meta: any = componentMeta
            ? await componentMeta(component.name).catch(() => null)
            : null
          const types = (record: Record<string, any> = {}) =>
            Object.fromEntries(Object.entries(record).map(([key, type]) => [key, type?.text]))
          return {
            name: component.name,
            source: component.source,
            properties: types(component.props),
            methods: Object.fromEntries(
              Object.entries<any[]>(component.methods ?? {}).map(([key, args]) => [
                key,
                args.map((arg) => arg?.text),
              ])
            ),
            events: types(component.events),
            locked: meta?.locked ?? [],
            computed: meta?.computed ?? [],
          }
        })
      )
      return { components }
    },
    {
      mcp: {
        name: 'get_components',
        description:
          'Livewire components of the app: source file, public properties and their types, methods the browser can call with their argument types, events, and which properties are @locked or @computed.',
        inputSchema: {
          type: 'object',
          properties: { name: { type: 'string', description: 'Only this component' } },
        },
      },
    }
  )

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
    panel.rpc(
      'livewire:requests',
      (input: any) => {
        let requests = profiler.list()
        if (input?.kind) requests = requests.filter((request) => request.kind === input.kind)
        if (input?.path)
          requests = requests.filter((request) => request.url.split('?')[0] === input.path)
        if (input?.limit) requests = requests.slice(0, Math.max(Number(input.limit) || 0, 1))
        return {
          requests,
          queries: options.queriesOn?.() ?? null,
          thresholds: { slow: profiler.options.slow, repeated: profiler.options.repeated },
        }
      },
      {
        mcp: {
          name: 'get_requests',
          description:
            'The last requests the dev server answered, newest first: page loads and Livewire updates, with time, status, components, number of queries, slow queries and likely N+1. Call get_request with an id for the detail.',
          inputSchema: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['page', 'update', 'other'] },
              path: { type: 'string', description: 'Only requests to this path' },
              limit: { type: 'number' },
            },
          },
        },
      }
    )
    panel.rpc(
      'livewire:requests.get',
      (input: any) => {
        const id = String(input?.id ?? '')
        const profile = profiler.get(id) ?? options.history?.get(id)
        if (!profile) throw new Error('This request is no longer kept')
        return { ...profile, queriesOn: options.queriesOn?.() ?? null }
      },
      {
        mcp: {
          name: 'get_request',
          description:
            'One request in detail: time spent in each lifecycle phase of each component (hydrate, update, call, render, dehydrate) and every Lucid query with its time, the repeated ones grouped. Bound values are hidden unless devtools.queries.bindings is on.',
          inputSchema: {
            type: 'object',
            properties: { id: { type: 'string', description: 'From get_requests' } },
            required: ['id'],
          },
        },
      }
    )
    panel.rpc('livewire:requests.clear', () => {
      profiler.clear()
      return { cleared: true }
    })
  }

  const history = options.history
  panel.rpc(
    'livewire:history',
    (input: any) => {
      if (!history) return { off: true, requests: [], total: 0, kept: 0, keep: 0, next: null }
      const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 200) : undefined)
      return {
        off: false,
        ...history.search({
          q: text(input?.q),
          kind: ['page', 'update', 'other'].includes(input?.kind) ? input.kind : undefined,
          errors: Boolean(input?.errors),
          slow: Boolean(input?.slow),
          repeated: Boolean(input?.repeated),
          component: text(input?.component),
          before: text(input?.before),
          limit: Number(input?.limit) || undefined,
        }),
      }
    },
    {
      mcp: {
        name: 'search_history',
        description:
          'Searches the requests the dev server answered, kept across restarts (devtools.history): page loads and Livewire updates with their time, status, components and queries, newest first. Use it to find slow or failing requests and likely N+1 queries; get_request gives the detail of one.',
        inputSchema: {
          type: 'object',
          properties: {
            q: { type: 'string', description: 'Text in the URL, a component name or the SQL' },
            kind: { type: 'string', enum: ['page', 'update', 'other'] },
            errors: { type: 'boolean', description: 'Only status 400 and above' },
            slow: { type: 'boolean', description: 'Only requests with a slow query' },
            repeated: { type: 'boolean', description: 'Only requests with a likely N+1' },
            component: { type: 'string', description: 'Only requests to this component' },
            before: { type: 'string', description: 'Page: requests older than this id' },
            limit: { type: 'number', description: 'Default 50, max 200' },
          },
        },
      },
    }
  )
  panel.rpc('livewire:history.clear', () => {
    history?.clear()
    return { cleared: true }
  })

  // Recordings of what was done on a page: replayed by the panel, exported as a test
  const recordings = new RecordingStore(
    join(options.appRoot, 'tmp', 'livewire-devtools', 'recordings')
  )
  const manifestComponents = () =>
    readJson(join(options.appRoot, '.adonisjs', 'livewire', 'components.json'))?.components ?? {}
  panel.rpc('livewire:recordings.save', (input: any) => recordings.save(input))
  panel.rpc('livewire:recordings.delete', async (input: any) => {
    await recordings.delete(String(input?.id ?? ''))
    return { deleted: true }
  })
  panel.rpc('livewire:recordings.get', (input: any) => recordings.get(String(input?.id ?? '')))
  panel.rpc('livewire:recordings', async () => ({ recordings: await recordings.list() }), {
    mcp: {
      name: 'list_recordings',
      description:
        'Recordings saved from the devtools panel (Recorder tab): steps someone did on a page, each a Livewire update with the properties set and the methods called. get_recording_test turns one into a Japa test.',
    },
  })
  panel.rpc(
    'livewire:recordings.test',
    async (input: any) => {
      const recording = await recordings.get(String(input?.id ?? ''))
      return {
        name: recording.name,
        file: `tests/functional/${recording.id.replace(/-[0-9a-f]{6}$/, '').replace(/-/g, '_')}.spec.ts`,
        code: recordingTest(recording, manifestComponents(), options.appRoot),
      }
    },
    {
      mcp: {
        name: 'get_recording_test',
        description:
          'A Japa test, using Livewire.test(), that plays a recording again and asserts the properties it changed. Review it before saving: it starts from what mount() gives, so add mount props and actingAs(user) when the page needs them.',
        inputSchema: {
          type: 'object',
          properties: { id: { type: 'string', description: 'From list_recordings' } },
          required: ['id'],
        },
      },
    }
  )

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
  panel.rpc(
    'livewire:doctor.run',
    async (input: any) => {
      const only = (Array.isArray(input?.urls) ? input.urls : [])
        .map(String)
        .filter((url: string) => /^\/[^\s]{0,500}$/.test(url))
        .slice(0, 50)
      const command = panel.command('livewire:doctor')!
      const argv = commandArgv(command, [])
      if (typeof argv === 'string') throw new Error(argv)
      for (const url of only) argv.push(`--only=${url}`)
      const run = runner.start(argv)
      if (typeof run === 'string') throw new Error(run)
      const ended = await new Promise<typeof run>((done) => {
        const off = runner.onExit((finished) => {
          if (finished.id !== run.id) return
          off()
          done(finished)
        })
      })
      const report = readJson(join(options.appRoot, options.doctorReport))
      if (!report || !Array.isArray(report.issues))
        throw new Error(
          `livewire:doctor ended with code ${ended.exitCode}:\n${ended.output.slice(-4000)}`
        )
      return {
        exitCode: ended.exitCode,
        summary: report.summary,
        pages: Array.isArray(report.pages) ? report.pages.length : null,
        issues: report.issues.slice(0, 100),
        truncated: report.issues.length > 100,
      }
    },
    {
      mcp: {
        name: 'run_doctor',
        description:
          'Runs `node ace livewire:doctor`: renders every GET route without parameters (signed in when devtools.doctor.user is set), plays a $refresh on each Livewire component and checks all templates. Returns the report. Takes a while on big apps; run it after fixing issues to check the fix.',
        inputSchema: {
          type: 'object',
          properties: {
            urls: {
              type: 'array',
              items: { type: 'string' },
              description: 'Only visit these paths, e.g. ["/pipeline"]',
            },
          },
        },
      },
    }
  )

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

/** Files `get_template_source` never reads, even inside the app. */
const PRIVATE_PATH = /(^|\/)(\.env[^/]*|node_modules|\.git)(\/|$)/

/** Numbered lines of a file of the app around `line`. */
export function readSource(appRoot: string, file: unknown, line?: unknown, around?: unknown) {
  if (typeof file !== 'string' || !file.trim()) throw new Error('file is required')
  let root: string
  let path: string
  try {
    root = realpathSync(appRoot)
    path = realpathSync(resolve(root, file.trim()))
  } catch {
    throw new Error(`No file ${file}`)
  }
  const rel = relative(root, path).split(sep).join('/')
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || PRIVATE_PATH.test(rel))
    throw new Error('Only files inside the app can be read')
  if (!statSync(path).isFile() || statSync(path).size > 2_000_000)
    throw new Error(`${rel} is not a file that can be read`)
  const lines = readFileSync(path, 'utf-8').split('\n')
  const at = Math.min(Math.max(Math.trunc(Number(line) || 1), 1), lines.length)
  const span = Math.min(Math.max(Math.trunc(Number(around) || 10), 0), 200)
  const start = Math.max(1, at - span)
  const end = Math.min(lines.length, at + span)
  const width = String(end).length
  return {
    file: rel,
    line: at,
    totalLines: lines.length,
    text: lines
      .slice(start - 1, end)
      .map(
        (text, index) =>
          `${String(start + index).padStart(width)}${start + index === at ? '>' : ' '} ${text}`
      )
      .join('\n'),
  }
}
