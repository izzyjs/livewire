import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { BaseModel } from '@adonisjs/lucid/orm'
import { Component } from '../src/component.js'
import Livewire from '../src/livewire.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { edgePluginLivewire } from '../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../src/features/support_decorators/support_decorators.js'
import { SupportEvents } from '../src/features/support_events/support_events.js'
import { ModelSynth } from '../src/synthesizers/model.js'
import { DateSynth } from '../src/synthesizers/date.js'
import { ArraySynth } from '../src/synthesizers/array.js'
import { Synth } from '../src/synthesizers/synth.js'
import { assignClientObject } from '../src/utils/client_input.js'
import { locked, form } from '../src/decorators/index.js'
import { Form } from '../src/form.js'
import { FormObjectSynth } from '../src/synthesizers/form_object.js'
import { SupportFormObjects } from '../src/features/support_form_objects/support_form_objects.js'
import { setupApp } from './helpers.js'

/**
 * Everything in `updates` and `calls` comes from the browser without a
 * checksum. These tests send what an attacker would.
 */

class Account extends BaseModel {
  static async find(id: any): Promise<any> {
    const account = new Account()
    ;(account as any).loadedId = id
    return account
  }
}

class Target extends Component {
  name = 'Ada'
  count = 0
  pings = 0
  flag = false
  items = ['a', 'b', 'c']
  profile: Record<string, any> = { city: 'Lisbon' }
  @locked() secret = 'S'
  @locked() owner = { id: 1 }
  @locked() enabled = false
  account: any = null

  increment() {
    this.count++
  }

  onPing() {
    this.pings++
  }

  getListeners() {
    return { ping: 'onPing' }
  }

  async render() {
    const loaded = this.account?.loadedId ?? 'none'
    return this.view.renderRaw(`<div>{{ name }} {{ count }} {{ secret }} loaded:${loaded}</div>`)
  }
}

async function boot(app: any, cleanup: (fn: () => void) => void) {
  const features = [...Livewire.FEATURES]
  const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
  cleanup(() => {
    Livewire.FEATURES = features
    Livewire.PROPERTY_SYNTHESIZERS = synths
  })

  ModelSynth.register('Account', Account)
  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators, SupportEvents]
  Livewire.PROPERTY_SYNTHESIZERS = [ModelSynth]

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('target', Target)

  const mountAndSnapshot = async () => {
    const html = (await livewire.mount(ctx, 'target'))!
    return JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
  }

  const update = async (updates: Record<string, any>, calls: any[] = []) => {
    const snapshot = await mountAndSnapshot()
    return livewire.update(
      ctx,
      snapshot,
      updates,
      calls.map((c) => ({ params: [], metadata: {}, ...c }))
    )
  }

  return { livewire, ctx, update, mountAndSnapshot }
}

test.group('client input | prototype pollution', () => {
  test('rejects {path} without touching any prototype')
    .with([
      { path: '__proto__.polluted' },
      { path: 'constructor.prototype.polluted' },
      { path: 'profile.__proto__.polluted' },
      { path: 'profile.constructor.prototype.polluted' },
    ])
    .run(async ({ assert, cleanup }, { path }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { update } = await boot(app, cleanup)

      await assert.rejects(() => update({ [path]: 'yes' }), /refusing to update/)

      assert.isUndefined((Target.prototype as any).polluted)
      assert.isUndefined((Object.prototype as any).polluted)
      assert.isUndefined(({} as any).polluted)
    })

  test('a "__proto__" key inside an object value is not copied onto a form', ({ assert }) => {
    const target: any = { name: 'a' }
    assignClientObject(target, JSON.parse('{"__proto__": {"polluted": 1}, "name": "b"}'))

    assert.equal(target.name, 'b')
    assert.isUndefined(target.polluted)
    assert.strictEqual(Object.getPrototypeOf(target), Object.prototype)
  })
})

test.group('client input | callable methods', () => {
  test('framework method {method} cannot be called from the browser')
    .with([
      { method: 'setViewPath' },
      { method: '__setRouter' },
      { method: '__getRouter' },
      { method: '__edgeRenders' },
      { method: 'setId' },
      { method: 'redirect' },
      { method: 'skipRender' },
      { method: 'getListeners' },
      { method: 'mount' },
      { method: 'render' },
      { method: 'constructor' },
      { method: 'toString' },
      { method: 'hasOwnProperty' },
    ])
    .run(async ({ assert, cleanup }, { method }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { update } = await boot(app, cleanup)

      await assert.rejects(() => update({}, [{ method }]), /does not exist or is not callable/)
    })

  test('methods the component declares are still callable', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [snapshot] = await update({}, [{ method: 'increment' }])
    assert.equal(snapshot.data.count, 1)
  })

  test('__dispatch runs the listener exactly once', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [snapshot] = await update({}, [{ method: '__dispatch', params: ['ping', {}] }])
    assert.equal(snapshot.data.pings, 1)
  })

  test('__dispatch ignores names inherited by the listener map', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [snapshot] = await update({}, [{ method: '__dispatch', params: ['constructor', {}] }])
    assert.equal(snapshot.data.pings, 0)
  })
})

test.group('client input | @locked', () => {
  test('{label} cannot change a locked property')
    .with([
      { label: 'a direct update', updates: { secret: 'HACKED' }, calls: [] },
      { label: 'a nested update', updates: { 'owner.id': 999 }, calls: [] },
      { label: '$set', updates: {}, calls: [{ method: '$set', params: ['secret', 'HACKED'] }] },
      { label: '$sync', updates: {}, calls: [{ method: '$sync', params: ['secret', 'HACKED'] }] },
      { label: '$toggle', updates: {}, calls: [{ method: '$toggle', params: ['enabled'] }] },
    ])
    .run(async ({ assert, cleanup }, { updates, calls }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { update } = await boot(app, cleanup)

      await assert.rejects(() => update(updates, calls), /locked/i)
    })

  test('$set and $toggle still work on ordinary properties', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [snapshot] = await update({}, [
      { method: '$set', params: ['name', 'Grace'] },
      { method: '$toggle', params: ['flag'] },
    ])
    assert.equal(snapshot.data.name, 'Grace')
    assert.isTrue(snapshot.data.flag)
  })
})

test.group('client input | property writes', () => {
  test('internal field {property} cannot be written')
    .with([
      { property: 'viewPath' },
      { property: 'view' },
      { property: 'ctx' },
      { property: 'app' },
      { property: '__id' },
      { property: '__name' },
      { property: 'increment' },
    ])
    .run(async ({ assert, cleanup }, { property }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { update } = await boot(app, cleanup)

      await assert.rejects(() => update({ [property]: 'x' }), /cannot be updated/)
    })

  test('an unknown key does not drop the updates after it', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [snapshot] = await update({ nope: 1, count: 5, name: 'Grace' })
    assert.equal(snapshot.data.count, 5)
    assert.equal(snapshot.data.name, 'Grace')
  })

  test('__rm__ removes an array item', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [snapshot] = await update({ 'items.1': '__rm__' })
    assert.deepEqual(snapshot.data.items, ['a', 'c'])
  })
})

test.group('client input | synthesizers', () => {
  test('a model tuple sent by the browser never loads a row', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { update } = await boot(app, cleanup)

    const [, effects] = await update({
      account: [null, { s: 'mdl', model: 'Account', key: 4242 }],
    })
    assert.notInclude(effects.html!, '4242')
  })

  test('a model property hydrates with the key from the signed snapshot', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx, mountAndSnapshot } = await boot(app, cleanup)

    // A persisted account in the snapshot, signed as the server would sign it
    const snapshot = await mountAndSnapshot()
    delete snapshot.checksum
    snapshot.data.account = [null, { s: 'mdl', model: 'Account', key: 7 }]
    snapshot.checksum = (livewire as any).checksum.generate(snapshot)

    const [, effects] = await livewire.update(
      ctx,
      snapshot,
      { account: [null, { s: 'mdl', model: 'Account', key: 4242 }] },
      []
    )
    assert.include(effects.html!, 'loaded:7')
    assert.notInclude(effects.html!, '4242')
  })
})

class LoginForm extends Form {
  email = ''
  password = ''
}

class LoginPage extends Component {
  @form()
  declare form: LoginForm

  async render() {
    return this.view.renderRaw('<div>{{ form.email }}</div>')
  }
}

async function bootLogin(app: any, cleanup: (fn: () => void) => void) {
  const features = [...Livewire.FEATURES]
  const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
  cleanup(() => {
    Livewire.FEATURES = features
    Livewire.PROPERTY_SYNTHESIZERS = synths
  })

  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators, SupportFormObjects]
  Livewire.PROPERTY_SYNTHESIZERS = [FormObjectSynth]

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('login', LoginPage)

  return async (updates: Record<string, any>) => {
    const html = (await livewire.mount(ctx, 'login'))!
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    return livewire.update(ctx, snapshot, updates, [])
  }
}

test.group('client input | @form() properties', () => {
  test('the browser can update a @form() property as a whole object', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const update = await bootLogin(app, cleanup)

    const [snapshot, effects] = await update({ form: { email: 'a@b.c', password: 'secret' } })
    assert.include(JSON.stringify(snapshot.data.form), 'a@b.c')
    assert.include(effects.html, 'a@b.c')
  })

  test('the browser can update a single field of a @form() property', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const update = await bootLogin(app, cleanup)

    const [snapshot] = await update({ 'form.email': 'x@y.z' })
    assert.include(JSON.stringify(snapshot.data.form), 'x@y.z')
  })

  test('a prototype key inside a form update is still refused', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const update = await bootLogin(app, cleanup)

    await assert.rejects(() => update({ 'form.__proto__.polluted': 1 }), /refusing to update/)
    assert.isUndefined((Object.prototype as any).polluted)
  })
})

/** A synthesizer relying on the base dehydrate: its value travels unescaped */
class Raw {
  a: any = null
}

class RawSynth extends Synth {
  static key = 'raw'

  static match(target: any) {
    return target instanceof Raw
  }

  async dehydrate(target: Raw) {
    return [{ ...target }, {}]
  }

  async hydrate(value: any) {
    return Object.assign(new Raw(), value)
  }
}

let loads = 0

class Spy extends BaseModel {
  static async find(): Promise<any> {
    loads++
    return new Spy()
  }
}

const seen: any[] = []

class Bag extends Component {
  list: any[] = []
  map: Record<string, any> = {}
  raw = new Raw()

  async render() {
    seen.push(this.list[0], this.map.a, this.raw.a)
    return this.view.renderRaw('<div></div>')
  }
}

test.group('client input | tuples written by the client stay data', () => {
  test('{prop} keeps a {s} tuple as data across updates and requests')
    .with(['mdl', 'date'].flatMap((s) => ['list.0', 'map.a', 'raw.a'].map((prop) => ({ s, prop }))))
    .run(async ({ assert, cleanup }, { s, prop }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { livewire, ctx } = await boot(app, cleanup)
      ModelSynth.register('Spy', Spy)
      Livewire.PROPERTY_SYNTHESIZERS = [ModelSynth, DateSynth, RawSynth, ArraySynth]
      livewire.component('bag', Bag)
      loads = 0
      seen.length = 0

      const tuple =
        s === 'mdl' ? [null, { s, model: 'Spy', key: 1 }] : ['2020-01-01T00:00:00.000Z', { s }]
      const html = (await livewire.mount(ctx, 'bag'))!
      let snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))

      // one write per request: from the second on, the signed data already holds it
      const updates = { [prop]: tuple }
      ;[snapshot] = await livewire.update(ctx, snapshot, updates, [])
      ;[snapshot] = await livewire.update(ctx, snapshot, updates, [])
      await livewire.update(ctx, snapshot, updates, [])

      assert.equal(loads, 0)
      for (const value of seen) assert.isFalse(value instanceof Date || value instanceof Spy)
    })

  test('{prop} inside a container sent in the same request keeps a {s} tuple as data')
    .with(['mdl', 'date'].flatMap((s) => ['list.0', 'map.a', 'raw.a'].map((prop) => ({ s, prop }))))
    .run(async ({ assert, cleanup }, { s, prop }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { livewire, ctx } = await boot(app, cleanup)
      ModelSynth.register('Spy', Spy)
      Livewire.PROPERTY_SYNTHESIZERS = [ModelSynth, DateSynth, RawSynth, ArraySynth]
      livewire.component('bag', Bag)
      loads = 0
      seen.length = 0

      const tuple =
        s === 'mdl' ? [null, { s, model: 'Spy', key: 1 }] : ['2020-01-01T00:00:00.000Z', { s }]
      const [name, key] = prop.split('.')
      const updates = { [name]: name === 'list' ? [tuple] : { [key]: tuple }, [prop]: tuple }
      const html = (await livewire.mount(ctx, 'bag'))!
      let snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))

      ;[snapshot] = await livewire.update(ctx, snapshot, structuredClone(updates), [])
      ;[snapshot] = await livewire.update(ctx, snapshot, structuredClone(updates), [])
      await livewire.update(ctx, snapshot, structuredClone(updates), [])

      assert.equal(loads, 0)
      for (const value of seen) assert.isFalse(value instanceof Date || value instanceof Spy)
    })

  test('update() leaves the signed snapshot data untouched', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx } = await boot(app, cleanup)
    Livewire.PROPERTY_SYNTHESIZERS = [DateSynth, RawSynth, ArraySynth]
    livewire.component('bag', Bag)

    const html = (await livewire.mount(ctx, 'bag'))!
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    delete snapshot.checksum
    const date = ['2020-01-01T00:00:00.000Z', { s: 'date' }]
    snapshot.data.map = { a: date }
    snapshot.data.list = [[structuredClone(date)], { s: 'arr' }]
    snapshot.checksum = (livewire as any).checksum.generate(snapshot)
    const signed = structuredClone(snapshot.data)
    seen.length = 0

    await livewire.update(ctx, snapshot, { 'map.b': 'x', 'list.1': 'y' }, [])

    assert.deepEqual(snapshot.data, signed)
    assert.instanceOf(seen[0], Date)
    assert.instanceOf(seen[1], Date)
  })
})
