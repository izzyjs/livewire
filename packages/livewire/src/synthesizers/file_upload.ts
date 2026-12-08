import { Synth } from './synth.js'
import { TemporaryUploadedFile } from '../features/support_file_uploads/temporary_uploaded_file.js'
import { createUploadDisk } from '../features/support_file_uploads/upload_disk.js'
import { defaultConfig, type Config } from '../define_config.js'

/**
 * PHP parity: FileUploadSynth
 */
export class FileUploadSynth extends Synth {
  static key = 'file'

  static match(target: any) {
    return target instanceof TemporaryUploadedFile
  }

  async dehydrate(target: TemporaryUploadedFile, _dehydrateChild?: any) {
    return [target.serializeForLivewireResponse(), {}]
  }

  async hydrate(value: any, _meta?: any, _hydrateChild?: any) {
    if (!TemporaryUploadedFile.canUnserialize(value)) {
      return value
    }

    const config = this.app.config.get<Config>('livewire', defaultConfig)
    const disk = createUploadDisk(this.app, config.temporaryFileUpload)

    return TemporaryUploadedFile.unserializeFromLivewireRequest(disk, value)
  }
}
