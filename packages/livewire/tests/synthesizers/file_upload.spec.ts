import { test } from '@japa/runner'
import { setupApp } from '../helpers.js'
import ComponentContext from '../../src/component_context.js'
import { Component } from '../../src/component.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { FileUploadSynth } from '../../src/synthesizers/file_upload.js'
import { TemporaryUploadedFile } from '../../src/features/support_file_uploads/temporary_uploaded_file.js'
import { createUploadDisk } from '../../src/features/support_file_uploads/upload_disk.js'
import { defaultConfig } from '../../src/define_config.js'
import { encodeTmpFilename } from '../../src/features/support_file_uploads/tmp_filename.js'

class DummyComponent extends Component {
  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('FileUploadSynth', () => {
  test('match recognizes a TemporaryUploadedFile instance', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const file = new TemporaryUploadedFile(disk, encodeTmpFilename('a.txt'))

    assert.isTrue(FileUploadSynth.match(file))
    assert.isFalse(FileUploadSynth.match('just a string'))
    assert.isFalse(FileUploadSynth.match(42))
  })

  test('dehydrate/hydrate round-trip preserves the file reference', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    const tmpName = encodeTmpFilename('roundtrip.txt')
    await disk.put(tmpName, 'content')

    const ctx = new HttpContextFactory().create()
    const component = new DummyComponent({ ctx, app, router, id: 'x', name: 'dummy' })
    const context = new ComponentContext(component)
    const synth = new FileUploadSynth(context, 'photo', app)

    const original = new TemporaryUploadedFile(disk, tmpName)
    const [serialized, meta] = await synth.dehydrate(original, async (_k: string, v: any) => v)

    assert.equal(serialized, `livewire-file:${tmpName}`)
    assert.deepEqual(meta, {})

    const hydrated = await synth.hydrate(serialized, meta, async (_k: string, v: any) => v)

    assert.instanceOf(hydrated, TemporaryUploadedFile)
    assert.equal(hydrated.getClientOriginalName(), 'roundtrip.txt')
  })

  test('hydrate throws when given a malformed/traversal-shaped livewire-file value', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new DummyComponent({ ctx, app, router, id: 'x', name: 'dummy' })
    const context = new ComponentContext(component)
    const synth = new FileUploadSynth(context, 'photo', app)

    await assert.rejects(async () => {
      await synth.hydrate('livewire-file:../../etc/passwd', {}, async (_k: string, v: any) => v)
    })
  })
})
