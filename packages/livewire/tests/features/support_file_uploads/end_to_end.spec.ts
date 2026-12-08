import { test } from '@japa/runner'
import { LivewireFactory } from '../../../factories/livewire_factory.js'
import { Component } from '../../../src/component.js'
import { TemporaryUploadedFile } from '../../../src/features/support_file_uploads/temporary_uploaded_file.js'
import { encodeTmpFilename } from '../../../src/features/support_file_uploads/tmp_filename.js'
import { createUploadDisk } from '../../../src/features/support_file_uploads/upload_disk.js'
import { defaultConfig } from '../../../src/define_config.js'
import { setupApp } from '../../helpers.js'
import { SupportFileUploads } from '../../../src/features/support_file_uploads/support_file_uploads.js'
import { FileUploadSynth } from '../../../src/synthesizers/file_upload.js'

class PhotoFormComponent extends Component {
  photo: any = null
  saved = false

  async save() {
    if (this.photo) {
      await this.photo.store('avatars', { app: this.app })
    }
    this.saved = true
  }

  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('FileUploads end-to-end', () => {
  test('upload -> finish -> save persists the file to permanent storage', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.registerPropertySynthesizer([FileUploadSynth])
    app.container.singleton('livewire', () => livewire)
    livewire.component('photo-form', PhotoFormComponent)

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmpName = encodeTmpFilename('e2e.png')
    await disk.put(tmpName, 'e2e bytes')

    const testable = await livewire.test(PhotoFormComponent)
    const component = testable.instance() as PhotoFormComponent

    const { DataStore, livewireContext } = await import('../../../src/store.js')
    const { HttpContextFactory } = await import('@adonisjs/core/factories/http')
    const componentContextModule = await import('../../../src/component_context.js')
    const ComponentContext = componentContextModule.default

    const dataStore = new DataStore('test-store')
    const ctx = new HttpContextFactory().create()
    const context = new ComponentContext(component)

    const hook = new SupportFileUploads(component, app)
    const returnEarly = (v: any) => v

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      await hook.call('_finishUpload', ['photo', [tmpName], false, false], returnEarly)
    })

    assert.instanceOf(component.photo, TemporaryUploadedFile)

    await testable.call('save')
    assert.isTrue(testable.get('saved'))

    const fs = await import('node:fs/promises')
    const files = await fs.readdir(app.makePath('storage', 'avatars')).catch(() => [])
    assert.isTrue(files.some((f) => f.endsWith('.png')))
  })
})
