import { BaseCommand } from '@adonisjs/core/ace'
import { type CommandOptions } from '@adonisjs/core/types/ace'
import { createUploadDisk } from '../src/features/support_file_uploads/upload_disk.js'
import { defaultConfig, type Config } from '../src/define_config.js'

export default class LivewireClearUploads extends BaseCommand {
  static commandName = 'livewire:clear-uploads'
  static description = 'Delete temporary file uploads older than the retention window'

  static options: CommandOptions = {
    startApp: true,
    allowUnknownFlags: false,
    staysAlive: false,
  }

  async run() {
    const config = this.app.config.get<Config>('livewire', defaultConfig)

    if (!config.temporaryFileUpload.cleanup) {
      this.logger.info('Cleanup is disabled (temporaryFileUpload.cleanup = false).')
      return
    }

    const disk = createUploadDisk(this.app, config.temporaryFileUpload)
    const retentionMs = config.temporaryFileUpload.cleanupRetentionHours * 60 * 60 * 1000
    const cutoff = Date.now() - retentionMs

    const fs = await import('node:fs/promises')
    const dir = config.temporaryFileUpload.location(this.app)
    const entries = await fs.readdir(dir).catch(() => [])

    let deleted = 0
    for (const entry of entries) {
      const stat = await fs.stat(`${dir}/${entry}`)
      if (stat.mtimeMs < cutoff) {
        await disk.delete(entry)
        deleted++
      }
    }

    this.logger.success(`Deleted ${deleted} stale temporary upload(s).`)
  }
}
