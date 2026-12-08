import getPort from 'get-port'
import { test } from '@japa/runner'
import edge from 'edge.js'
import { Component } from '../../src/component.js'
import { setupApp, httpServer, runJapaTest, setupFakeAdonisProject } from '../helpers.js'

test.group('Router Livewire Chaining', (group) => {
  group.each.timeout(10_000)

  group.setup(() => {
    edge.registerTemplate('components/layouts/main', {
      template: '{{{ await $slots.main() }}}',
    })
  })

  test('router.livewire() returns route that supports standard AdonisJS route chaining', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app, router } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['web'],
      },
    ])
    cleanup(() => app.terminate())

    const route = router.livewire('/test-route', 'test-component').as('test.route.name')

    assert.isDefined(route)
    assert.equal(route.getName(), 'test.route.name')
    assert.isFunction(route.lazy)
    assert.isFunction(route.defer)
  })

  test('router.livewire().lazy() renders placeholder with x-intersect', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app, router } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['web', 'test'],
      },
    ])
    cleanup(() => app.terminate())

    const livewire = await app.container.make('livewire')
    class LazyPageComponent extends Component {
      async render() {
        return '<div>Full Page Content</div>'
      }
      async placeholder() {
        return '<div class="loading-spinner">Loading...</div>'
      }
    }
    livewire.component('lazy-page', LazyPageComponent)

    router.livewire('/lazy-page', 'lazy-page').lazy()
    await router.commit()

    const server = await app.container.make('server')
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}/lazy-page`)

      assert.equal(response.status(), 200)
      const text = response.text()
      assert.include(text, 'loading-spinner')
      assert.include(text, 'x-intersect=')
      assert.include(text, '$wire.__lazyLoad')
      assert.notInclude(text, 'Full Page Content')
    })
  })

  test('router.livewire().defer() renders placeholder with x-init', async ({ assert, cleanup }) => {
    await setupFakeAdonisProject()
    const { app, router } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['web', 'test'],
      },
    ])
    cleanup(() => app.terminate())

    const livewire = await app.container.make('livewire')
    class DeferPageComponent extends Component {
      async render() {
        return '<div>Full Page Defer Content</div>'
      }
      async placeholder() {
        return '<div class="defer-spinner">Deferred Loading...</div>'
      }
    }
    livewire.component('defer-page', DeferPageComponent)

    router.livewire('/defer-page', 'defer-page').defer()
    await router.commit()

    const server = await app.container.make('server')
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}/defer-page`)

      assert.equal(response.status(), 200)
      const text = response.text()
      assert.include(text, 'defer-spinner')
      assert.include(text, 'x-init=')
      assert.include(text, '$wire.__lazyLoad')
      assert.notInclude(text, 'Full Page Defer Content')
    })
  })

  test('router.livewire().lazy({ isolate: false }) sets lazy.bundle and renders placeholder with x-intersect', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app, router } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['web', 'test'],
      },
    ])
    cleanup(() => app.terminate())

    const livewire = await app.container.make('livewire')
    class LazyBundleComponent extends Component {
      async render() {
        return '<div>Full Page Lazy Bundle Content</div>'
      }
      async placeholder() {
        return '<div class="loading-spinner">Loading Bundle...</div>'
      }
    }
    livewire.component('lazy-bundle', LazyBundleComponent)

    router.livewire('/lazy-bundle', 'lazy-bundle').lazy({ isolate: false })
    await router.commit()

    const server = await app.container.make('server')
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}/lazy-bundle`)

      assert.equal(response.status(), 200)
      const text = response.text()
      assert.include(text, 'loading-spinner')
      assert.include(text, 'x-intersect=')
      assert.include(text, '$wire.__lazyLoad')
      assert.notInclude(text, 'Full Page Lazy Bundle Content')

      const snapshotMatch = text.match(/wire:snapshot="([^"]+)"/)
      assert.isNotNull(snapshotMatch)
      const snapshot = JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))
      assert.isFalse(snapshot.memo.lazyIsolated)
      assert.isFalse(snapshot.memo.lazyLoaded)
    })
  })

  test('router.livewire().defer({ isolate: false }) sets defer.bundle and renders placeholder with x-init', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app, router } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['web', 'test'],
      },
    ])
    cleanup(() => app.terminate())

    const livewire = await app.container.make('livewire')
    class DeferBundleComponent extends Component {
      async render() {
        return '<div>Full Page Defer Bundle Content</div>'
      }
      async placeholder() {
        return '<div class="defer-spinner">Deferred Bundle Loading...</div>'
      }
    }
    livewire.component('defer-bundle', DeferBundleComponent)

    router.livewire('/defer-bundle', 'defer-bundle').defer({ isolate: false })
    await router.commit()

    const server = await app.container.make('server')
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}/defer-bundle`)

      assert.equal(response.status(), 200)
      const text = response.text()
      assert.include(text, 'defer-spinner')
      assert.include(text, 'x-init=')
      assert.include(text, '$wire.__lazyLoad')
      assert.notInclude(text, 'Full Page Defer Bundle Content')

      const snapshotMatch = text.match(/wire:snapshot="([^"]+)"/)
      assert.isNotNull(snapshotMatch)
      const snapshot = JSON.parse(snapshotMatch![1].replace(/&quot;/g, '"'))
      assert.isFalse(snapshot.memo.lazyIsolated)
      assert.isFalse(snapshot.memo.lazyLoaded)
    })
  })
})
