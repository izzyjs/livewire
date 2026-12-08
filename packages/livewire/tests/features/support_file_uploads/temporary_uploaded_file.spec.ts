import { test } from '@japa/runner'
import { setupApp } from '../../helpers.js'
import { createUploadDisk } from '../../../src/features/support_file_uploads/upload_disk.js'
import { encodeTmpFilename } from '../../../src/features/support_file_uploads/tmp_filename.js'
import { TemporaryUploadedFile } from '../../../src/features/support_file_uploads/temporary_uploaded_file.js'

test.group('TemporaryUploadedFile', (group) => {
  let disk: any

  group.each.setup(async () => {
    const { app, router } = await setupApp()
    router.post('/livewire/upload-file', async () => {}).as('livewire.upload-file')
    router.get('/livewire/preview-file', async () => {}).as('livewire.preview-file')
    router.commit()
    disk = createUploadDisk(app, {
      location: (a) => a.tmpPath('livewire-file-uploads-test-2'),
      maxUploadTime: 5,
      cleanup: true,
      maxSize: 1024,
      cleanupRetentionHours: 24,
    })
    return () => app.terminate()
  })

  test('getClientOriginalName recovers the original filename', async ({ assert }) => {
    const tmpName = encodeTmpFilename('avatar.png')
    await disk.put(tmpName, Buffer.from('fake-png-bytes'))

    const file = new TemporaryUploadedFile(disk, tmpName)
    assert.equal(file.getClientOriginalName(), 'avatar.png')
  })

  test('getSize reads the real file size from disk', async ({ assert }) => {
    const tmpName = encodeTmpFilename('doc.txt')
    await disk.put(tmpName, 'twelve bytes')

    const file = new TemporaryUploadedFile(disk, tmpName)
    assert.equal(await file.getSize(), 12)
  })

  test('isPreviewable is true for image extensions, false otherwise', ({ assert }) => {
    const image = new TemporaryUploadedFile(disk, encodeTmpFilename('photo.jpg'))
    const doc = new TemporaryUploadedFile(disk, encodeTmpFilename('report.pdf'))

    assert.isTrue(image.isPreviewable())
    assert.isFalse(doc.isPreviewable())
  })

  test('isPreviewable is false for Object.prototype-shaped extensions (constructor, toString)', ({
    assert,
  }) => {
    const constructorFile = new TemporaryUploadedFile(disk, encodeTmpFilename('a.constructor'))
    const toStringFile = new TemporaryUploadedFile(disk, encodeTmpFilename('b.toString'))

    assert.isFalse(constructorFile.isPreviewable())
    assert.isFalse(toStringFile.isPreviewable())
  })

  test('exists reflects whether the tmp file is actually on disk', async ({ assert }) => {
    const tmpName = encodeTmpFilename('gone.txt')
    const file = new TemporaryUploadedFile(disk, tmpName)

    assert.isFalse(await file.exists())

    await disk.put(tmpName, 'content')
    assert.isTrue(await file.exists())
  })

  test('delete removes the tmp file from disk', async ({ assert }) => {
    const tmpName = encodeTmpFilename('bye.txt')
    await disk.put(tmpName, 'content')
    const file = new TemporaryUploadedFile(disk, tmpName)

    await file.delete()
    assert.isFalse(await disk.exists(tmpName))
  })

  test('serializeForLivewireResponse produces the livewire-file: prefix', ({ assert }) => {
    const tmpName = encodeTmpFilename('x.txt')
    const file = new TemporaryUploadedFile(disk, tmpName)

    assert.equal(file.serializeForLivewireResponse(), `livewire-file:${tmpName}`)
  })

  test('canUnserialize recognizes the prefix, unserializeFromLivewireRequest rebuilds the wrapper', ({
    assert,
  }) => {
    const tmpName = encodeTmpFilename('y.txt')
    const serialized = `livewire-file:${tmpName}`

    assert.isTrue(TemporaryUploadedFile.canUnserialize(serialized))
    assert.isFalse(TemporaryUploadedFile.canUnserialize('not-a-file'))

    const file = TemporaryUploadedFile.unserializeFromLivewireRequest(disk, serialized)
    assert.instanceOf(file, TemporaryUploadedFile)
    assert.equal(file.getClientOriginalName(), 'y.txt')
  })

  test('temporaryUrl returns a signed URL pointing at the preview route', async ({
    assert,
    cleanup: _cleanup,
  }) => {
    const tmpName = encodeTmpFilename('preview-me.png')
    await disk.put(tmpName, 'bytes')
    const file = new TemporaryUploadedFile(disk, tmpName)

    const url = await file.temporaryUrl()

    assert.isString(url)
    assert.include(url, '/livewire/preview-file')
    assert.include(url, 'signature=')
  })

  test('store moves the tmp file to permanent app storage and returns the relative path', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const tmpName = encodeTmpFilename('final.png')
    await disk.put(tmpName, 'permanent bytes')
    const file = new TemporaryUploadedFile(disk, tmpName)

    const storedPath = await file.store('avatars', { app })

    assert.match(storedPath, /^avatars\/.+\.png$/)

    const fs = await import('node:fs/promises')
    const fullPath = app.makePath('storage', storedPath)
    const content = await fs.readFile(fullPath, 'utf-8')
    assert.equal(content, 'permanent bytes')
  })
})
