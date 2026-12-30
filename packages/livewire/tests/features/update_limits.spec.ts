import getPort from 'get-port'
import { test } from '@japa/runner'
import { setupApp, httpServer, setupFakeAdonisProject } from '../helpers.js'
import { Component } from '../../src/component.js'
import { defaultConfig, type Config } from '../../src/define_config.js'

let runs = 0

class Counter extends Component {
  hit() {
    runs++
  }

  async render() {
    return this.view.renderRaw('<div>counter</div>')
  }
}

async function boot(cleanup: (fn: () => any) => void) {
  await setupFakeAdonisProject()
  const { app, router } = await setupApp([
    {
      file: () => import('../../providers/livewire_provider.js'),
      environment: ['test', 'web'],
    },
  ])
  cleanup(() => app.terminate())

  const livewire = await app.container.make('livewire')
  livewire.component('limit-counter', Counter)
  router.get('/counter', async (ctx: any) => livewire.mount(ctx, 'limit-counter'))
  router.commit()

  const server = await app.container.make('server')
  server.use([() => import('@adonisjs/core/bodyparser_middleware')])
  await server.boot()
  const nodeServer = httpServer.create((req, res) => server.handle(req, res))
  const port = await getPort()
  nodeServer.listen(port)
  cleanup(() => {
    nodeServer.close()
  })

  const url = `http://127.0.0.1:${port}`
  const page = await fetch(`${url}/counter`)
  const html = await page.text()
  const snapshot = html
    .match(/wire:snapshot="([^"]+)"/)![1]
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&amp;/g, '&')
  const component = { snapshot, updates: {}, calls: [{ method: 'hit', params: [], path: '' }] }

  runs = 0
  return {
    component,
    limits: app.config.get<Config>('livewire').limits,
    async post(body: string) {
      const response = await fetch(`${url}/livewire/update`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      })
      await response.arrayBuffer()
      return response.status
    },
  }
}

test.group('Update route payload limits', () => {
  test('maxSize counts bytes: the exact limit passes, one byte over is 413', async ({
    assert,
    cleanup,
  }) => {
    const { component, limits, post } = await boot(cleanup)
    // multibyte padding: a character count would be lower than the byte count
    const body = JSON.stringify({ components: [component], pad: 'é'.repeat(10) })

    limits.maxSize = Buffer.byteLength(body)
    assert.equal(await post(body), 200)
    assert.equal(runs, 1)

    limits.maxSize = Buffer.byteLength(body) - 1
    assert.equal(await post(body), 413)
    assert.equal(runs, 1)
  })

  test('maxComponents: the exact limit passes, one over is 400 and runs nothing', async ({
    assert,
    cleanup,
  }) => {
    const { component, limits, post } = await boot(cleanup)
    limits.maxComponents = 2

    assert.equal(await post(JSON.stringify({ components: [component, component] })), 200)
    assert.equal(runs, 2)

    const over = { components: [component, component, component] }
    assert.equal(await post(JSON.stringify(over)), 400)
    assert.equal(runs, 2)
  })

  test('maxComponents is unlimited by default', async ({ assert, cleanup }) => {
    const { component, limits, post } = await boot(cleanup)
    assert.isUndefined(limits.maxComponents)

    assert.equal(await post(JSON.stringify({ components: Array(11).fill(component) })), 200)
    assert.equal(runs, 11)
  })

  test('an undefined maxSize falls back to the default', async ({ assert, cleanup }) => {
    const { component, limits, post } = await boot(cleanup)
    limits.maxSize = undefined as any

    const pad = 'x'.repeat(defaultConfig.limits.maxSize)
    assert.equal(await post(JSON.stringify({ components: [component], pad })), 413)
    assert.equal(runs, 0)
  })

  test('components that is not an array is 400', async ({ assert, cleanup }) => {
    const { component, post } = await boot(cleanup)

    for (const components of [component, 'x', 1, null]) {
      assert.equal(await post(JSON.stringify({ components })), 400, JSON.stringify(components))
    }
    assert.equal(runs, 0)
  })
})
