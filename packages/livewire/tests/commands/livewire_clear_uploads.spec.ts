import { test } from '@japa/runner'
import { setupApp } from '../helpers.js'
import { createUploadDisk } from '../../src/features/support_file_uploads/upload_disk.js'
import { defaultConfig } from '../../src/define_config.js'
import LivewireClearUploads from '../../commands/livewire_clear_uploads.js'

test.group('livewire:clear-uploads', () => {
  test('deletes files older than the retention window, keeps fresh ones', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const disk = createUploadDisk(app, defaultConfig.temporaryFileUpload)
    await disk.put('stale-file.txt', 'old')
    await disk.put('fresh-file.txt', 'new')

    // Backdate stale-file.txt past 24h retention window and fresh-file.txt to 1h ago
    const fs = await import('node:fs/promises')
    const dir = defaultConfig.temporaryFileUpload.location(app)
    const stalePath = dir + '/stale-file.txt'
    const freshPath = dir + '/fresh-file.txt'

    const staleTime = new Date(Date.now() - 25 * 60 * 60 * 1000) // 25 hours ago
    const freshTime = new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago

    await fs.utimes(stalePath, staleTime, staleTime)
    await fs.utimes(freshPath, freshTime, freshTime)

    const ace = await app.container.make('ace')
    const command = await ace.create(LivewireClearUploads, [])
    await command.exec()

    assert.equal(command.exitCode, 0)
    assert.isFalse(await disk.exists('stale-file.txt'))
    assert.isTrue(await disk.exists('fresh-file.txt'))
  })
})
