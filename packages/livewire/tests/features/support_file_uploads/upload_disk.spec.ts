import { test } from '@japa/runner'
import { setupApp } from '../../helpers.js'
import { createUploadDisk } from '../../../src/features/support_file_uploads/upload_disk.js'

test.group('createUploadDisk', () => {
  test('creates a Disk rooted at the configured location', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const disk = createUploadDisk(app, {
      location: (a) => a.tmpPath('livewire-file-uploads-test'),
      maxUploadTime: 5,
      cleanup: true,
      maxSize: 1024,
      cleanupRetentionHours: 24,
    })

    await disk.put('probe.txt', 'hello')
    assert.isTrue(await disk.exists('probe.txt'))
    assert.equal(await disk.get('probe.txt'), 'hello')

    await disk.delete('probe.txt')
  })
})
