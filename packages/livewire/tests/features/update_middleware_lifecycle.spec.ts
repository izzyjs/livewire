import { AsyncLocalStorage } from 'node:async_hooks'
import http from 'node:http'
import getPort from 'get-port'
import { test } from '@japa/runner'
import { SessionMiddlewareFactory } from '@adonisjs/session/factories'
import { setupApp, httpServer, setupFakeAdonisProject } from '../helpers.js'
import { Component } from '../../src/component.js'
import Livewire from '../../src/livewire.js'
import { Synth } from '../../src/synthesizers/synth.js'

const tenantAls = new AsyncLocalStorage<{ tenant: string; txId: string }>()

let events: string[] = []
let txLog: string[] = []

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
    req.setTimeout(5000, () => req.destroy(new Error('request timed out')))
    // aborted responses surface here, not on the request
    req.on('response', (res) => res.on('error', reject))
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}

/**
 * Custom value + synthesizer so we can observe `AsyncLocalStorage` and `ctx`
 * inside `SnapshotManager.hydrateProperties()` and `dehydrate()`.
 */
class ScopedRecord {
  constructor(public id: string) {}
}

class ScopedRecordSynth extends Synth {
  static key = 'srec'

  static match(target: any) {
    return target instanceof ScopedRecord
  }

  async dehydrate(target: ScopedRecord) {
    events.push(`synth:dehydrate:${tenantAls.getStore()?.tenant ?? 'none'}`)
    return [{ id: target.id }, {}]
  }

  async hydrate(value: { id: string }) {
    events.push(`synth:hydrate:${tenantAls.getStore()?.tenant ?? 'none'}`)
    return new ScopedRecord(value.id)
  }
}

class LifecycleProbeComponent extends Component {
  record: ScopedRecord = new ScopedRecord('rec-1')
  label = 'init'
  seenAlsInAction = 'none'
  seenMembershipInAction = 'none'
  seenAlsInRender = 'none'
  seenParamInAction = 'none'

  updatingLabel() {
    events.push(`updating:${tenantAls.getStore()?.tenant ?? 'none'}`)
  }

  updatedLabel() {
    events.push(`updated:${tenantAls.getStore()?.tenant ?? 'none'}`)
  }

  runAction() {
    const store = tenantAls.getStore()
    this.seenAlsInAction = store ? `${store.tenant}:${store.txId}` : 'none'
    this.seenMembershipInAction = (this.ctx as any).membership ?? 'none'
    this.seenParamInAction = this.ctx.request.param('org') ?? 'none'
    events.push(`action:${store?.tenant ?? 'none'}`)
  }

  failAction() {
    events.push(`failAction:${tenantAls.getStore()?.tenant ?? 'none'}`)
    throw new Error('action-exploded')
  }

  streamThenFail() {
    this.stream('label', 'partial')
    throw new Error('stream-exploded')
  }

  async render() {
    const store = tenantAls.getStore()
    this.seenAlsInRender = store ? `${store.tenant}:${store.txId}` : 'none'
    events.push(`render:${store?.tenant ?? 'none'}`)
    return this.view.renderRaw(
      '<div>label={{ label }} als={{ seenAlsInAction }} renderAls={{ seenAlsInRender }} membership={{ seenMembershipInAction }} param={{ seenParamInAction }} viewOrg={{ currentOrg || "none" }} globalFlag={{ globalFlag || "none" }}</div>',
      {
        label: this.label,
        seenAlsInAction: this.seenAlsInAction,
        seenAlsInRender: this.seenAlsInRender,
        seenMembershipInAction: this.seenMembershipInAction,
        seenParamInAction: this.seenParamInAction,
      }
    )
  }
}

class PublicProbeComponent extends Component {
  seenAls = 'none'
  seenMembership = 'none'
  seenParam = 'none'

  check() {
    const store = tenantAls.getStore()
    this.seenAls = store?.tenant ?? 'none'
    this.seenMembership = (this.ctx as any).membership ?? 'none'
    this.seenParam = this.ctx.request.param('org') ?? 'none'
    events.push(`public:action:${this.seenAls}:${this.seenMembership}`)
  }

  async render() {
    return this.view.renderRaw(
      '<div>public als={{ seenAls }} membership={{ seenMembership }} param={{ seenParam }} viewOrg={{ currentOrg || "none" }} globalFlag={{ globalFlag || "none" }}</div>',
      {
        seenAls: this.seenAls,
        seenMembership: this.seenMembership,
        seenParam: this.seenParam,
      }
    )
  }
}

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&amp;/g, '&')
}

function extractFirstSnapshot(html: string): string {
  const match = html.match(/wire:snapshot="([^"]+)"/)
  if (!match) throw new Error(`No wire:snapshot found in: ${html}`)
  return decodeHtmlAttr(match[1])
}

async function bootApp(
  cleanup: (fn: () => any) => void,
  setupRoutes: (router: any, livewire: any) => void,
  options?: { withSession?: boolean; withGlobalViewShare?: boolean }
) {
  await setupFakeAdonisProject()
  const prevSynths = [...Livewire.PROPERTY_SYNTHESIZERS]
  const { app, router } = await setupApp([
    {
      file: () => import('../../providers/livewire_provider.js'),
      environment: ['test', 'web'],
    },
  ])
  Livewire.registerPropertySynthesizer(ScopedRecordSynth)
  events = []
  txLog = []

  cleanup(async () => {
    Livewire.PROPERTY_SYNTHESIZERS = prevSynths
    await app.terminate()
  })

  const livewire = await app.container.make('livewire')
  livewire.component('lifecycle-probe', LifecycleProbeComponent)
  livewire.component('public-probe', PublicProbeComponent)

  const serverMiddleware: Array<() => Promise<{ default: any }>> = [
    () => import('@adonisjs/core/bodyparser_middleware'),
  ]

  if (options?.withSession) {
    const sessionMiddleware = await new SessionMiddlewareFactory().create()
    class TestSessionMiddleware {
      handle(ctx: any, next: any) {
        return sessionMiddleware.handle(ctx, next)
      }
    }
    serverMiddleware.push(() => Promise.resolve({ default: TestSessionMiddleware }))
  }

  if (options?.withGlobalViewShare) {
    class GlobalViewShareMiddleware {
      handle(ctx: any, next: any) {
        ctx.view.share({ globalFlag: 'from-global' })
        return next()
      }
    }
    serverMiddleware.push(() => Promise.resolve({ default: GlobalViewShareMiddleware }))
  }

  setupRoutes(router, livewire)
  router.commit()

  const server = await app.container.make('server')
  server.use(serverMiddleware as any)
  await server.boot()

  const nodeServer = httpServer.create((req, res) => server.handle(req, res))
  const port = await getPort({ port: 3333 })
  nodeServer.listen(port)
  cleanup(() => {
    nodeServer.close()
  })

  return { app, livewire, port }
}

test.group('Update middleware lifecycle & multi-component isolation (Suspicion 1)', () => {
  test('(a) runs hydrateProperties, updating/updated, action, render, and dehydrate inside middleware next() with ALS and transaction order', async ({
    assert,
    cleanup,
  }) => {
    let txSeq = 0

    class TenantAlsMiddleware {
      async handle(ctx: any, next: () => Promise<void>) {
        const tenant = ctx.params.org
        const txId = `tx-${++txSeq}`
        events.push(`mw1:before:${tenant}`)
        ctx.membership = `member:${tenant}`
        ctx.view.share({ currentOrg: tenant })
        await tenantAls.run({ tenant, txId }, async () => {
          await next()
        })
        events.push(`mw1:after:${tenant}`)
      }
    }

    class TransactionMiddleware {
      async handle(_ctx: any, next: () => Promise<void>) {
        const tenant = tenantAls.getStore()?.tenant ?? 'none'
        txLog.push(`begin:${tenant}`)
        events.push(`mw2:before:${tenant}`)
        try {
          await next()
          txLog.push(`commit:${tenant}`)
          events.push(`mw2:after:${tenant}`)
        } catch (error) {
          txLog.push(`rollback:${tenant}`)
          events.push(`mw2:catch:${tenant}`)
          throw error
        }
      }
    }

    const { port } = await bootApp(cleanup, (router, livewire) => {
      const mw = router.named({
        tenantAls: () => Promise.resolve({ default: TenantAlsMiddleware }),
        tx: () => Promise.resolve({ default: TransactionMiddleware }),
      })

      router
        .get('/orgs/:org/probe', async (ctx: any) => livewire.mount(ctx, 'lifecycle-probe'))
        .use([mw.tenantAls(), mw.tx()])
    })

    const page = await requestHttp(port, 'GET', '/orgs/acme/probe')
    assert.equal(page.status, 200)
    const snapshotStr = extractFirstSnapshot(page.text)

    // 1. Successful update: every phase runs inside ALS + transaction onion order
    events = []
    txLog = []
    const res = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: { label: 'updated-val' },
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(res.status, 200)
    const html = res.json().components[0].effects.html as string
    assert.include(html, 'als=acme:tx-2')
    assert.include(html, 'renderAls=acme:tx-2')
    assert.include(html, 'membership=member:acme')
    assert.include(html, 'param=acme')
    assert.include(html, 'viewOrg=acme')
    assert.deepEqual(txLog, ['begin:acme', 'commit:acme'])
    assert.deepEqual(events, [
      'mw1:before:acme',
      'mw2:before:acme',
      'synth:hydrate:acme',
      'updating:acme',
      'updated:acme',
      'action:acme',
      'render:acme',
      'synth:dehydrate:acme',
      'mw2:after:acme',
      'mw1:after:acme',
    ])

    // 2. Error inside component action rolls back transaction and propagates error
    events = []
    txLog = []
    const errRes = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'failAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(errRes.status, 500)
    assert.deepEqual(txLog, ['begin:acme', 'rollback:acme'])
    assert.deepEqual(events, [
      'mw1:before:acme',
      'mw2:before:acme',
      'synth:hydrate:acme',
      'failAction:acme',
      'mw2:catch:acme',
    ])
  })

  test('(b) middleware redirect preserves Location header and session flash messages without running component', async ({
    assert,
    cleanup,
  }) => {
    let shouldRedirect = false

    const { port } = await bootApp(
      cleanup,
      (router, livewire) => {
        router
          .get('/protected', async (ctx: any) => livewire.mount(ctx, 'lifecycle-probe'))
          .use(async (ctx: any, next: any) => {
            if (shouldRedirect) {
              ctx.session.flash('error', 'Please sign in again')
              ctx.response.redirect('/login')
              return
            }
            return next()
          })

        router.get('/login', async (ctx: any) => {
          return { flashedError: ctx.session.flashMessages.get('error') ?? null }
        })
      },
      { withSession: true }
    )

    const page = await requestHttp(port, 'GET', '/protected')
    assert.equal(page.status, 200)
    const snapshotStr = extractFirstSnapshot(page.text)
    const setCookie = page.headers['set-cookie']
    const cookieHeader = (Array.isArray(setCookie) ? setCookie : [String(setCookie)])
      .map((c) => c.split(';')[0])
      .join('; ')

    events = []
    shouldRedirect = true
    const redirectRes = await requestHttp(port, 'POST', '/livewire/update', {
      headers: { cookie: cookieHeader },
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })

    assert.equal(redirectRes.status, 302)
    assert.equal(redirectRes.headers.location, '/login')
    assert.deepEqual(events, [])

    const redirectCookies = redirectRes.headers['set-cookie']
    const nextCookie = redirectCookies
      ? (Array.isArray(redirectCookies) ? redirectCookies : [String(redirectCookies)])
          .map((c) => c.split(';')[0])
          .join('; ')
      : cookieHeader
    const loginRes = await requestHttp(port, 'GET', '/login', {
      headers: { cookie: nextCookie },
    })
    assert.equal(loginRes.status, 200)
    assert.deepEqual(loginRes.json(), { flashedError: 'Please sign in again' })
  })

  test('(c) middleware short-circuit (200 custom body, 204 noContent, 401, bare return, post-next override, error recovery, and before/after throws) works without returning Livewire JSON', async ({
    assert,
    cleanup,
  }) => {
    let mode:
      | 'pass'
      | 'early-200'
      | 'early-204'
      | 'early-401'
      | 'bare-return'
      | 'after-403'
      | 'recover-409'
      | 'throw-before'
      | 'throw-after' = 'pass'

    const { port } = await bootApp(cleanup, (router, livewire) => {
      router
        .get('/guarded', async (ctx: any) => livewire.mount(ctx, 'lifecycle-probe'))
        .use(async (ctx: any, next: any) => {
          if (mode === 'early-200') {
            ctx.response.status(200).send({ intercepted: true })
            return
          }
          if (mode === 'early-204') {
            ctx.response.noContent()
            return
          }
          if (mode === 'early-401') {
            ctx.response.status(401).send({ error: 'Unauthorized' })
            return
          }
          if (mode === 'bare-return') {
            return
          }
          if (mode === 'throw-before') {
            throw new Error('mw-throw-before')
          }
          if (mode === 'throw-after') {
            await next()
            throw new Error('mw-throw-after')
          }
          if (mode === 'after-403') {
            await next()
            ctx.response.status(403).send({ blockedAfter: true })
            return
          }
          if (mode === 'recover-409') {
            try {
              await next()
            } catch {
              ctx.response.status(409).send({ recovered: true })
            }
            return
          }
          return next()
        })
    })

    const page = await requestHttp(port, 'GET', '/guarded')
    const snapshotStr = extractFirstSnapshot(page.text)

    // 1. Short-circuit with 200 JSON (status < 300!)
    events = []
    mode = 'early-200'
    const r200 = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(r200.status, 200)
    assert.deepEqual(r200.json(), { intercepted: true })
    assert.deepEqual(events, [])

    // 2. Short-circuit with 204 No Content
    events = []
    mode = 'early-204'
    const r204 = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(r204.status, 204)
    assert.equal(r204.text, '')
    assert.deepEqual(events, [])

    // 3. Short-circuit with 401
    events = []
    mode = 'early-401'
    const r401 = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(r401.status, 401)
    assert.deepEqual(r401.json(), { error: 'Unauthorized' })
    assert.deepEqual(events, [])

    // 4. Bare return without next() and without touching ctx.response
    events = []
    mode = 'bare-return'
    const rBare = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(rBare.status, 200)
    assert.equal(rBare.text, '')
    assert.deepEqual(events, [])

    // 5. Middleware overrides response AFTER next()
    mode = 'after-403'
    const rAfter = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(rAfter.status, 403)
    assert.deepEqual(rAfter.json(), { blockedAfter: true })

    // 6. Middleware catches component error and sends custom 409 response
    mode = 'recover-409'
    const rRecover = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'failAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(rRecover.status, 409)
    assert.deepEqual(rRecover.json(), { recovered: true })

    // 7. Middleware throws before next() -> 500 and component never runs
    events = []
    mode = 'throw-before'
    const rThrowBefore = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(rThrowBefore.status, 500)
    assert.deepEqual(events, [])

    // 8. Middleware throws after next() -> error propagates as 500
    mode = 'throw-after'
    const rThrowAfter = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(rThrowAfter.status, 500)
  })

  test('(d) multiple components from different routes in one POST /livewire/update do not leak ALS, ctx properties, ctx.params, or ctx.view locals (even with non-configurable ctx.view)', async ({
    assert,
    cleanup,
  }) => {
    let blockBeta = false

    class OrgMiddleware {
      async handle(ctx: any, next: () => Promise<void>) {
        const org = ctx.params.org
        if (org === 'beta' && blockBeta) {
          ctx.response.status(403).send({ denied: 'beta' })
          return
        }
        ctx.membership = `member:${org}`
        ctx.view.share({ currentOrg: org })
        await tenantAls.run({ tenant: org, txId: `tx:${org}` }, async () => {
          await next()
        })
      }
    }

    const { port } = await bootApp(
      cleanup,
      (router, livewire) => {
        const mw = router.named({
          org: () => Promise.resolve({ default: OrgMiddleware }),
        })

        router
          .get('/orgs/:org/panel', async (ctx: any) => livewire.mount(ctx, 'lifecycle-probe'))
          .use(mw.org())

        router.get('/public', async (ctx: any) => livewire.mount(ctx, 'public-probe'))
      },
      { withGlobalViewShare: true }
    )

    const acmePage = await requestHttp(port, 'GET', '/orgs/acme/panel')
    const betaPage = await requestHttp(port, 'GET', '/orgs/beta/panel')
    const publicPage = await requestHttp(port, 'GET', '/public')

    const acmeSnap = extractFirstSnapshot(acmePage.text)
    const betaSnap = extractFirstSnapshot(betaPage.text)
    const publicSnap = extractFirstSnapshot(publicPage.text)

    // 1. Single POST /livewire/update with [acme, public, beta]
    events = []
    const res = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: acmeSnap,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
          {
            snapshot: publicSnap,
            updates: {},
            calls: [{ method: 'check', params: [], path: '' }],
          },
          {
            snapshot: betaSnap,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(res.status, 200)
    const [cAcme, cPublic, cBeta] = res.json().components

    assert.include(cAcme.effects.html, 'als=acme:tx:acme')
    assert.include(cAcme.effects.html, 'membership=member:acme')
    assert.include(cAcme.effects.html, 'param=acme')
    assert.include(cAcme.effects.html, 'viewOrg=acme')
    assert.include(cAcme.effects.html, 'globalFlag=from-global')

    assert.include(cPublic.effects.html, 'als=none')
    assert.include(cPublic.effects.html, 'membership=none')
    assert.include(cPublic.effects.html, 'param=none')
    assert.include(cPublic.effects.html, 'viewOrg=none')
    assert.include(cPublic.effects.html, 'globalFlag=from-global')

    assert.include(cBeta.effects.html, 'als=beta:tx:beta')
    assert.include(cBeta.effects.html, 'membership=member:beta')
    assert.include(cBeta.effects.html, 'param=beta')
    assert.include(cBeta.effects.html, 'viewOrg=beta')
    assert.include(cBeta.effects.html, 'globalFlag=from-global')

    // 2. When component 2 (beta) short-circuits in [acme, beta, public], component 3 (public) never runs
    events = []
    blockBeta = true
    const shortRes = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: acmeSnap,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
          {
            snapshot: betaSnap,
            updates: {},
            calls: [{ method: 'runAction', params: [], path: '' }],
          },
          {
            snapshot: publicSnap,
            updates: {},
            calls: [{ method: 'check', params: [], path: '' }],
          },
        ],
      },
    })
    assert.equal(shortRes.status, 403)
    assert.deepEqual(shortRes.json(), { denied: 'beta' })
    assert.notInclude(events, 'public:action:none:none')
  })

  test('(e) a component error after this.stream() ends the streamed response', async ({
    assert,
    cleanup,
  }) => {
    const { port } = await bootApp(cleanup, (router, livewire) => {
      router.get('/streaming', async (ctx: any) => livewire.mount(ctx, 'lifecycle-probe'))
    })
    const page = await requestHttp(port, 'GET', '/streaming')

    const res = await requestHttp(port, 'POST', '/livewire/update', {
      body: {
        components: [
          {
            snapshot: extractFirstSnapshot(page.text),
            updates: {},
            calls: [{ method: 'streamThenFail', params: [], path: '' }],
          },
        ],
      },
    })

    assert.include(res.text, 'partial')
    assert.notInclude(res.text, '"components"')
  })
})
