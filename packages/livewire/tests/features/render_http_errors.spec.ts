import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../src/component.js'
import Livewire from '../../src/livewire.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../../src/features/support_decorators/support_decorators.js'
import { computed } from '../../src/decorators/index.js'
import { setupApp } from '../helpers.js'

class HttpError extends Error {
  constructor(public status: number) {
    super('refused')
  }
}

class FromComputed extends Component {
  @computed()
  async secret(): Promise<string> {
    throw new HttpError(403)
  }

  async render() {
    return this.view.render('livewire/secret')
  }
}

class FromMount extends Component {
  async mount() {
    throw new HttpError(404)
  }
}

class FromMethod extends Component {
  refuse() {
    throw new HttpError(403)
  }

  async render() {
    return this.view.render('livewire/method')
  }
}

class FromEdgeComponent extends FromMethod {
  async render() {
    return this.view.render('livewire/wrapper')
  }
}

class ServerError extends Component {
  refuse() {
    throw new HttpError(500)
  }

  async render() {
    return this.view.render('livewire/method')
  }
}

class Parent extends Component {
  child = ''

  async render() {
    return this.view.render('livewire/parent')
  }
}

async function setup(cleanup: (fn: () => void) => void) {
  const { app } = await setupApp()
  const features = [...Livewire.FEATURES]
  cleanup(() => {
    Livewire.FEATURES = features
  })
  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators]
  const edge = Edge.create({ cache: true }).use(edgePluginLivewire(app, livewire, '1.0.0'))
  edge.registerTemplate('livewire/secret', { template: '<div>{{ secret }}</div>' })
  edge.registerTemplate('livewire/method', { template: '<div>{{ refuse() }}</div>' })
  edge.registerTemplate('partial', { template: '<b>{{ run() }}</b>' })
  edge.registerTemplate('livewire/wrapper', {
    template: "<div>\n@!component('partial', { run: refuse })\n</div>",
  })
  edge.registerTemplate('livewire/parent', { template: '<div>\n@!livewire(child)\n</div>' })
  edge.registerTemplate('page', { template: "@!livewire('from-mount')" })
  edge.registerTemplate('plain', { template: '{{ refuse() }}' })

  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('from-computed', FromComputed)
  livewire.component('from-mount', FromMount)
  livewire.component('from-method', FromMethod)
  livewire.component('from-edge-component', FromEdgeComponent)
  livewire.component('server-error', ServerError)
  livewire.component('parent', Parent)

  return { livewire, edge, ctx }
}

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error) => error
  )

test.group('HTTP errors thrown while a component renders', () => {
  test('keep their class and status: {name}')
    .with([
      { name: 'from-computed', status: 403 },
      { name: 'from-method', status: 403 },
      { name: 'from-edge-component', status: 403 },
    ])
    .run(async ({ assert, cleanup }, { name, status }) => {
      const { livewire, ctx } = await setup(cleanup)

      for (const error of [
        await rejection(livewire.mount(ctx, name)),
        await rejection(livewire.mount(ctx, 'parent', { child: name })),
      ]) {
        assert.instanceOf(error, HttpError)
        assert.equal(error.status, status)
      }
    })

  test('keep their status when a child fails in mount()', async ({ assert, cleanup }) => {
    const { livewire, ctx } = await setup(cleanup)

    const error = await rejection(livewire.mount(ctx, 'parent', { child: 'from-mount' }))

    assert.instanceOf(error, HttpError)
    assert.equal(error.status, 404)
  })

  test('keep their status in a page that embeds the component', async ({ assert, cleanup }) => {
    const { edge, ctx } = await setup(cleanup)

    const error = await rejection(edge.render('page', { request: { ctx } }))

    assert.instanceOf(error, HttpError)
    assert.equal(error.status, 404)
  })

  test('a server error still points at the template', async ({ assert, cleanup }) => {
    const { livewire, ctx } = await setup(cleanup)

    const error = await rejection(livewire.mount(ctx, 'server-error'))

    assert.equal(error.code, 'E_RUNTIME_EXCEPTION')
  })

  test('a template outside Livewire is left alone', async ({ assert, cleanup }) => {
    const { edge } = await setup(cleanup)
    const refuse = () => {
      throw new HttpError(403)
    }

    const error = await rejection(edge.render('plain', { refuse }))

    assert.equal(error.code, 'E_RUNTIME_EXCEPTION')
  })
})
