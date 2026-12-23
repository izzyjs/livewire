import getPort from 'get-port'
import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { SessionMiddlewareFactory } from '@adonisjs/session/factories'
import { setupApp, httpServer, setupFakeAdonisProject } from '../helpers.js'
import { LivewireFactory } from '../../factories/main.js'
import { Component } from '../../src/component.js'
import { Form } from '../../src/form.js'
import Livewire from '../../src/livewire.js'
import { EventBus } from '../../src/event_bus.js'
import { SupportDecorators } from '../../src/features/support_decorators/support_decorators.js'
import { SupportEvents } from '../../src/features/support_events/support_events.js'
import { SupportFormObjects } from '../../src/features/support_form_objects/support_form_objects.js'
import { SupportLazyLoading } from '../../src/features/support_lazy_loading/support_lazy_loading.js'
import { SupportNestingComponents } from '../../src/features/support_nesting_components/support_nesting_components.js'
import { SupportReactiveProps } from '../../src/features/support_reactive_props/support_reactive_props.js'
import { FormObjectSynth } from '../../src/synthesizers/form_object.js'
import { lazy, defer, form, reactive } from '../../src/decorators/index.js'
import { base64 } from '../../src/utils/encoding.js'
import { type ComponentSnapshot } from '../../src/types.js'

/** Every `mount()` that ran, as `component:value` */
let mounts: string[] = []
/** Every action/update/form/reactive side-effect that ran */
let sideEffects: string[] = []

class Profile extends Component {
  owner = 'nobody'
  count = 0

  async mount(params?: any) {
    mounts.push(`profile:${params?.owner}`)
    this.owner = params?.owner ?? 'nobody'
  }

  updating(prop: string, value: any) {
    sideEffects.push(`updating:${prop}=${value}`)
  }

  increment() {
    sideEffects.push('action:increment')
    this.count++
  }

  async render() {
    return this.view.renderRaw('<div>owner={{ owner }} count={{ count }}</div>', {
      owner: this.owner,
      count: this.count,
    })
  }
}

class Invoice extends Profile {
  async mount(params?: any) {
    mounts.push(`invoice:${params?.owner}`)
    this.owner = params?.owner ?? 'nobody'
  }
}

class NoMountComponent extends Component {
  role = 'viewer'

  async render() {
    return this.view.renderRaw('<div>role={{ role }}</div>', { role: this.role })
  }
}

class ProbeForm extends Form {
  title = 'initial'

  boot() {
    sideEffects.push('form:boot')
  }

  mount() {
    sideEffects.push('form:mount')
  }
}

class FormHostComponent extends Component {
  @form()
  declare form: ProbeForm

  owner = 'nobody'

  async mount(params?: any) {
    mounts.push(`form-host:${params?.owner}`)
    this.owner = params?.owner ?? 'nobody'
  }

  async render() {
    return this.view.renderRaw('<div>owner={{ owner }} title={{ form.title }}</div>', {
      owner: this.owner,
      form: this.form,
    })
  }
}

class ReactiveChild extends Component {
  @reactive()
  declare label: string

  async mount(params?: any) {
    mounts.push(`reactive-child:${params?.label}`)
    this.label = params?.label ?? 'init'
  }

  updating(prop: string, value: any) {
    sideEffects.push(`reactive:updating:${prop}=${value}`)
  }

  updated(prop: string, value: any) {
    sideEffects.push(`reactive:updated:${prop}=${value}`)
  }

  async render() {
    return this.view.renderRaw('<div>label={{ label }}</div>', { label: this.label })
  }
}

class ReactiveParent extends Component {
  label = 'v1'
  childLazy = true

  async mount(params?: any) {
    if (params?.childLazy !== undefined) this.childLazy = params.childLazy
  }

  async render() {
    const livewire = await this.app.container.make('livewire')
    const childParams: Record<string, any> = { label: this.label }
    if (this.childLazy) childParams.lazy = true
    const childHtml = await livewire.mount(this.ctx, 'reactive-child', childParams, {
      key: 'child-1',
    })
    return `<div>parent={{ label }}${childHtml}</div>`
  }
}

@lazy()
class DecoratedLazy extends Profile {}

@defer()
class DecoratedDefer extends Profile {}

function extractAllSnapshotsAndTokens(html: string) {
  const snapshots = [...html.matchAll(/wire:snapshot="([^"]+)"/g)].map((m) =>
    JSON.parse(
      m[1]
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&#039;/g, "'")
        .replace(/&amp;/g, '&')
    )
  ) as ComponentSnapshot[]
  const tokens = [...html.matchAll(/__lazyLoad\((?:&#39;|&#039;|')([A-Za-z0-9+/=]+)/g)].map(
    (m) => m[1]
  )
  return { snapshots, tokens }
}

async function setup(cleanup: (fn: () => any) => void) {
  const { app } = await setupApp()
  const features = [...Livewire.FEATURES]
  const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
  const disabled = SupportLazyLoading.disableWhileTesting

  const eventBus = new EventBus()
  app.container.singleton(EventBus, () => eventBus)

  Livewire.FEATURES = [
    SupportDecorators,
    SupportEvents,
    SupportLazyLoading,
    SupportFormObjects,
    SupportNestingComponents,
    SupportReactiveProps,
  ]
  Livewire.PROPERTY_SYNTHESIZERS = [FormObjectSynth]
  await SupportNestingComponents.provide(app)
  await SupportReactiveProps.provide(app)

  SupportLazyLoading.disableWhileTesting = false
  mounts = []
  sideEffects = []
  cleanup(async () => {
    Livewire.FEATURES = features
    Livewire.PROPERTY_SYNTHESIZERS = synths
    SupportLazyLoading.disableWhileTesting = disabled
    await app.terminate()
  })

  const livewire = new LivewireFactory(app).create()
  app.container.singleton('livewire', () => livewire)
  livewire.component('profile', Profile)
  livewire.component('invoice', Invoice)
  livewire.component('no-mount', NoMountComponent)
  livewire.component('form-host', FormHostComponent)
  livewire.component('reactive-parent', ReactiveParent)
  livewire.component('reactive-child', ReactiveChild)
  livewire.component('decorated-lazy', DecoratedLazy)
  livewire.component('decorated-defer', DecoratedDefer)

  const edge = Edge.create()
  const makeCtx = (cookieHeader?: string) => {
    const ctx = new HttpContextFactory().create()
    if (cookieHeader) {
      ctx.request.request.headers.cookie = cookieHeader
    }
    Object.defineProperty(ctx, 'view', {
      value: edge.createRenderer(),
      writable: true,
      configurable: true,
    })
    return ctx
  }

  const sharedSessionMiddleware = await new SessionMiddlewareFactory().create()

  const makeSessionCtx = async (cookieHeader?: string) => {
    const ctx = makeCtx(cookieHeader)
    await sharedSessionMiddleware.handle(ctx, async () => {})
    return ctx
  }

  async function mount(ctx: any, name: string, params: Record<string, any>) {
    const html = (await livewire.mount(ctx, name, params))!
    const { snapshots, tokens } = extractAllSnapshotsAndTokens(html)
    return { html, snapshot: snapshots[0], snapshots, token: tokens[0], tokens }
  }

  /** `update()` consumes the snapshot checksum, so always send a copy */
  async function call(
    ctx: any,
    snapshot: any,
    method: string,
    params: any = [],
    updates: Record<string, any> = {}
  ) {
    const [next, effects] = await livewire.update(ctx, structuredClone(snapshot), updates, [
      { method, params, path: '' } as any,
    ])
    return { snapshot: next as any, html: effects.html as string }
  }

  const lazyLoad = (ctx: any, snapshot: any, token: unknown) =>
    call(ctx, snapshot, '__lazyLoad', [token])

  return { livewire, makeCtx, makeSessionCtx, sharedSessionMiddleware, mount, call, lazyLoad }
}

function tamper(token: string, change: (payload: any) => void) {
  const payload = JSON.parse(base64.decode(token))
  change(payload)
  return base64.encode(JSON.stringify(payload))
}

/** The request is refused with a 419 and no `mount()` or side-effect runs */
async function assertRefused(assert: any, run: () => Promise<any>) {
  const mountsBefore = mounts.length
  const effectsBefore = sideEffects.length
  let result: any
  let error: any
  try {
    result = await run()
  } catch (e) {
    error = e
  }
  assert.isUndefined(
    result,
    `accepted: mounts=${JSON.stringify(mounts.slice(mountsBefore))} effects=${JSON.stringify(sideEffects.slice(effectsBefore))} html=${result?.html}`
  )
  assert.equal(error?.status, 419, error?.message)
  assert.lengthOf(mounts, mountsBefore)
  assert.lengthOf(sideEffects, effectsBefore)
}

test.group('SupportLazyLoading - __lazyLoad token security', () => {
  test('(a) refuses a tampered forMount payload', async ({ assert, cleanup }) => {
    const { makeCtx, mount, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot, token } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })
    const forged = tamper(token, (p) => (p.forMount.owner = 'mallory'))

    await assertRefused(assert, () => lazyLoad(ctx, snapshot, forged))
  })

  test('(a) refuses a token with a tampered, multibyte, or missing checksum', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot, token } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })

    const badChecksum = tamper(token, (p) => (p.checksum = '0'.repeat(64)))
    const multibyteChecksum = tamper(token, (p) => (p.checksum = 'é'.repeat(64)))
    const noChecksum = tamper(token, (p) => delete p.checksum)

    await assertRefused(assert, () => lazyLoad(ctx, snapshot, badChecksum))
    await assertRefused(assert, () => lazyLoad(ctx, snapshot, multibyteChecksum))
    await assertRefused(assert, () => lazyLoad(ctx, snapshot, noChecksum))
  })

  test('(a) refuses malformed tokens and non-iterable call params with 419', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, call, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })

    const tokens = [
      undefined,
      '',
      42,
      { forMount: {} },
      '%%%',
      base64.encode('{'),
      base64.encode('null'),
      base64.encode('"text"'),
      base64.encode('{"__lazyLoadToken":1,"sessionBound":false,"forMount":[]}'),
    ]
    for (const token of tokens) {
      await assertRefused(assert, () => lazyLoad(ctx, snapshot, token))
    }

    for (const badParams of [null, undefined, {}, 42, 'string']) {
      await assertRefused(assert, () => call(ctx, snapshot, '__lazyLoad', badParams))
    }
  })

  test('(b) refuses the token of another component', async ({ assert, cleanup }) => {
    const { makeCtx, mount, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const profile = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })
    const invoice = await mount(ctx, 'invoice', { lazy: true, owner: 'bob' })

    await assertRefused(assert, () => lazyLoad(ctx, invoice.snapshot, profile.token))
  })

  test('(b) refuses the token of the same component with another id', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const alice = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })
    const bob = await mount(ctx, 'profile', { lazy: true, owner: 'bob' })

    await assertRefused(assert, () => lazyLoad(ctx, bob.snapshot, alice.token))
  })

  test('(b) refuses the placeholder wire:snapshot passed as a token AND refuses the token passed as a snapshot (confused deputy)', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, lazyLoad, livewire } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot, token } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })

    const snapshotAsToken = base64.encode(JSON.stringify(snapshot))
    await assertRefused(assert, () => lazyLoad(ctx, snapshot, snapshotAsToken))

    const tokenAsSnapshot = JSON.parse(base64.decode(token))
    await assertRefused(assert, () =>
      livewire.update(ctx, tokenAsSnapshot, { owner: 'mallory' }, [
        { method: 'increment', params: [] } as any,
      ])
    )
  })

  test('(c) refuses updates or non-__lazyLoad calls against an unmounted placeholder', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, livewire } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot, token } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })

    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), { owner: 'mallory' }, [])
    )

    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), null as any, [
        { method: '__lazyLoad', params: [token] } as any,
      ])
    )

    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), {}, [
        { method: '$refresh', params: [] } as any,
      ])
    )
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), {}, [
        { method: 'increment', params: [] } as any,
      ])
    )

    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), { owner: 'mallory' }, [
        { method: '__lazyLoad', params: [token] } as any,
      ])
    )
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), {}, [
        { method: 'increment', params: [] } as any,
        { method: '__lazyLoad', params: [token] } as any,
      ])
    )

    const forged = tamper(token, (p) => (p.forMount.owner = 'mallory'))
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), {}, [
        { method: '__lazyLoad', params: [token] } as any,
        { method: '__lazyLoad', params: [forged] } as any,
      ])
    )
  })

  test('(c) refuses __lazyLoad on a non-lazy component before any updates or earlier calls run', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, livewire } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot } = await mount(ctx, 'profile', { owner: 'alice' })
    const forged = base64.encode(JSON.stringify({ forMount: { owner: 'mallory' } }))

    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(snapshot), { owner: 'mallory' }, [
        { method: 'increment', params: [] } as any,
        { method: '__lazyLoad', params: [forged] } as any,
      ])
    )
    assert.deepEqual(mounts, ['profile:alice'])
  })

  test('(c) refuses __lazyLoad on a non-lazy component without mount() with forged or real signed token', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, call, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot } = await mount(ctx, 'no-mount', {})
    const other = await mount(ctx, 'no-mount', { lazy: true, role: 'admin' })
    const forged = base64.encode(JSON.stringify({ forMount: { role: 'admin' } }))

    await assertRefused(assert, () => lazyLoad(ctx, snapshot, forged))
    await assertRefused(assert, () => lazyLoad(ctx, snapshot, other.token))

    const refreshed = await call(ctx, snapshot, '$refresh')
    assert.include(refreshed.html, 'role=viewer')
  })

  test('(c) refused lazy requests never trigger @form() boot/mount or @reactive() property updates', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, livewire } = await setup(cleanup)
    const ctx = makeCtx()

    // 1. @form() on a lazy placeholder and on a non-lazy component
    const lazyForm = await mount(ctx, 'form-host', { lazy: true, owner: 'alice' })
    const nonLazyForm = await mount(ctx, 'form-host', { owner: 'bob' })
    const forgedFormToken = tamper(lazyForm.token, (p) => (p.forMount.owner = 'mallory'))
    sideEffects = []

    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(lazyForm.snapshot), {}, [
        { method: '__lazyLoad', params: [forgedFormToken] } as any,
      ])
    )
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(lazyForm.snapshot), { owner: 'mallory' }, [])
    )
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(nonLazyForm.snapshot), {}, [
        { method: '__lazyLoad', params: [lazyForm.token] } as any,
      ])
    )

    // 2. @reactive() child in a batched update with its parent
    const parentLazy = await mount(ctx, 'reactive-parent', { childLazy: true })
    const parentSnapshot = parentLazy.snapshots[0]
    const childSnapshot = parentLazy.snapshots[1]
    const forgedChildToken = tamper(parentLazy.tokens[0], (p) => (p.forMount.label = 'pwned'))

    // Parent update records the updated reactive prop for the child in this request
    await livewire.update(ctx, structuredClone(parentSnapshot), { label: 'v2' }, [])
    sideEffects = []

    // Child update with tampered token MUST refuse before Reactive.hydrate mutates/fires hooks
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(childSnapshot), {}, [
        { method: '__lazyLoad', params: [forgedChildToken] } as any,
      ])
    )
    // Child update without __lazyLoad MUST refuse before Reactive.hydrate mutates/fires hooks
    await assertRefused(assert, () =>
      livewire.update(ctx, structuredClone(childSnapshot), {}, [
        { method: '$refresh', params: [] } as any,
      ])
    )
  })

  test('(d) refuses snapshot and token issued to another session or after logout (session.clear)', async ({
    assert,
    cleanup,
  }) => {
    const { makeSessionCtx, mount, lazyLoad } = await setup(cleanup)
    const victim = await makeSessionCtx()
    const attacker = await makeSessionCtx()
    const { snapshot, token } = await mount(victim, 'profile', { lazy: true, owner: 'alice' })

    await assertRefused(assert, () => lazyLoad(attacker, snapshot, token))

    await mount(attacker, 'profile', { lazy: true, owner: 'mallory' })
    await assertRefused(assert, () => lazyLoad(attacker, snapshot, token))

    victim.session.clear()
    await assertRefused(assert, () => lazyLoad(victim, snapshot, token))
  })

  test('(d) refuses a token without session binding when the request has a session', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, makeSessionCtx, mount, lazyLoad } = await setup(cleanup)
    const { snapshot, token } = await mount(makeCtx(), 'profile', { lazy: true, owner: 'alice' })
    const ctx = await makeSessionCtx()

    await assertRefused(assert, () => lazyLoad(ctx, snapshot, token))
  })

  test('(d) refuses a session-bound token when the request has no session', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, makeSessionCtx, mount, lazyLoad } = await setup(cleanup)
    const sessionCtx = await makeSessionCtx()
    const { snapshot, token } = await mount(sessionCtx, 'profile', { lazy: true, owner: 'alice' })

    await assertRefused(assert, () => lazyLoad(makeCtx(), snapshot, token))
  })

  test('(e) ignores duplicate __lazyLoad on an already loaded component', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, call, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot, token } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })

    const loaded = await lazyLoad(ctx, snapshot, token)
    const incremented = await call(ctx, loaded.snapshot, 'increment')
    const again = await lazyLoad(ctx, incremented.snapshot, token)

    assert.deepEqual(mounts, ['profile:alice'])
    assert.include(again.html, 'owner=alice count=1')
    assert.isTrue(again.snapshot.memo.lazyLoaded)
  })

  test('(e) mounts once when __lazyLoad is repeated in the same request', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, livewire } = await setup(cleanup)
    const ctx = makeCtx()
    const { snapshot, token } = await mount(ctx, 'profile', { lazy: true, owner: 'alice' })
    const load = { method: '__lazyLoad', params: [token], path: '' } as any

    const [nextSnapshot, effects] = await livewire.update(ctx, snapshot, {}, [load, load])

    assert.deepEqual(mounts, ['profile:alice'])
    assert.include(effects.html!, 'owner=alice count=0')
    assert.isTrue((nextSnapshot.memo as any).lazyLoaded)
  })

  test('(f) loads with signed params, keeps placeholder snapshot & HTML free of session key, and does not dirty session on reload', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, sharedSessionMiddleware, mount, lazyLoad } = await setup(cleanup)

    // First request creates and persists the session key
    const firstCtx = makeCtx()
    let firstMount!: Awaited<ReturnType<typeof mount>>
    await sharedSessionMiddleware.handle(firstCtx, async () => {
      firstMount = await mount(firstCtx, 'profile', { lazy: true, owner: 'João 漢' })
    })

    assert.deepEqual(mounts, [])
    assert.notProperty(firstMount.snapshot.memo, '__for_mount')
    assert.notProperty(firstMount.snapshot.memo, 'lazyKey')

    const decodedToken = JSON.parse(base64.decode(firstMount.token))
    assert.notProperty(decodedToken, 'lazyKey')
    assert.notProperty(decodedToken, '__sessionKey')
    assert.isTrue(decodedToken.sessionBound)

    const setCookie = firstCtx.response.getHeader('set-cookie')
    const cookieHeader = (Array.isArray(setCookie) ? setCookie : [String(setCookie)])
      .map((c) => c.split(';')[0])
      .join('; ')

    // Second request with the persisted session cookie renders another lazy
    // placeholder without marking the session modified, and loads the first.
    const secondCtx = makeCtx(cookieHeader)
    await sharedSessionMiddleware.handle(secondCtx, async () => {
      assert.isFalse(secondCtx.session.hasBeenModified)
      await mount(secondCtx, 'profile', { lazy: true, owner: 'second' })
      assert.isFalse(secondCtx.session.hasBeenModified)

      const result = await lazyLoad(secondCtx, firstMount.snapshot, firstMount.token)
      assert.deepEqual(mounts, ['profile:João 漢'])
      assert.include(result.html, 'owner=João 漢')
      assert.isTrue(result.snapshot.memo.lazyLoaded)
    })
  })

  test('(f) supports defer, @lazy, @defer, bundle modes, empty params, and lazy component without mount()', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, mount, lazyLoad } = await setup(cleanup)
    const ctx = makeCtx()

    const deferred = await mount(ctx, 'profile', { defer: true, owner: 'def' })
    assert.include(deferred.html, 'x-init=')
    const deferredResult = await lazyLoad(ctx, deferred.snapshot, deferred.token)
    assert.include(deferredResult.html, 'owner=def')

    const decLazy = await mount(ctx, 'decorated-lazy', { owner: 'dl' })
    assert.include(decLazy.html, 'x-intersect=')
    const decLazyResult = await lazyLoad(ctx, decLazy.snapshot, decLazy.token)
    assert.include(decLazyResult.html, 'owner=dl')

    const decDefer = await mount(ctx, 'decorated-defer', { owner: 'dd' })
    assert.include(decDefer.html, 'x-init=')
    const decDeferResult = await lazyLoad(ctx, decDefer.snapshot, decDefer.token)
    assert.include(decDeferResult.html, 'owner=dd')

    const bundled = await mount(ctx, 'profile', { 'lazy.bundle': true, 'owner': 'bun' })
    assert.isFalse((bundled.snapshot.memo as any).lazyIsolated)
    const bundledResult = await lazyLoad(ctx, bundled.snapshot, bundled.token)
    assert.include(bundledResult.html, 'owner=bun')

    const empty = await mount(ctx, 'profile', { lazy: true })
    const emptyResult = await lazyLoad(ctx, empty.snapshot, empty.token)
    assert.include(emptyResult.html, 'owner=nobody')

    const noMount = await mount(ctx, 'no-mount', { lazy: true, role: 'editor' })
    const noMountResult = await lazyLoad(ctx, noMount.snapshot, noMount.token)
    assert.include(noMountResult.html, 'role=editor')
  })

  test('(f) loads after session.regenerate() persisted across requests', async ({
    assert,
    cleanup,
  }) => {
    const { makeCtx, sharedSessionMiddleware, mount, lazyLoad } = await setup(cleanup)

    const ctx1 = makeCtx()
    let mounted!: Awaited<ReturnType<typeof mount>>
    await sharedSessionMiddleware.handle(ctx1, async () => {
      mounted = await mount(ctx1, 'profile', { lazy: true, owner: 'alice' })
      const oldId = ctx1.session.sessionId
      ctx1.session.regenerate()
      assert.notEqual(ctx1.session.sessionId, oldId)
    })

    const setCookie = ctx1.response.getHeader('set-cookie')
    const cookieHeader = (Array.isArray(setCookie) ? setCookie : [String(setCookie)])
      .map((c) => c.split(';')[0])
      .join('; ')

    const ctx2 = makeCtx(cookieHeader)
    await sharedSessionMiddleware.handle(ctx2, async () => {
      const result = await lazyLoad(ctx2, mounted.snapshot, mounted.token)
      assert.include(result.html, 'owner=alice')
    })
  })

  test('(g) HTTP POST /livewire/update enforces token, session, placeholder, and confused-deputy checks with SessionMiddleware', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app: httpApp, router: httpRouter } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['test', 'web'],
      },
    ])
    const prevDisabled = SupportLazyLoading.disableWhileTesting
    SupportLazyLoading.disableWhileTesting = false
    mounts = []
    cleanup(async () => {
      SupportLazyLoading.disableWhileTesting = prevDisabled
      await httpApp.terminate()
    })

    const httpLivewire = await httpApp.container.make('livewire')
    httpLivewire.component('profile', Profile)

    const httpSessionMiddleware = await new SessionMiddlewareFactory().create()
    class TestSessionMiddleware {
      handle(ctx: any, next: any) {
        return httpSessionMiddleware.handle(ctx, next)
      }
    }

    httpRouter.get('/lazy-page', async (ctx) => {
      return await httpLivewire.mount(ctx, 'profile', { lazy: true, owner: 'alice' })
    })
    httpRouter.commit()

    const httpServerInstance = await httpApp.container.make('server')
    httpServerInstance.use([
      () => import('@adonisjs/core/bodyparser_middleware'),
      () => Promise.resolve({ default: TestSessionMiddleware }),
    ])
    await httpServerInstance.boot()

    const nodeServer = httpServer.create((req, res) => httpServerInstance.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    const page = await fetch(`http://localhost:${port}/lazy-page`)
    assert.equal(page.status, 200)
    const html = await page.text()
    const attr = html.match(/wire:snapshot="([^"]+)"/)![1]
    const snapshotStr = attr
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&#039;/g, "'")
      .replace(/&amp;/g, '&')
    const token = html.match(/__lazyLoad\((?:&#39;|&#039;|')([A-Za-z0-9+/=]+)/)![1]
    const cookieHeader = page.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ')

    const postUpdate = (body: any, cookie?: string) =>
      fetch(`http://localhost:${port}/livewire/update`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      })

    // 1. Tampered token -> 419
    const forged = tamper(token, (p) => (p.forMount.owner = 'mallory'))
    const resTampered = await postUpdate(
      {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: '__lazyLoad', params: [forged], path: '' }],
          },
        ],
      },
      cookieHeader
    )
    assert.equal(resTampered.status, 419)

    // 2. Different session (no cookie -> fresh session) -> 419
    const resOtherSession = await postUpdate({
      components: [
        {
          snapshot: snapshotStr,
          updates: {},
          calls: [{ method: '__lazyLoad', params: [token], path: '' }],
        },
      ],
    })
    assert.equal(resOtherSession.status, 419)

    // 3. Confused deputy (token sent as snapshot) -> 419
    const resConfused = await postUpdate(
      {
        components: [
          {
            snapshot: base64.decode(token),
            updates: { owner: 'mallory' },
            calls: [],
          },
        ],
      },
      cookieHeader
    )
    assert.equal(resConfused.status, 419)

    // 4. Placeholder without __lazyLoad -> 419
    const resNoLazy = await postUpdate(
      {
        components: [
          {
            snapshot: snapshotStr,
            updates: { owner: 'mallory' },
            calls: [],
          },
        ],
      },
      cookieHeader
    )
    assert.equal(resNoLazy.status, 419)
    assert.deepEqual(mounts, [])

    // 5. Valid token in the same session -> 200
    const resValid = await postUpdate(
      {
        components: [
          {
            snapshot: snapshotStr,
            updates: {},
            calls: [{ method: '__lazyLoad', params: [token], path: '' }],
          },
        ],
      },
      cookieHeader
    )
    assert.equal(resValid.status, 200)
    const validBody: any = await resValid.json()
    assert.include(validBody.components[0].effects.html, 'owner=alice')
    assert.deepEqual(mounts, ['profile:alice'])
  })
})
