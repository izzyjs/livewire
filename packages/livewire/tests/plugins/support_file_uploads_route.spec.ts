import getPort from 'get-port'
import { test } from '@japa/runner'
import { setupApp, httpServer, runJapaTest, setupFakeAdonisProject } from '../helpers.js'

test.group('Signed upload route', () => {
  test('accepts a signed upload and returns {paths}', async ({ assert, cleanup }) => {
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
    server.use([() => import('@adonisjs/core/bodyparser_middleware')])
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const url = (signedUrlFor as any)('livewire.upload-file', [], {
      expiresIn: '5m',
      purpose: 'livewire-upload',
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client
        .post(`http://localhost:${port}${url}`)
        .file('files[]', Buffer.from('fake image bytes'), { filename: 'photo.png' })

      assert.equal(response.status(), 200)
      const body = response.body()
      assert.isArray(body.paths)
      assert.lengthOf(body.paths, 1)
      assert.match(body.paths[0], /\.png$/)
    })
  })

  test('full round trip: upload route accepts a weird-extension filename and _finishUpload processes it without throwing', async ({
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
    server.use([() => import('@adonisjs/core/bodyparser_middleware')])
    await server.boot()
    const nodeServer = httpServer.create((req, res) => server.handle(req, res))
    const port = await getPort({ port: 3333 })
    nodeServer.listen(port)
    cleanup(() => {
      nodeServer.close()
    })

    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const url = (signedUrlFor as any)('livewire.upload-file', [], {
      expiresIn: '5m',
      purpose: 'livewire-upload',
    })

    let tmpName = ''
    await runJapaTest(app, async ({ client }) => {
      const response = await client
        .post(`http://localhost:${port}${url}`)
        .file('files[]', Buffer.from('fake bytes'), { filename: 'notes.md~' })

      assert.equal(response.status(), 200)
      const body = response.body()
      assert.lengthOf(body.paths, 1)
      tmpName = body.paths[0]
    })

    const { assertValidTmpFilename } = await import(
      '../../src/features/support_file_uploads/tmp_filename.js'
    )
    assert.doesNotThrow(() => assertValidTmpFilename(tmpName))

    const { SupportFileUploads } = await import(
      '../../src/features/support_file_uploads/support_file_uploads.js'
    )
    const { Component } = await import('../../src/component.js')
    const { livewireContext, DataStore } = await import('../../src/store.js')
    const componentContextModule = await import('../../src/component_context.js')
    const ComponentContext = componentContextModule.default
    const { HttpContextFactory } = await import('@adonisjs/core/factories/http')

    class UploadTestComponent extends Component {
      photo: any = null
      async render() {
        return Promise.resolve('<div></div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new UploadTestComponent({ ctx, app, router, id: 'x', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const hook = new SupportFileUploads(component, app)
    const returnEarly = (v: any) => v

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      await assert.doesNotReject(async () => {
        await hook.call('_finishUpload', ['photo', [tmpName], false, false], returnEarly)
      })
    })

    assert.equal(component.photo.getClientOriginalName(), 'notes.md~')
  })

  test('rejects an unsigned request', async ({ assert, cleanup }) => {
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
      const response = await client.post(`http://localhost:${port}/livewire/upload-file`)
      assert.equal(response.status(), 403)
    })
  })

  test('preview route serves previewable image with correct Content-Type and nosniff headers', async ({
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
    cleanup(() => app.terminate())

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

    const { createUploadDisk } = await import(
      '../../src/features/support_file_uploads/upload_disk.js'
    )
    const { defaultConfig } = await import('../../src/define_config.js')
    const { encodeTmpFilename } = await import(
      '../../src/features/support_file_uploads/tmp_filename.js'
    )

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmpName = encodeTmpFilename('test-photo.png')
    await disk.put(tmpName, 'fake-png-data')

    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const url = (signedUrlFor as any)('livewire.preview-file', [], {
      qs: { file: tmpName },
      expiresIn: '5m',
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}${url}`)
      assert.equal(response.status(), 200)
      assert.equal(response.header('content-type'), 'image/png')
      assert.equal(response.header('x-content-type-options'), 'nosniff')
    })
  })

  test('preview route rejects non-previewable file (e.g. html) with 403', async ({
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
    cleanup(() => app.terminate())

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

    const { createUploadDisk } = await import(
      '../../src/features/support_file_uploads/upload_disk.js'
    )
    const { defaultConfig } = await import('../../src/define_config.js')
    const { encodeTmpFilename } = await import(
      '../../src/features/support_file_uploads/tmp_filename.js'
    )

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmpName = encodeTmpFilename('exploit.html')
    await disk.put(tmpName, '<script>alert(1)</script>')

    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const url = (signedUrlFor as any)('livewire.preview-file', [], {
      qs: { file: tmpName },
      expiresIn: '5m',
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}${url}`)
      assert.equal(response.status(), 403)
    })
  })

  test('preview route rejects an Object.prototype-shaped extension (constructor) with 403', async ({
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
    cleanup(() => app.terminate())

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

    const { createUploadDisk } = await import(
      '../../src/features/support_file_uploads/upload_disk.js'
    )
    const { defaultConfig } = await import('../../src/define_config.js')
    const { encodeTmpFilename } = await import(
      '../../src/features/support_file_uploads/tmp_filename.js'
    )

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmpName = encodeTmpFilename('exploit.constructor')
    await disk.put(tmpName, 'irrelevant bytes')

    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const url = (signedUrlFor as any)('livewire.preview-file', [], {
      qs: { file: tmpName },
      expiresIn: '5m',
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}${url}`)
      assert.equal(response.status(), 403)
    })
  })

  test('preview route rejects malformed or path-traversal tmp filename with 400', async ({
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
    cleanup(() => app.terminate())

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

    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const url = (signedUrlFor as any)('livewire.preview-file', [], {
      qs: { file: '../../etc/passwd' },
      expiresIn: '5m',
    })

    await runJapaTest(app, async ({ client }) => {
      const response = await client.get(`http://localhost:${port}${url}`)
      assert.equal(response.status(), 400)
    })
  })
})
