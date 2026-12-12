import { BaseCommand, flags } from '@adonisjs/core/ace'
import { type CommandOptions } from '@adonisjs/core/types/ace'
import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { defaultConfig, type Config } from '../src/define_config.js'
import { createDevtools, devtoolsConfig } from '../src/devtools/install.js'
import { formatIssue } from '../src/devtools/devtools.js'
import { extractComponents, type Issue } from '../src/devtools/rules.js'
import { tokenize } from '../src/devtools/html.js'

/**
 * A tiny browser: keeps cookies and follows redirects by hand, so a login
 * survives across requests.
 */
class Client {
  #cookies = new Map<string, string>()

  constructor(protected base: string) {}

  #store(response: Response) {
    const list = (response.headers as any).getSetCookie?.() ?? []
    for (const header of list as string[]) {
      const [pair] = header.split(';')
      const at = pair.indexOf('=')
      if (at > 0) this.#cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim())
    }
  }

  #cookieHeader() {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; ')
  }

  async request(
    path: string,
    init: RequestInit = {}
  ): Promise<{ response: Response; url: string; body: string }> {
    let url = path
    let options: RequestInit = init
    for (let hop = 0; hop < 6; hop++) {
      const response = await fetch(this.base + url, {
        ...options,
        redirect: 'manual',
        headers: { ...(options.headers as any), cookie: this.#cookieHeader() },
      })
      this.#store(response)
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        url = location.replace(/^https?:\/\/[^/]+/, '')
        options = { method: 'GET' }
        continue
      }
      return { response, url, body: await response.text() }
    }
    throw new Error(`Too many redirects from ${path}`)
  }
}

function csrfFromForm(html: string): string | undefined {
  for (const token of tokenize(html)) {
    if (token.type === 'start' && token.name === 'input' && token.attrs.name === '_csrf')
      return token.attrs.value
  }
}

function csrfFromPage(html: string): string | undefined {
  for (const token of tokenize(html)) {
    if (token.type !== 'start') continue
    if (token.attrs['data-csrf']) return token.attrs['data-csrf']
    if (token.name === 'meta' && token.attrs.name === 'csrf-token') return token.attrs.content
  }
  return csrfFromForm(html)
}

function matches(url: string, pattern: string) {
  if (!pattern.includes('*'))
    return url === pattern || url.startsWith(pattern.endsWith('/') ? pattern : pattern + '/')
  const regex = new RegExp(
    '^' +
      pattern
        .split('*')
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      '$'
  )
  return regex.test(url)
}

export default class LivewireDoctor extends BaseCommand {
  static commandName = 'livewire:doctor'
  static description =
    'Render every page and Livewire component, and report rendering problems (for developers, CI and agents)'
  static help = [
    'Starts the app in this process, visits every GET route without parameters, sends',
    'a $refresh to every Livewire component on them and checks what comes back (ids that change between renders included). Exits with code 1 on errors.',
    '',
    'Pages behind a login: set devtools.doctor.user (or devtools.doctor.login) in config/livewire.ts.',
  ]

  static options: CommandOptions = {
    startApp: true,
    allowUnknownFlags: false,
    staysAlive: false,
  }

  @flags.string({
    description: 'JSON report, relative to the app root',
    default: 'tmp/livewire-doctor.json',
  })
  declare report: string

  @flags.boolean({ description: 'Print the JSON report instead of the summary (for agents)' })
  declare json: boolean

  @flags.boolean({ description: 'Exit with code 1 on warnings too' })
  declare strict: boolean

  @flags.array({ description: 'Only visit these URLs' })
  declare only: string[]

  #say(text: string) {
    if (!this.json) this.logger.log(text)
  }

  async run() {
    const config = this.app.config.get<Config>('livewire', defaultConfig)
    const settings = devtoolsConfig(config)
    const devtools = createDevtools(this.app, config, { print: false, reportFile: this.report })

    // Signing in as a user goes through a route only this process has, behind a random path
    const signIn = settings.doctor.user ? await this.#signInRoute(settings.doctor) : undefined

    const server = await this.app.container.make('server')
    await server.boot()
    const http: Server = createServer(server.handle.bind(server))
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
    const client = new Client(base)

    try {
      if (signIn) await this.#signIn(client, signIn)
      else if (settings.doctor.login) await this.#login(client, settings.doctor.login)
      const urls = this.only?.length ? this.only : await this.#urls(settings.doctor)
      this.#say(this.colors.dim(`Rendering ${urls.length} page${urls.length === 1 ? '' : 's'}…`))

      const width = Math.max(...urls.map((url) => url.length), 10) + 3
      for (const url of urls) {
        const found = await this.#visit(client, url, devtools)
        const label = url.padEnd(width)
        if (found === null)
          this.#say(`  ${this.colors.dim('–')} ${label}${this.colors.dim('skipped (redirected)')}`)
        else if (!found.length) this.#say(`  ${this.colors.green('✓')} ${label}`)
        else {
          const errors = found.filter((issue) => issue.level === 'error').length
          const warnings = found.length - errors
          const text = [
            errors && `${errors} error${errors > 1 ? 's' : ''}`,
            warnings && `${warnings} warning${warnings > 1 ? 's' : ''}`,
          ]
            .filter(Boolean)
            .join(' · ')
          this.#say(
            `  ${errors ? this.colors.red('✖') : this.colors.yellow('⚠')} ${label}${text}`
          )
        }
      }

      const fromTemplates = devtools.checkTemplates()
      if (fromTemplates.length)
        this.#say(
          `  ${this.colors.yellow('⚠')} ${'templates'.padEnd(width)}${fromTemplates.length} warning${fromTemplates.length > 1 ? 's' : ''}`
        )
    } finally {
      await new Promise((resolve) => http.close(resolve))
    }

    devtools.writeReport()
    const { errors, warnings } = devtools.summary()

    if (this.json) {
      process.stdout.write(JSON.stringify(devtools.toJSON(), null, 2) + '\n')
    } else {
      for (const issue of devtools.issues) this.logger.log('\n' + formatIssue(issue))
      const total = errors + warnings
      this.logger.log(
        '\n' +
          (total
            ? `${errors ? this.colors.red(`${errors} error${errors === 1 ? '' : 's'}`) : '0 errors'}, ${this.colors.yellow(`${warnings} warning${warnings === 1 ? '' : 's'}`)}`
            : this.colors.green('No problems found')) +
          this.colors.dim(` · wrote ${this.report}`)
      )
    }

    if (errors || (this.strict && warnings)) this.exitCode = 1
  }

  /** Registers the route that logs the configured user in; returns its path. */
  async #signInRoute(doctor: Config['devtools']['doctor']): Promise<string> {
    const router = await this.app.container.make('router')
    const path = `/__livewire/doctor/sign-in/${randomUUID()}`
    router.get(path, async (ctx) => {
      const auth = (ctx as any).auth
      if (!auth) return ctx.response.status(500).send('auth-missing')
      const user = await doctor.user!()
      if (!user) return ctx.response.status(404).send('user-missing')
      await auth.use(doctor.guard).login(user)
      return ctx.response.send('signed-in')
    })
    return path
  }

  async #signIn(client: Client, path: string) {
    let body = ''
    try {
      const result = await client.request(path)
      body = result.body
    } catch (error) {
      body = (error as Error).message
    }
    if (body === 'signed-in') {
      this.#say(this.colors.dim('Signed in as devtools.doctor.user'))
      return
    }
    const reason =
      body === 'auth-missing'
        ? 'ctx.auth is missing: is the auth initialize middleware registered on the router?'
        : body === 'user-missing'
          ? 'devtools.doctor.user returned no user'
          : 'the login failed (see the server log)'
    this.logger.warning(`Could not sign in: ${reason}. Pages behind a login will be skipped`)
  }

  async #login(client: Client, login: { path: string; fields: Record<string, string> }) {
    const page = await client.request(login.path)
    const token = csrfFromForm(page.body)
    const form = new URLSearchParams({ ...login.fields, ...(token ? { _csrf: token } : {}) })
    const result = await client.request(login.path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    })
    if (result.url === login.path) {
      this.logger.warning(
        `Could not log in at ${login.path}: pages behind the login will be skipped`
      )
    } else {
      this.#say(this.colors.dim(`Logged in at ${login.path}`))
    }
  }

  async #urls(doctor: Config['devtools']['doctor']): Promise<string[]> {
    const router = await this.app.container.make('router')
    const routes = Object.values(router.toJSON()).flat() as Array<{
      pattern: string
      methods: string[]
    }>
    const urls = routes
      .filter((route) => route.methods.includes('GET'))
      .map((route) => route.pattern)
      .filter((pattern) => !/[:*]/.test(pattern))
      .filter((pattern) => !pattern.startsWith('/livewire') && !pattern.startsWith('/__'))
      .filter((pattern) => !/\.[a-z0-9]+$/i.test(pattern))
    const all = [...new Set([...urls, ...doctor.visit])]
    return all.filter((url) => !doctor.skip.some((pattern) => matches(url, pattern)))
  }

  /** Returns the problems found on a page, or null when it redirected elsewhere. */
  async #visit(
    client: Client,
    url: string,
    devtools: ReturnType<typeof createDevtools>
  ): Promise<Issue[] | null> {
    const first = await client.request(url)
    if (first.url !== url) return null
    if (!first.response.ok || !/text\/html/.test(first.response.headers.get('content-type') ?? ''))
      return []

    const found: Issue[] = [...devtools.checkPage(url, first.body)]

    // Each component is refreshed: its new markup is compared with the page render. Only ids
    // inside Livewire components matter, they are the only elements morphed on updates.
    const page = first.body
    const token = csrfFromPage(page)
    for (const component of extractComponents(page)) {
      const response = await client.request('/livewire/update', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'accept': 'application/json',
          'x-livewire': '1',
          ...(token ? { 'x-csrf-token': token } : {}),
          'referer': url,
        },
        body: JSON.stringify({
          _csrf: token,
          components: [
            {
              snapshot: component.snapshot,
              updates: {},
              calls: [{ path: '', method: '$refresh', params: [] }],
            },
          ],
        }),
      })
      if (!response.response.ok) {
        found.push(
          ...devtools.report([
            {
              rule: 'livewire/update-failed',
              level: 'error',
              message: `Livewire update failed with ${response.response.status}`,
              why: 'Refreshing this component returned an error, so any action on it fails in the browser too.',
              fix: 'Open the page, trigger the component and read the server log for the error.',
              url,
              component: component.name,
              action: '$refresh()',
            },
          ])
        )
        continue
      }
      let html: string | undefined
      try {
        html = JSON.parse(response.body)?.components?.[0]?.effects?.html
      } catch {}
      if (typeof html === 'string') {
        found.push(
          ...devtools.checkUpdate(
            url,
            { id: component.id, name: component.name, action: '$refresh()' },
            html
          )
        )
      }
    }
    return found
  }
}
