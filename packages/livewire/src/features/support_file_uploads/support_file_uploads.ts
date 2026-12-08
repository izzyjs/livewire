import ComponentHook from '../../component_hook.js'
import { defaultConfig, type Config } from '../../define_config.js'
import { createUploadDisk } from './upload_disk.js'
import { TemporaryUploadedFile } from './temporary_uploaded_file.js'
import { assertValidTmpFilename } from './tmp_filename.js'

/**
 * Intercepts the 4 magic method calls the vendored client JS (assets/livewire.js)
 * sends for wire:model="file" uploads. Mirrors SupportEvents's _dispatch pattern.
 * PHP parity: SupportFileUploads
 */
export class SupportFileUploads extends ComponentHook {
  async call(method: string, params: any[], returnEarly?: (value?: any) => void) {
    switch (method) {
      case '_startUpload':
        return this.#startUpload(params[0], params[1], params[2])
      case '_finishUpload':
        return this.#finishUpload(params[0], params[1], params[2], params[3])
      case '_uploadErrored':
        return this.#uploadErrored(params[0], params[1], params[2])
      case '_removeUpload':
        return this.#removeUpload(params[0], params[1])
    }
  }

  async #startUpload(name: string, _fileInfos: any[], _multiple: boolean) {
    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')
    const config = this.app.config.get<Config>('livewire', defaultConfig)

    const url = (signedUrlFor as any)('livewire.upload-file', [], {
      expiresIn: `${config.temporaryFileUpload.maxUploadTime}m`,
      purpose: 'livewire-upload',
    })

    this.component.dispatch('upload:generatedSignedUrl', { name, url })
  }

  async #finishUpload(name: string, paths: string[], multiple: boolean, append: boolean) {
    for (const tmpName of paths) {
      assertValidTmpFilename(tmpName)
    }

    const config = this.app.config.get<Config>('livewire', defaultConfig)
    const disk = createUploadDisk(this.app, config.temporaryFileUpload)

    const files = paths.map((tmpName) => new TemporaryUploadedFile(disk, tmpName))
    const value = multiple ? files : files[0]

    if (append && Array.isArray((this.component as any)[name])) {
      ;(this.component as any)[name] = [...(this.component as any)[name], ...files]
    } else {
      ;(this.component as any)[name] = value
    }

    this.component.dispatch('upload:finished', { name, tmpFilenames: paths })
  }

  async #uploadErrored(name: string, errors: any, multiple: boolean) {
    this.component.dispatch('upload:errored', { name })
    void errors
    void multiple
  }

  async #removeUpload(name: string, tmpFilename: string) {
    assertValidTmpFilename(tmpFilename)

    const config = this.app.config.get<Config>('livewire', defaultConfig)
    const disk = createUploadDisk(this.app, config.temporaryFileUpload)

    await disk.delete(tmpFilename)

    const currentValue = (this.component as any)[name]
    if (Array.isArray(currentValue)) {
      ;(this.component as any)[name] = currentValue.filter((file) => {
        if (file instanceof TemporaryUploadedFile) {
          return file.getTmpFilename() !== tmpFilename
        }
        return file !== tmpFilename
      })
    } else {
      ;(this.component as any)[name] = null
    }

    this.component.dispatch('upload:removed', { name, tmpFilename })
  }
}
