import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp, setupFakeAdonisProject } from '../../helpers.js'
import { Component } from '../../../src/component.js'
import { livewireContext, DataStore } from '../../../src/store.js'
import ComponentContext from '../../../src/component_context.js'
import { SupportFileUploads } from '../../../src/features/support_file_uploads/support_file_uploads.js'
import { TemporaryUploadedFile } from '../../../src/features/support_file_uploads/temporary_uploaded_file.js'
import { createUploadDisk } from '../../../src/features/support_file_uploads/upload_disk.js'
import { defaultConfig } from '../../../src/define_config.js'
import { encodeTmpFilename } from '../../../src/features/support_file_uploads/tmp_filename.js'

class UploadTestComponent extends Component {
  photo: any = null

  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('SupportFileUploads', () => {
  test('_startUpload dispatches upload:generatedSignedUrl with a signed URL', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    router.post('/livewire/upload-file', async () => {}).as('livewire.upload-file')
    router.get('/livewire/preview-file', async () => {}).as('livewire.preview-file')
    router.commit()

    const ctx = new HttpContextFactory().create()
    const component = new UploadTestComponent({ ctx, app, router, id: 'x', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const hook = new SupportFileUploads(component, app)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      let dispatchedName: any
      let dispatchedParams: any
      const returnEarly = (v: any) => v

      component.dispatch = ((name: string, params: any) => {
        dispatchedName = name
        dispatchedParams = params
      }) as any

      await hook.call(
        '_startUpload',
        ['photo', [{ name: 'a.png', size: 10, type: 'image/png' }], false],
        returnEarly
      )

      assert.equal(dispatchedName, 'upload:generatedSignedUrl')
      assert.equal(dispatchedParams.name, 'photo')
      assert.isString(dispatchedParams.url)
      assert.include(dispatchedParams.url, '/livewire/upload-file')
      assert.include(dispatchedParams.url, 'signature=')
    })
  })

  test('_finishUpload sets the property to a TemporaryUploadedFile', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new UploadTestComponent({ ctx, app, router, id: 'x', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const hook = new SupportFileUploads(component, app)
    const tmpName = encodeTmpFilename('photo.png')

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      let dispatchedName: string | undefined
      let dispatchedParams: any
      component.dispatch = ((name: string, params: any) => {
        dispatchedName = name
        dispatchedParams = params
      }) as any

      const returnEarly = (v: any) => v
      await hook.call('_finishUpload', ['photo', [tmpName], false, false], returnEarly)

      assert.instanceOf(component.photo, TemporaryUploadedFile)
      assert.equal(component.photo.getClientOriginalName(), 'photo.png')
      assert.equal(dispatchedName, 'upload:finished')
      assert.deepEqual(dispatchedParams, { name: 'photo', tmpFilenames: [tmpName] })
    })
  })

  test('_finishUpload with multiple:true sets an array of TemporaryUploadedFile', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new UploadTestComponent({ ctx, app, router, id: 'x', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const hook = new SupportFileUploads(component, app)
    const tmpNames = [encodeTmpFilename('a.png'), encodeTmpFilename('b.png')]

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const returnEarly = (v: any) => v
      await hook.call('_finishUpload', ['photo', tmpNames, true, false], returnEarly)

      assert.isArray(component.photo)
      assert.lengthOf(component.photo, 2)
      assert.instanceOf(component.photo[0], TemporaryUploadedFile)
    })
  })

  test('_removeUpload deletes the tmp file from disk and clears the property', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new UploadTestComponent({ ctx, app, router, id: 'x', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const hook = new SupportFileUploads(component, app)

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmpName = encodeTmpFilename('remove-me.png')
    await disk.put(tmpName, 'bytes')
    component.photo = new TemporaryUploadedFile(disk, tmpName)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      let dispatchedName: string | undefined
      let dispatchedParams: any
      component.dispatch = ((name: string, params: any) => {
        dispatchedName = name
        dispatchedParams = params
      }) as any

      const returnEarly = (v: any) => v
      await hook.call('_removeUpload', ['photo', tmpName], returnEarly)

      assert.isFalse(await disk.exists(tmpName))
      assert.isNull(component.photo)
      assert.equal(dispatchedName, 'upload:removed')
      assert.deepEqual(dispatchedParams, { name: 'photo', tmpFilename: tmpName })
    })
  })

  test('_removeUpload removes only target item when property is an array', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new UploadTestComponent({ ctx, app, router, id: 'x', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)
    const hook = new SupportFileUploads(component, app)

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmp1 = encodeTmpFilename('file1.png')
    const tmp2 = encodeTmpFilename('file2.png')
    await disk.put(tmp1, 'bytes1')
    await disk.put(tmp2, 'bytes2')

    component.photo = [new TemporaryUploadedFile(disk, tmp1), new TemporaryUploadedFile(disk, tmp2)]

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const returnEarly = (v: any) => v
      await hook.call('_removeUpload', ['photo', tmp1], returnEarly)

      assert.isFalse(await disk.exists(tmp1))
      assert.isTrue(await disk.exists(tmp2))
      assert.isArray(component.photo)
      assert.lengthOf(component.photo, 1)
      assert.equal(component.photo[0].getTmpFilename(), tmp2)
    })
  })

  test('_startUpload via real update request pipeline is allowlisted and triggers hook', async ({
    assert,
    cleanup,
  }) => {
    await setupFakeAdonisProject()
    const { app, router } = await setupApp([
      {
        file: () => import('../../../providers/livewire_provider.js'),
        environment: ['test', 'web'],
      },
    ])
    cleanup(() => app.terminate())
    router.get('/upload-test', () => '')
    router.commit()

    const livewire = await app.container.make('livewire')
    livewire.component('upload-test', UploadTestComponent)

    const ctx = new HttpContextFactory().create()
    const component = await livewire.new(ctx, 'upload-test')
    const context = new ComponentContext(component)
    context.addMemo('path', '/upload-test')
    const dataStore = new DataStore('test-store')
    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const snapshot = await livewire.snapshot(component, context)

      const [, effects] = await livewire.update(ctx, snapshot, {}, [
        {
          method: '_startUpload',
          params: ['photo', [{ name: 'a.png', size: 10, type: 'image/png' }], false],
        },
      ])

      assert.isDefined(effects)
      assert.isDefined(effects.dispatched)
      assert.equal(effects.dispatched[0].name, 'upload:generatedSignedUrl')
    })
  })
})
