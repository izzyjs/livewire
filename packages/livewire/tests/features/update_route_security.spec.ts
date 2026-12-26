import http from 'node:http'
import getPort from 'get-port'
import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp, httpServer, setupFakeAdonisProject } from '../helpers.js'
import { Component } from '../../src/component.js'
import { SupportLazyLoading } from '../../src/features/support_lazy_loading/support_lazy_loading.js'
import { type ComponentSnapshot } from '../../src/types.js'

let executedActions: string[] = []
let seenParams: Array<Record<string, any>> = []
let seenSubdomains: Array<Record<string, any>> = []
let seenRoutes: Array<{ pattern?: string; routeKey?: string }> = []
let allowAuth = true
let globalMiddlewareHits = 0

function requestHttp(
  port: number,
  method: string,
  path: string,
  options?: { body?: any; headers?: Record<string, string> }
): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = options?.body !== undefined ? JSON.stringify(options.body) : undefined
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          ...(payload !== undefined
            ? {
                'content-type': 'application/json',
                'content-length': String(Buffer.byteLength(payload)),
              }
            : {}),
          ...options?.headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8')
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text,
            json: () => JSON.parse(text),
          })
        })
      }
    )
    req.on('error', reject)
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}

class SecretActionComponent extends Component {
  value = 'initial'

  doSecret() {
    executedActions.push(`secret:${this.getId()}`)
    this.value = 'changed'
  }

  async render() {
    return this.view.renderRaw('<div>value={{ value }}</div>', { value: this.value })
  }
}

class DynamicChild extends Component {
  status = 'open'

  async mount(params?: any) {
    if (params?.status) this.status = params.status
  }

  approve() {
    executedActions.push(`child-approve:${this.getId()}`)
    this.status = 'approved'
  }

  async render() {
    return this.view.renderRaw('<div>child={{ status }}</div>', { status: this.status })
  }
}

class DynamicGrandchild extends Component {
  done = false

  finish() {
    executedActions.push(`grandchild-finish:${this.getId()}`)
    this.done = true
  }

  async render() {
    return this.view.renderRaw('<div>grandchild={{ done }}</div>', { done: this.done })
  }
}

class DynamicMidChild extends Component {
  async render() {
    const livewire = await this.app.container.make('livewire')
    const grandchildHtml = await livewire.mount(this.ctx, 'dynamic-grandchild', {}, { key: 'gc-1' })
    return `<div>mid${grandchildHtml}</div>`
  }
}

class DynamicParent extends Component {
  showChild = false
  childLazy = false
  showMid = false

  openChild() {
    this.showChild = true
  }

  openLazyChild() {
    this.showChild = true
    this.childLazy = true
  }

  openMid() {
    this.showMid = true
  }

  async render() {
    const livewire = await this.app.container.make('livewire')
    let inner = ''
    if (this.showChild) {
      const params: Record<string, any> = { status: 'pending' }
      if (this.childLazy) params.lazy = true
      inner += await livewire.mount(this.ctx, 'dynamic-child', params, { key: 'child-1' })
    }
    if (this.showMid) {
      inner += await livewire.mount(this.ctx, 'dynamic-mid', {}, { key: 'mid-1' })
    }
    return `<div>parent${inner}</div>`
  }
}

class AuthGuardMiddleware {
  async handle(ctx: any, next: () => Promise<void>) {
    seenParams.push({ ...ctx.params })
    seenSubdomains.push({ ...ctx.subdomains })
    seenRoutes.push({ pattern: ctx.route?.pattern, routeKey: ctx.routeKey })
    if (!allowAuth) {
      ctx.response.status(401).send({ error: 'Unauthorized' })
      return
    }
    return next()
  }
}

class GlobalRouterCounterMiddleware {
  async handle(_ctx: any, next: () => Promise<void>) {
    globalMiddlewareHits++
    return next()
  }
}

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&amp;/g, '&')
}

function extractSnapshots(html: string): { raw: string[]; parsed: ComponentSnapshot[] } {
  const raw = [...html.matchAll(/wire:snapshot="([^"]+)"/g)].map((m) => decodeHtmlAttr(m[1]))
  return { raw, parsed: raw.map((s) => JSON.parse(s)) }
}

function extractLazyTokens(html: string): string[] {
  return [...html.matchAll(/__lazyLoad\((?:&#39;|&#039;|')([A-Za-z0-9+/=]+)/g)].map((m) => m[1])
}

async function bootHttpApp(
  cleanup: (fn: () => any) => void,
  registerRoutes: (router: any, livewire: any, namedMiddleware: any) => void
) {
  await setupFakeAdonisProject()
  const { app, router } = await setupApp([
    {
      file: () => import('../../providers/livewire_provider.js'),
      environment: ['test', 'web'],
    },
  ])
  const prevLazyDisabled = SupportLazyLoading.disableWhileTesting
  SupportLazyLoading.disableWhileTesting = false
  executedActions = []
  seenParams = []
  seenSubdomains = []
  seenRoutes = []
  allowAuth = true
  globalMiddlewareHits = 0

  cleanup(async () => {
    SupportLazyLoading.disableWhileTesting = prevLazyDisabled
    await app.terminate()
  })

  const livewire = await app.container.make('livewire')
  livewire.component('secret-action', SecretActionComponent)
  livewire.component('dynamic-parent', DynamicParent)
  livewire.component('dynamic-child', DynamicChild)
  livewire.component('dynamic-mid', DynamicMidChild)
  livewire.component('dynamic-grandchild', DynamicGrandchild)

  const namedMiddleware = router.named({
    authGuard: () => Promise.resolve({ default: AuthGuardMiddleware }),
  })

  registerRoutes(router, livewire, namedMiddleware)
  router.commit()

  const server = await app.container.make('server')
  server.use([() => import('@adonisjs/core/bodyparser_middleware')])
  await server.boot()
  const nodeServer = httpServer.create((req, res) => server.handle(req, res))
  const port = await getPort({ port: 3333 })
  nodeServer.listen(port)
  cleanup(() => {
    nodeServer.close()
  })

  return { app, livewire, port }
}

test.group('Update route matching & fail-closed security (Suspicion 2)', () => {
  test('(a) parameterized route runs auth middleware and populates ctx.params on POST /livewire/update', async ({
    assert,
    cleanup,
  }) => {
    const { port } = await bootHttpApp(cleanup, (router, livewire, mw) => {
      router
        .get('/orgs/:slug/settings', async (ctx: any) => {
          return await livewire.mount(ctx, 'secret-action')
        })
        .use(mw.authGuard())
    })

    const page = await requestHttp(port, 'GET', '/orgs/acme/settings')
    assert.equal(page.status, 200)
    const snapshotStr = extractSnapshots(page.text).raw[0]

    // 1. Authenticated update: middleware runs and receives params.slug = 'acme'
    seenParams = []
    allowAuth = true
    const ok = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(ok.status, 200)
    assert.deepEqual(seenParams, [{ slug: 'acme' }])
    assert.lengthOf(executedActions, 1)

    // 2. Unauthenticated update: auth middleware MUST reject with 401 and NOT run action
    executedActions = []
    allowAuth = false
    const denied = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(denied.status, 401)
    assert.deepEqual(executedActions, [])
  })

  test('(b) missing, removed, empty, or internal Livewire route in snapshot is refused with 404 (fail-closed)', async ({
    assert,
    cleanup,
  }) => {
    const { livewire, port } = await bootHttpApp(cleanup, (router, lw, mw) => {
      router
        .get('/orgs/:slug/settings', async (ctx: any) => {
          return await lw.mount(ctx, 'secret-action')
        })
        .use(mw.authGuard())
      // Even with a catch-all route, internal Livewire paths must still fail closed with 404
      router.get('/*', async () => 'catch-all')
    })

    const makeSignedSnapshot = (path: string, method: string = 'GET') => {
      const snap: any = {
        data: { value: 'initial' },
        memo: {
          id: 'comp-forged-route',
          name: 'secret-action',
          path,
          method,
          scripts: [],
          assets: [],
          errors: {},
          locale: 'en',
        },
      }
      snap.checksum = livewire.checksum.generate(snap)
      return JSON.stringify(snap)
    }

    const invalidRoutes: Array<[string, string]> = [
      ['/removed-route', 'POST'],
      // removed route that the public GET catch-all would now swallow
      ['/account', 'GET'],
      ['', 'GET'],
      ['livewire/update', 'GET'],
      ['/livewire/update', 'POST'],
      ['/livewire/update', 'GET'],
      ['/livewire/update/', 'POST'],
      ['/livewire/upload-file', 'POST'],
      ['/livewire/preview-file', 'GET'],
      ['/livewire.js', 'GET'],
      ['/livewire.css', 'GET'],
      ['/livewire-styles.js', 'GET'],
      ['/livewire-updates.js', 'GET'],
      ['/livewire-transmit.js', 'GET'],
      ['/__livewire/mcp', 'GET'],
      ['/__livewire/devtools.js', 'GET'],
    ]

    for (const [path, method] of invalidRoutes) {
      executedActions = []
      const res = await requestHttp(port, 'POST', '/livewire/update', {
        body: {
          components: [
            {
              snapshot: makeSignedSnapshot(path, method),
              updates: {},
              calls: [{ method: 'doSecret', params: [], path: '' }],
            },
          ],
        },
      })
      assert.equal(res.status, 404, `expected 404 for ${method} ${path}`)
      assert.deepEqual(executedActions, [], `action ran for ${method} ${path}`)
    }
  })

  test('(c) child and grandchild mounted dynamically during POST /livewire/update inherit original route and run its auth middleware', async ({
    assert,
    cleanup,
  }) => {
    const { port } = await bootHttpApp(cleanup, (router, livewire, mw) => {
      router
        .get('/orgs/:slug/board', async (ctx: any) => {
          return await livewire.mount(ctx, 'dynamic-parent')
        })
        .use(mw.authGuard())
    })

    const page = await requestHttp(port, 'GET', '/orgs/beta/board')
    assert.equal(page.status, 200)
    const parentSnap = extractSnapshots(page.text).raw[0]

    // Mount a child during POST /livewire/update
    allowAuth = true
    const openRes = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: parentSnap,
            updates: {},
            calls: [{ method: 'openChild', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(openRes.status, 200)
    const childHtml = openRes.json().components[0].effects.html as string
    const childSnaps = extractSnapshots(childHtml)
    assert.equal(childSnaps.parsed[0].memo.path, '/orgs/beta/board')
    assert.equal(childSnaps.parsed[0].memo.method, 'GET')

    // Unauthenticated update on that dynamically mounted child MUST be blocked (401)
    executedActions = []
    allowAuth = false
    const childDenied = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: childSnaps.raw[0],
            updates: {},
            calls: [{ method: 'approve', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(childDenied.status, 401)
    assert.deepEqual(executedActions, [])

    // Authenticated update on that child runs middleware with params.slug = 'beta'
    seenParams = []
    allowAuth = true
    const childAllowed = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: childSnaps.raw[0],
            updates: {},
            calls: [{ method: 'approve', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(childAllowed.status, 200)
    assert.deepEqual(seenParams, [{ slug: 'beta' }])
    assert.lengthOf(executedActions, 1)

    // Grandchild mounted during POST /livewire/update also inherits route
    const midRes = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: parentSnap,
            updates: {},
            calls: [{ method: 'openMid', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(midRes.status, 200)
    const midSnaps = extractSnapshots(midRes.json().components[0].effects.html as string)
    const grandchildSnap = midSnaps.raw[1]
    assert.equal(midSnaps.parsed[1].memo.path, '/orgs/beta/board')

    executedActions = []
    allowAuth = false
    const gcDenied = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: grandchildSnap,
            updates: {},
            calls: [{ method: 'finish', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(gcDenied.status, 401)
    assert.deepEqual(executedActions, [])
  })

  test('(d) lazy child mounted during POST /livewire/update inherits original route for its __lazyLoad update', async ({
    assert,
    cleanup,
  }) => {
    const { port } = await bootHttpApp(cleanup, (router, livewire, mw) => {
      router
        .get('/orgs/:slug/lazy-board', async (ctx: any) => {
          return await livewire.mount(ctx, 'dynamic-parent')
        })
        .use(mw.authGuard())
    })

    const page = await requestHttp(port, 'GET', '/orgs/gamma/lazy-board')
    const parentSnap = extractSnapshots(page.text).raw[0]

    const openRes = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: parentSnap,
            updates: {},
            calls: [{ method: 'openLazyChild', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(openRes.status, 200)
    const html = openRes.json().components[0].effects.html as string
    const lazyChildSnap = extractSnapshots(html).raw[0]
    const lazyToken = extractLazyTokens(html)[0]

    allowAuth = false
    const denied = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: lazyChildSnap,
            updates: {},
            calls: [{ method: '__lazyLoad', params: [lazyToken], path: '' }],
          },
        ],
      },
    })
    assert.equal(denied.status, 401)

    allowAuth = true
    seenParams = []
    const allowed = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: lazyChildSnap,
            updates: {},
            calls: [{ method: '__lazyLoad', params: [lazyToken], path: '' }],
          },
        ],
      },
    })
    assert.equal(allowed.status, 200)
    assert.deepEqual(seenParams, [{ slug: 'gamma' }])
    assert.include(allowed.json().components[0].effects.html, 'child=pending')
  })

  test('(e) supports matchers, wildcards, optional params, percent-encoded params, non-GET routes, and domain routes', async ({
    assert,
    cleanup,
  }) => {
    const { app, port } = await bootHttpApp(cleanup, (router, livewire, mw) => {
      router
        .get('/items/:id', async (ctx: any) => livewire.mount(ctx, 'secret-action'))
        .where('id', router.matchers.number())
        .use(mw.authGuard())

      router
        .get('/docs/*', async (ctx: any) => livewire.mount(ctx, 'secret-action'))
        .use(mw.authGuard())

      router
        .get('/posts/:slug?', async (ctx: any) => livewire.mount(ctx, 'secret-action'))
        .use(mw.authGuard())

      router
        .get('/tags/:tag', async (ctx: any) => livewire.mount(ctx, 'secret-action'))
        .use(mw.authGuard())

      router
        .post('/wizard', async (ctx: any) => livewire.mount(ctx, 'secret-action'))
        .use(mw.authGuard())

      router
        .get('/tenant-home', async (ctx: any) => livewire.mount(ctx, 'secret-action'))
        .domain(':tenant.example.test')
        .use(mw.authGuard())

      // Root domain has BOTH the same path and a catch-all without authGuard:
      // replaying a tenant snapshot on root must STILL be refused with 404.
      router.get('/tenant-home', async () => 'public-root')
      router.get('/*', async () => 'public-catch-all')
    })

    // 1. Numeric matcher
    const itemPage = await requestHttp(port, 'GET', '/items/42')
    seenParams = []
    const itemUpdate = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: extractSnapshots(itemPage.text).raw[0],
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(itemUpdate.status, 200)
    assert.deepEqual(seenParams, [{ id: 42 }])

    // 2. Wildcard
    const docsPage = await requestHttp(port, 'GET', '/docs/guide/intro')
    seenParams = []
    const docsUpdate = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: extractSnapshots(docsPage.text).raw[0],
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(docsUpdate.status, 200)
    assert.deepEqual(seenParams, [{ '*': ['guide', 'intro'] }])

    // 3. Optional param absent
    const postsPage = await requestHttp(port, 'GET', '/posts')
    seenParams = []
    const postsUpdate = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: extractSnapshots(postsPage.text).raw[0],
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(postsUpdate.status, 200)
    assert.deepEqual(seenParams, [{}])

    // 4. Percent-encoded slash in param
    const tagPage = await requestHttp(port, 'GET', '/tags/a%2Fb')
    seenParams = []
    const tagUpdate = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: extractSnapshots(tagPage.text).raw[0],
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(tagUpdate.status, 200)
    assert.deepEqual(seenParams, [{ tag: 'a/b' }])

    // 5. Non-GET route (POST /wizard) preserves memo.method across consecutive updates
    const wizardPage = await requestHttp(port, 'POST', '/wizard')
    seenParams = []
    const wizardUpdate1 = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: extractSnapshots(wizardPage.text).raw[0],
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(wizardUpdate1.status, 200)
    assert.lengthOf(seenParams, 1)
    const wizardSnap2 = wizardUpdate1.json().components[0].snapshot as string
    assert.equal(JSON.parse(wizardSnap2).memo.method, 'POST')

    seenParams = []
    const wizardUpdate2 = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: wizardSnap2,
            updates: {},
            calls: [{ method: 'doSecret', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(wizardUpdate2.status, 200)
    assert.lengthOf(seenParams, 1)

    // 6. Domain route (:tenant.example.test) binds memo.host to prevent root downgrade and cross-tenant replay
    const tenantPage = await requestHttp(port, 'GET', '/tenant-home', {
      headers: { host: 'acme.example.test' },
    })
    assert.equal(tenantPage.status, 200)
    const tenantSnapshot = extractSnapshots(tenantPage.text).parsed[0]
    assert.equal(tenantSnapshot.memo.host, 'acme.example.test')

    const livewire = await app.container.make('livewire')
    const { Edge } = await import('edge.js')
    const edge = Edge.create()
    const makeDomainCtx = (host: string) => {
      const ctx = new HttpContextFactory().create()
      ctx.request.request.headers.host = host
      Object.defineProperty(ctx, 'view', {
        value: edge.createRenderer(),
        writable: true,
        configurable: true,
      })
      return ctx
    }

    seenSubdomains = []
    const [nextTenantSnap] = await livewire.update(
      makeDomainCtx('acme.example.test'),
      structuredClone(tenantSnapshot),
      {},
      [{ method: 'doSecret', params: [], path: '' } as any]
    )
    assert.deepEqual(seenSubdomains, [{ tenant: 'acme' }])
    assert.equal(nextTenantSnap.memo.host, 'acme.example.test')

    // Downgrade to root host (even though root has GET /tenant-home and GET /*) -> 404
    let rootErr: any
    try {
      await livewire.update(makeDomainCtx('localhost'), structuredClone(tenantSnapshot), {}, [
        { method: 'doSecret', params: [], path: '' } as any,
      ])
    } catch (err) {
      rootErr = err
    }
    assert.equal(rootErr?.status, 404)

    // Cross-tenant subdomain replay (victim -> attacker) -> 404
    let crossTenantErr: any
    try {
      await livewire.update(
        makeDomainCtx('attacker.example.test'),
        structuredClone(tenantSnapshot),
        {},
        [{ method: 'doSecret', params: [], path: '' } as any]
      )
    } catch (err) {
      crossTenantErr = err
    }
    assert.equal(crossTenantErr?.status, 404)

    // Missing memo.host in a domain-enabled router -> 404
    const hostlessSnap: any = {
      data: { value: 'initial' },
      memo: {
        id: 'no-host',
        name: 'secret-action',
        path: '/tenant-home',
        method: 'GET',
        scripts: [],
        assets: [],
        errors: {},
        locale: 'en',
      },
    }
    hostlessSnap.checksum = livewire.checksum.generate(hostlessSnap)
    let missingHostErr: any
    try {
      await livewire.update(makeDomainCtx('acme.example.test'), hostlessSnap, {}, [
        { method: 'doSecret', params: [], path: '' } as any,
      ])
    } catch (err) {
      missingHostErr = err
    }
    assert.equal(missingHostErr?.status, 404)
  })

  test('(f) runs inline closure route middleware, skips duplicate global router middleware, isolates batched params, and restores ctx on success and error', async ({
    assert,
    cleanup,
  }) => {
    let inlineAllowed = true
    let throwInMiddleware = false
    const inlineParams: Array<Record<string, any>> = []

    const { livewire, port } = await bootHttpApp(cleanup, (router, lw, mw) => {
      router.use([() => Promise.resolve({ default: GlobalRouterCounterMiddleware })])

      router
        .get('/inline/:org', async (ctx: any) => lw.mount(ctx, 'secret-action'))
        .use(mw.authGuard())
        .use(async (ctx: any, next: any) => {
          inlineParams.push({ ...ctx.params })
          if (throwInMiddleware) {
            throw new Error('middleware-boom')
          }
          if (!inlineAllowed) {
            ctx.response.status(403).send({ error: 'Forbidden' })
            return
          }
          return next()
        })
    })

    const pageA = await requestHttp(port, 'GET', '/inline/alpha')
    const pageB = await requestHttp(port, 'GET', '/inline/beta')
    const snapA = extractSnapshots(pageA.text).raw[0]
    const snapB = extractSnapshots(pageB.text).raw[0]

    // 1. Batched request with two different parameterized routes
    inlineParams.length = 0
    seenRoutes = []
    globalMiddlewareHits = 0
    const batchRes = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          { snapshot: snapA, updates: {}, calls: [{ method: 'doSecret', params: [], path: '' }] },
          { snapshot: snapB, updates: {}, calls: [{ method: 'doSecret', params: [], path: '' }] },
        ],
      },
    })
    assert.equal(batchRes.status, 200)
    assert.deepEqual(inlineParams, [{ org: 'alpha' }, { org: 'beta' }])
    assert.equal(seenRoutes[0].pattern, '/inline/:org')
    assert.equal(seenRoutes[1].pattern, '/inline/:org')
    assert.equal(globalMiddlewareHits, 1)

    // 2. Inline closure middleware denies access -> 403 and action never runs
    executedActions = []
    inlineAllowed = false
    const forbidden = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          { snapshot: snapA, updates: {}, calls: [{ method: 'doSecret', params: [], path: '' }] },
        ],
      },
    })
    assert.equal(forbidden.status, 403)
    assert.deepEqual(executedActions, [])

    // 3. ctx.params / ctx.subdomains / ctx.route / ctx.routeKey are restored after success AND error
    inlineAllowed = true
    const { Edge } = await import('edge.js')
    const edge = Edge.create()
    const ctx = new HttpContextFactory().create()
    Object.defineProperty(ctx, 'view', {
      value: edge.createRenderer(),
      writable: true,
      configurable: true,
    })
    const origParams = { sentinel: 'orig' }
    const origSubdomains = { sub: 'orig' }
    const origRoute = { pattern: '/livewire/update' } as any
    ctx.params = origParams
    ctx.subdomains = origSubdomains
    ctx.route = origRoute
    ctx.routeKey = 'POST-/livewire/update'

    await livewire.update(ctx, JSON.parse(snapA), {}, [
      { method: 'doSecret', params: [], path: '' } as any,
    ])
    assert.strictEqual(ctx.params, origParams)
    assert.strictEqual(ctx.subdomains, origSubdomains)
    assert.strictEqual(ctx.route, origRoute)
    assert.equal(ctx.routeKey, 'POST-/livewire/update')

    throwInMiddleware = true
    let caught: any
    try {
      await livewire.update(ctx, JSON.parse(snapA), {}, [
        { method: 'doSecret', params: [], path: '' } as any,
      ])
    } catch (err) {
      caught = err
    }
    assert.equal(caught?.message, 'middleware-boom')
    assert.strictEqual(ctx.params, origParams)
    assert.strictEqual(ctx.subdomains, origSubdomains)
    assert.strictEqual(ctx.route, origRoute)
    assert.equal(ctx.routeKey, 'POST-/livewire/update')
  })
})
