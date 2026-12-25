import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { inject } from '@adonisjs/core'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../src/component.js'
import Livewire from '../src/livewire.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { edgePluginLivewire } from '../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../src/features/support_decorators/support_decorators.js'
import { SupportEvents } from '../src/features/support_events/support_events.js'
import { bind, computed, on } from '../src/decorators/index.js'
import { setupApp } from './helpers.js'

class Clock {
  now() {
    return 'noon'
  }
}

class Greeter {
  static containerInjections = { _constructor: { dependencies: [Clock] } }

  constructor(private clock: Clock) {}

  greet(name: string) {
    return `${name} at ${this.clock.now()}`
  }
}

class Post {
  static async findOrFail(id: string) {
    const post = new Post()
    post.title = `post ${id}`
    return post
  }

  title = ''
}

class Bound extends Component {
  said = ''

  @bind()
  @inject()
  async mount(_params: { post: string }, post: Post, greeter: Greeter) {
    this.said = greeter.greet(post.title)
  }

  async render() {
    return this.view.renderRaw('<div>{{ said }}</div>')
  }
}

class Target extends Component {
  mounted = ''
  said = ''
  plain = ''

  @inject()
  async mount(params: { name?: string }, greeter: Greeter) {
    this.mounted = greeter.greet(params.name ?? 'nobody')
  }

  @inject()
  async save(greeter: Greeter) {
    this.said = greeter.greet('save')
  }

  @inject()
  async rename(id: string, greeter: Greeter, times?: number) {
    this.said = greeter.greet(`${id}:${times ?? 'once'}`)
  }

  @inject()
  async last(greeter: Greeter, id: string) {
    this.said = greeter.greet(id)
  }

  @on('ping')
  @inject()
  async onPing(payload: { from: string }, greeter: Greeter) {
    this.said = greeter.greet(payload.from)
  }

  untouched(a: string, b: string) {
    this.plain = `${a}${b}`
  }

  @computed()
  @inject()
  async greeting(greeter?: Greeter) {
    return greeter!.greet('computed')
  }

  async render() {
    return this.view.renderRaw('<div>{{ mounted }} {{ said }} {{ await greeting }}</div>')
  }
}

async function boot(cleanup: (fn: () => void) => void) {
  const { app } = await setupApp()
  cleanup(() => app.terminate())
  const features = [...Livewire.FEATURES]
  cleanup(() => {
    Livewire.FEATURES = features
  })

  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators, SupportEvents]

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  ctx.containerResolver = app.container.createResolver()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('target', Target)
  livewire.component('bound', Bound)

  const mount = async () => (await livewire.mount(ctx, 'target', { name: 'mount' }))!
  const call = async (method: string, params: unknown[] = []) => {
    const html = await mount()
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    const [next] = await livewire.update(ctx, snapshot, {}, [{ method, params, metadata: {} }])
    return next
  }

  const bound = async () => (await livewire.mount(ctx, 'bound', { post: '7' }))!

  return { mount, call, bound }
}

test.group('dependency injection', () => {
  test('mount receives its params and its services', async ({ assert, cleanup }) => {
    const { mount } = await boot(cleanup)

    assert.include(await mount(), 'mount at noon')
  })

  test('a mount may bind a model and receive services', async ({ assert, cleanup }) => {
    const { bound } = await boot(cleanup)

    assert.include(await bound(), 'post 7 at noon')
  })

  test('a computed property receives its services', async ({ assert, cleanup }) => {
    const { mount } = await boot(cleanup)

    assert.include(await mount(), 'computed at noon')
  })

  test('{method} gets the values of the page and the services of the container')
    .with([
      { method: 'save', params: [], said: 'save at noon' },
      { method: 'rename', params: ['42'], said: '42:once at noon' },
      { method: 'rename', params: ['42', 3], said: '42:3 at noon' },
      { method: 'last', params: ['42'], said: '42 at noon' },
      { method: '__dispatch', params: ['ping', { from: 'event' }], said: 'event at noon' },
    ])
    .run(async ({ assert, cleanup }, { method, params, said }) => {
      const { call } = await boot(cleanup)

      const next = await call(method, params)
      assert.equal(next.data.said, said)
    })

  test('the browser cannot take the place of a service', async ({ assert, cleanup }) => {
    const { call } = await boot(cleanup)
    const forged = { greet: 'forged' }

    const saved = await call('save', [forged])
    assert.equal(saved.data.said, 'save at noon')
    const renamed = await call('rename', ['1', forged])
    assert.equal(renamed.data.said, '1:[object Object] at noon')
  })

  test('a method without @inject() is called as before', async ({ assert, cleanup }) => {
    const { call } = await boot(cleanup)

    const next = await call('untouched', ['a', 'b'])
    assert.equal(next.data.plain, 'ab')
  })
})
