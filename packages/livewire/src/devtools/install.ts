import type { ApplicationService } from '@adonisjs/core/types'
import type { HttpContext } from '@adonisjs/core/http'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { PassThrough } from 'node:stream'
import { fileURLToPath } from 'node:url'
import edge from 'edge.js'
import { defaultConfig, type Config } from '../define_config.js'
import { LivewireDevtools, describeAction } from './devtools.js'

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

/** Routes of the browser panel: its script, the issues, and a stream of changes. */
async function registerPanelRoutes(
  app: ApplicationService,
  devtools: LivewireDevtools,
  settings: Config['devtools']
) {
  const router = await app.container.make('router')
  const script = readFileSync(
    fileURLToPath(new URL('../../assets/livewire-devtools.js', import.meta.url)),
    'utf-8'
  )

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

  router.get('/__livewire/devtools/events', async ({ request, response }) => {
    const stream = new PassThrough()
    const send = () =>
      stream.write(
        `event: issues\ndata: ${JSON.stringify(panelPayload(devtools, settings.editor))}\n\n`
      )
    const off = devtools.onChange(send)
    const ping = setInterval(() => stream.write(': ping\n\n'), 15_000)
    ping.unref?.()
    request.request.on('close', () => {
      off()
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
export async function installDevtools(app: ApplicationService, config: Partial<Config>) {
  const settings = devtoolsConfig(config)
  const enabled = settings.enabled ?? app.inDev
  if (!enabled || app.getEnvironment() !== 'web') return

  const devtools = createDevtools(app, config, { print: true })
  app.container.singleton('livewire.devtools' as any, () => devtools)
  // For the Vite plugin, which runs in this process under `node ace serve`
  ;(globalThis as any).__adonisLivewireDevtools = devtools

  if (settings.panel) {
    await registerPanelRoutes(app, devtools, settings)
    edge.global('livewireDevtools', true)
  }

  const emitter = await app.container.make('emitter')
  emitter.on('http:request_completed', ({ ctx }: { ctx: HttpContext }) => {
    try {
      inspectResponse(devtools, ctx)
    } catch {}
  })

  // Template checks that need no render, once the server is up
  setTimeout(() => {
    try {
      devtools.checkTemplates()
    } catch {}
  }, 0).unref?.()
}
