import type { ApplicationService } from '@adonisjs/core/types'
import type { HttpContext } from '@adonisjs/core/http'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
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

  if (ctx.request.method() === 'GET' && isPage(ctx, body)) devtools.checkPage(url, body)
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
