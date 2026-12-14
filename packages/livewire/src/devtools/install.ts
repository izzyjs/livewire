import type { ApplicationService } from '@adonisjs/core/types'
import type { HttpContext } from '@adonisjs/core/http'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { PassThrough } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import edge from 'edge.js'
import { defaultConfig, type Config } from '../define_config.js'
import { LivewireDevtools, describeAction } from './devtools.js'
import { DevtoolsPanel } from './panel.js'
import { CommandRunner } from './commands.js'
import { registerCore } from './core.js'
import { RequestProfiler } from './profiler.js'
import { lifecycle } from './lifecycle.js'
import { getLivewireContext } from '../store.js'
import { componentMeta } from './components.js'
import { markTemplateSource } from './source_marks.js'
import { McpServer, mcpState } from './mcp.js'
import { RequestHistory } from './history.js'

export function devtoolsConfig(config: Partial<Config>): Config['devtools'] {
  return {
    ...defaultConfig.devtools,
    ...(config.devtools ?? {}),
    doctor: { ...defaultConfig.devtools.doctor, ...(config.devtools?.doctor ?? {}) },
  }
}

export function createDevtools(
  app: ApplicationService,
  config: Partial<Config>,
  options: { print: boolean; reportFile?: string | false }
): LivewireDevtools {
  const appRoot = fileURLToPath(app.appRoot)
  const devtools = devtoolsConfig(config)
  const file = options.reportFile ?? devtools.reportFile
  const viewNamespace = config.view_namespace ?? defaultConfig.view_namespace
  return new LivewireDevtools({
    appRoot,
    viewsDir: app.viewsPath(),
    livewireDir: isAbsolute(viewNamespace) ? viewNamespace : join(appRoot, viewNamespace),
    reportFile: file ? (isAbsolute(file) ? file : join(appRoot, file)) : false,
    print: options.print,
  })
}

/** Whether a response body is an HTML page. */
function isPage(ctx: HttpContext, body: unknown): body is string {
  if (typeof body !== 'string') return false
  const type = String(ctx.response.getHeader('content-type') ?? '')
  return type.includes('text/html') || /<html[\s>]/i.test(body.slice(0, 2000))
}

/**
 * Checks every page and Livewire update the dev server sends, after the
 * response is finished, so it never slows or changes a response.
 */
export function inspectResponse(devtools: LivewireDevtools, ctx: HttpContext) {
  const status = ctx.response.getStatus()
  if (status >= 400) return
  const body = ctx.response.getBody()
  const url = ctx.request.url()
  if (url.startsWith('/__livewire/')) return

  if (ctx.request.method() === 'POST' && url === '/livewire/update') {
    const sent: any[] = ctx.request.input('components', [])
    const received: any[] = (body as any)?.components ?? []
    const referer = String(ctx.request.header('referer') ?? '').replace(/^https?:\/\/[^/]+/, '')
    received.forEach((component, index) => {
      const html = component?.effects?.html
      if (typeof html !== 'string') return
      let memo: any = {}
      try {
        memo = JSON.parse(component.snapshot).memo ?? {}
      } catch {}
      devtools.checkUpdate(
        referer || url,
        { id: memo.id ?? '', name: memo.name ?? '', action: describeAction(sent[index] ?? {}) },
        html
      )
    })
    return
  }

  if (ctx.request.method() === 'GET' && isPage(ctx, body)) {
    devtools.checkPage(url, body)
    // Templates may have changed since the last page: catches fixes and new mistakes
    devtools.checkTemplatesThrottled()
  }
}

const EDITORS: Record<string, string> = {
  vscode: 'vscode://file/{file}:{line}',
  cursor: 'cursor://file/{file}:{line}',
  windsurf: 'windsurf://file/{file}:{line}',
  zed: 'zed://file/{file}:{line}',
  phpstorm: 'phpstorm://open?file={file}&line={line}',
  webstorm: 'webstorm://open?file={file}&line={line}',
  sublime: 'subl://open?url=file://{file}&line={line}',
}

/** The URL template of "Open in editor" links, or null for none. */
export function editorUrl(editor: string | false): string | null {
  if (!editor) return null
  return EDITORS[editor] ?? (editor.includes('{file}') ? editor : null)
}

/** What the browser panel receives: the report, plus what it needs to link files. */
export function panelPayload(devtools: LivewireDevtools, editor: string | false) {
  return {
    ...devtools.toJSON(),
    appRoot: devtools.options.appRoot.split('\\').join('/'),
    editor: editorUrl(editor),
  }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost'])

/**
 * Whether a request may call the panel's server functions: from this
 * machine, or with the token the dev server printed.
 */
export function createAccessCheck(
  token: string,
  write: (text: string) => unknown = (text) => process.stderr.write(text)
) {
  let warned = false
  return (ctx: HttpContext) => {
    const ip = ctx.request.ip()
    if (LOOPBACK.has(ip)) return true
    if (ctx.request.header('x-livewire-devtools-token') === token) return true
    if (!warned) {
      warned = true
      write(
        `\n  Livewire devtools: ${ip} is not this machine. To use the panel from there, enter this token when it asks: ${token}\n`
      )
    }
    return false
  }
}

/** Routes of the browser panel: its script, tabs, server functions and a stream of changes. */
async function registerPanelRoutes(
  app: ApplicationService,
  devtools: LivewireDevtools,
  panel: DevtoolsPanel,
  settings: Config['devtools'],
  token: string
) {
  const router = await app.container.make('router')
  const script = readFileSync(
    fileURLToPath(new URL('../../assets/livewire-devtools.js', import.meta.url)),
    'utf-8'
  )
  const allowed = createAccessCheck(token)

  router.get('/__livewire/devtools.js', async ({ response }) => {
    response.type('text/javascript')
    response.header('Cache-Control', 'no-cache')
    return script
  })

  router.get('/__livewire/devtools/issues', async () => panelPayload(devtools, settings.editor))

  router.post('/__livewire/devtools/clear', async () => {
    devtools.clear()
    devtools.checkTemplates()
    return panelPayload(devtools, settings.editor)
  })

  router.get('/__livewire/devtools/tabs', async () => ({ tabs: panel.tabs() }))

  // axe-core for the Accessibility tab, from the app's own node_modules (never a CDN)
  router.get('/__livewire/devtools/axe.js', async ({ response }) => {
    const file = resolveAxe(fileURLToPath(app.appRoot))
    if (!file) return response.notFound({ error: 'axe-core is not installed' })
    response.type('text/javascript')
    response.header('Cache-Control', 'no-cache')
    return readFileSync(file, 'utf-8')
  })

  // The module of a tab another package registered, read on each request so edits show up
  router.get('/__livewire/devtools/tabs/:id', async ({ params, response }) => {
    const source = panel.tabScript(String(params.id).replace(/\.js$/, ''))
    if (!source) return response.notFound({ error: 'No such tab' })
    const file =
      source instanceof URL || String(source).startsWith('file:')
        ? fileURLToPath(source)
        : String(source)
    response.type('text/javascript')
    response.header('Cache-Control', 'no-cache')
    return readFileSync(file, 'utf-8')
  })

  router.post('/__livewire/devtools/rpc/:name', async (ctx) => {
    if (!allowed(ctx))
      return ctx.response.forbidden({
        error: 'token',
        message: 'This request needs the devtools token',
      })
    const name = String(ctx.params.name)
    if (!panel.hasRpc(name))
      return ctx.response.notFound({ error: 'unknown', message: `Unknown function ${name}` })
    try {
      return { result: (await panel.call(name, ctx.request.input('input'), ctx)) ?? null }
    } catch (error: any) {
      return ctx.response.unprocessableEntity({
        error: 'failed',
        message: error?.message ?? String(error),
      })
    }
  })

  router.get('/__livewire/devtools/events', async ({ request, response }) => {
    const stream = new PassThrough()
    const send = () =>
      stream.write(
        `event: issues\ndata: ${JSON.stringify(panelPayload(devtools, settings.editor))}\n\n`
      )
    const off = devtools.onChange(send)
    const unsubscribe = panel.subscribe((event, data) => {
      stream.write(`event: broadcast\ndata: ${JSON.stringify({ event, data: data ?? null })}\n\n`)
    })
    const ping = setInterval(() => stream.write(': ping\n\n'), 15_000)
    ping.unref?.()
    request.request.on('close', () => {
      off()
      unsubscribe()
      clearInterval(ping)
      stream.end()
    })
    response.header('Content-Type', 'text/event-stream')
    response.header('Cache-Control', 'no-cache')
    response.header('X-Accel-Buffering', 'no')
    send()
    response.stream(stream)
  })
}

/**
 * Turns the checks on for the dev server: on by default in development, off
 * in production and tests, `devtools.enabled` forces either.
 */
/** `axe-core/axe.min.js` as installed in the app, or null. */
export function resolveAxe(appRoot: string): string | null {
  try {
    return createRequire(join(appRoot, 'package.json')).resolve('axe-core/axe.min.js')
  } catch {
    return null
  }
}

/** Scripts, styles and images (Livewire's own included): not worth a Timeline entry. */
const STATIC_FILE = /\.(?:js|mjs|css|map|ico|png|jpe?g|gif|svg|webp|avif|woff2?|ttf)$/i

/** Version of adonisjs-livewire, for the MCP handshake. */
function packageVersion(): string {
  // build/src/devtools in the package, src/devtools in this repository
  for (const path of ['../../../package.json', '../../package.json']) {
    try {
      const pkg = JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf-8'))
      if (pkg.name === 'adonisjs-livewire') return pkg.version
    } catch {}
  }
  return '0.0.0'
}

/** Whether a Lucid connection reports its queries (`debug: true`). */
export function lucidDebugOn(app: ApplicationService) {
  try {
    const database = app.config.get<any>('database', null)
    if (!database?.connections) return null
    return Object.values<any>(database.connections).some((connection) => connection?.debug)
  } catch {
    return null
  }
}

export async function installDevtools(app: ApplicationService, config: Partial<Config>) {
  const settings = devtoolsConfig(config)
  const enabled = settings.enabled ?? app.inDev
  if (!enabled || app.getEnvironment() !== 'web') return

  const devtools = createDevtools(app, config, { print: true })
  app.container.singleton('livewire.devtools' as any, () => devtools)
  // For the Vite plugin, which runs in this process under `node ace serve`
  ;(globalThis as any).__adonisLivewireDevtools = devtools

  // The inspector: mark the first element of each component template with its file
  if (settings.panel) {
    const appRoot = fileURLToPath(app.appRoot)
    const roots = [
      app.viewsPath('components'),
      app.makePath(config.view_namespace ?? defaultConfig.view_namespace),
    ].map((root) => root.replace(/[\\/]+$/, '') + '/')
    edge.processor.process('raw', (value: { raw: string; path: string }) => {
      if (!roots.some((root) => value.path.startsWith(root))) return
      value.raw = markTemplateSource(
        value.raw,
        value.path.slice(appRoot.length).replace(/^[\\/]/, '')
      )
    })
  }

  const profiler = new RequestProfiler(settings.queries)
  app.container.singleton('livewire.devtools.profiler' as any, () => profiler)
  lifecycle.record = (ctx, record) => profiler.recordLifecycle(ctx, record)

  // Requests kept across restarts: the History tab and `search_history`
  let history: RequestHistory | undefined
  if (settings.history) {
    const { file, keep } = { ...(defaultConfig.devtools.history as any), ...settings.history }
    history = new RequestHistory(
      {
        file: isAbsolute(file) ? file : app.makePath(file),
        keep: Math.max(Number(keep) || 0, 1),
        maxQueries: 200,
      },
      profiler.options
    ).load()
    profiler.onComplete((summary, profile) => history!.add(profile, summary))
  }

  if (settings.panel) {
    const panel = new DevtoolsPanel()
    profiler.onComplete((summary) => panel.broadcast('request', summary))
    const appRoot = fileURLToPath(app.appRoot)
    const runner = new CommandRunner(appRoot, panel, settings.commands && !app.inProduction)
    registerCore(panel, devtools, runner, {
      appRoot,
      classNamespace: config.class_namespace ?? defaultConfig.class_namespace,
      doctor: settings.doctor,
      doctorReport: 'tmp/livewire-doctor.json',
      router: await app.container.make('router'),
      profiler,
      history,
      queriesOn: () => lucidDebugOn(app),
      resolveAxe: () => resolveAxe(appRoot),
      componentMeta: async (name) =>
        componentMeta((await app.container.make('livewire')) as any, appRoot, name),
    })
    app.container.singleton('livewire.devtools.panel' as any, () => panel)
    const token = randomBytes(9).toString('base64url')
    await registerPanelRoutes(app, devtools, panel, settings, token)

    // MCP for coding agents: a server middleware, so the router's CSRF check never sees it
    if (settings.mcp) {
      mcpState.server = new McpServer(panel, { version: packageVersion(), token })
      const server = await app.container.make('server')
      server.use([() => import('./mcp_middleware.js')])
    }
    edge.global('livewireDevtools', true)
  }

  const emitter = await app.container.make('emitter')
  emitter.on(
    'http:request_completed',
    ({ ctx, duration }: { ctx: HttpContext; duration?: [number, number] }) => {
      try {
        const url = ctx.request.url()
        if (!url.startsWith('/__livewire/') && !STATIC_FILE.test(url))
          profiler.complete(ctx, duration ? duration[0] * 1e3 + duration[1] / 1e6 : 0)
      } catch {}
      try {
        inspectResponse(devtools, ctx)
      } catch {}
    }
  )
  const { HttpContext: Context } = await import('@adonisjs/core/http')
  emitter.on('db:query' as any, (event: any) => {
    try {
      profiler.recordQuery(Context.get() ?? getLivewireContext()?.ctx, event)
    } catch {}
  })

  // Template checks that need no render, once the server is up
  setTimeout(() => {
    try {
      devtools.checkTemplates()
    } catch {}
  }, 0).unref?.()
}
