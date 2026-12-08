import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../helpers.js'
import { Component } from '../../src/component.js'
import { livewireContext, DataStore, store } from '../../src/store.js'
import ComponentContext from '../../src/component_context.js'
import { SupportDownloads } from '../../src/features/support_downloads/support_downloads.js'

class DownloadsTestComponent extends Component {
  async render() {
    return Promise.resolve('<div>Downloads Test</div>')
  }
}

test.group('HandlesDownloads', () => {
  test('download() with a Buffer base64-encodes the content into the store', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new DownloadsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const dataStore = new DataStore('test-store')
    const componentContext = new ComponentContext(component, false)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        await component.download(Buffer.from('hello world'), 'greeting.txt', 'text/plain')

        assert.deepEqual(store(component).get('download'), {
          content: Buffer.from('hello world').toString('base64'),
          contentType: 'text/plain',
          name: 'greeting.txt',
        })
      }
    )
  })

  test('download() with a file path reads the file from disk and base64-encodes it', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create('report.pdf', 'fake pdf bytes')
    const filePath = fs.basePath + '/report.pdf'

    const ctx = new HttpContextFactory().create()
    const component = new DownloadsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const dataStore = new DataStore('test-store')
    const componentContext = new ComponentContext(component, false)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        await component.download(filePath, 'report.pdf', 'application/pdf')

        const download = store(component).get('download')
        assert.equal(download.name, 'report.pdf')
        assert.equal(download.contentType, 'application/pdf')
        assert.equal(download.content, Buffer.from('fake pdf bytes').toString('base64'))
      }
    )
  })

  test('download() defaults contentType to application/octet-stream when omitted', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new DownloadsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const dataStore = new DataStore('test-store')
    const componentContext = new ComponentContext(component, false)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        await component.download(Buffer.from('x'), 'file.bin')

        assert.equal(store(component).get('download').contentType, 'application/octet-stream')
      }
    )
  })
})

test.group('SupportDownloads', () => {
  test('dehydrate() pushes the download effect when download() was called', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new DownloadsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const dataStore = new DataStore('test-store')
    const componentContext = new ComponentContext(component, false)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        await component.download(Buffer.from('data'), 'file.txt', 'text/plain')

        const feature = new SupportDownloads(component, app)
        await feature.dehydrate(componentContext)

        assert.deepEqual(componentContext.effects.download, {
          content: Buffer.from('data').toString('base64'),
          contentType: 'text/plain',
          name: 'file.txt',
        })
      }
    )
  })

  test('dehydrate() does nothing when download() was never called', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new DownloadsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const dataStore = new DataStore('test-store')
    const componentContext = new ComponentContext(component, false)

    await livewireContext.run(
      { dataStore, context: componentContext, features: [], ctx },
      async () => {
        const feature = new SupportDownloads(component, app)
        await feature.dehydrate(componentContext)

        assert.isUndefined(componentContext.effects.download)
      }
    )
  })
})
