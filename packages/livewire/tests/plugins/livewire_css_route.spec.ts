import getPort from 'get-port'
import { test } from '@japa/runner'
import { setupApp, httpServer, runJapaTest, setupFakeAdonisProject } from '../helpers.js'

test.group('/livewire.css route', () => {
  test('serves a stylesheet that hides both [x-cloak] and [wire\\:cloak]', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['test', 'web'],
      },
    ])
    cleanup(() => {
      app.terminate()
    })

    const router = await app.container.make('router')
    router.commit()

    const server = await app.container.make('server')
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}/livewire.css`)

      assert.equal(response.status(), 200)
      const css = response.text()
      assert.include(css, '[x-cloak]')
      assert.include(css, '[wire\\:cloak]')
    })
  })
})
