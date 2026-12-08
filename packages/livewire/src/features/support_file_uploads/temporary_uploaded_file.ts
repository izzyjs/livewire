import { randomUUID } from 'node:crypto'
import type { ApplicationService } from '@adonisjs/core/types'
import { type Disk } from 'flydrive'
import { assertValidTmpFilename, decodeTmpFilename } from './tmp_filename.js'

const LIVEWIRE_FILE_PREFIX = 'livewire-file:'

// Object.create(null) instead of a plain {} literal: this map is consulted via `in`
// and bracket access using an attacker-influenced extension (from the client
// filename), so it must not inherit Object.prototype — otherwise an extension like
// `constructor` or `toString` would resolve to a truthy prototype function and
// bypass the previewability gate.
export const PREVIEWABLE_MIME_TYPES: Record<string, string> = Object.assign(Object.create(null), {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
})

/**
 * Wraps a temporarily-uploaded file living on this package's internal
 * upload Disk. Reconstructed on every hydrate from just the tmp filename
 * (which itself encodes the original client name) — no extra snapshot
 * state needed.
 * PHP parity: TemporaryUploadedFile
 */
export class TemporaryUploadedFile {
  constructor(
    private disk: Disk,
    private tmpFilename: string
  ) {}

  /**
   * PHP parity: getClientOriginalName()
   */
  getClientOriginalName(): string {
    return decodeTmpFilename(this.tmpFilename).originalClientName
  }

  /**
   * PHP parity: getSize()
   */
  async getSize(): Promise<number> {
    const meta = await this.disk.getMetaData(this.tmpFilename)
    return meta.contentLength
  }

  /**
   * PHP parity: getMimeType()
   */
  async getMimeType(): Promise<string> {
    const meta = await this.disk.getMetaData(this.tmpFilename)
    return meta.contentType ?? 'application/octet-stream'
  }

  /**
   * PHP parity: isPreviewable()
   */
  isPreviewable(): boolean {
    const { extension } = decodeTmpFilename(this.tmpFilename)
    return extension.toLowerCase() in PREVIEWABLE_MIME_TYPES
  }

  /**
   * PHP parity: temporaryUrl()
   */
  async temporaryUrl(): Promise<string> {
    const { signedUrlFor } = await import('@adonisjs/core/services/url_builder')

    return (signedUrlFor as any)('livewire.preview-file', [], {
      qs: { file: this.tmpFilename },
      expiresIn: '30m',
    })
  }

  /**
   * PHP parity: exists()
   */
  async exists(): Promise<boolean> {
    return this.disk.exists(this.tmpFilename)
  }

  /**
   * PHP parity: delete()
   */
  async delete(): Promise<void> {
    await this.disk.delete(this.tmpFilename)
  }

  /**
   * Moves the tmp file to permanent storage under app storage/<path>/, using
   * Node fs directly. If no app option is provided, uses AdonisJS core app service.
   * PHP parity: store()
   */
  async store(
    path: string,
    options?: { name?: string; app?: ApplicationService } | string
  ): Promise<string> {
    let name: string | undefined
    let appService: ApplicationService | undefined

    if (typeof options === 'string') {
      name = options
    } else if (options) {
      name = options.name
      appService = options.app
    }

    if (!appService) {
      const appModule = await import('@adonisjs/core/services/app')
      appService = appModule.default
    }

    const { extension } = decodeTmpFilename(this.tmpFilename)
    const finalName = name ?? `${randomUUID()}${extension ? `.${extension}` : ''}`
    const relativePath = `${path}/${finalName}`
    const destination = appService.makePath('storage', path)

    const fs = await import('node:fs/promises')
    await fs.mkdir(destination, { recursive: true })

    const sourceStream = await this.disk.getStream(this.tmpFilename)
    const fsSync = await import('node:fs')
    const destStream = fsSync.createWriteStream(appService.makePath('storage', relativePath))
    const { pipeline } = await import('node:stream/promises')
    await pipeline(sourceStream, destStream)

    return relativePath
  }

  /**
   * The tmp filename as stored on the upload disk — used by _removeUpload
   * and the cleanup command to target this exact file.
   */
  getTmpFilename(): string {
    return this.tmpFilename
  }

  /**
   * PHP parity: serializeForLivewireResponse()
   */
  serializeForLivewireResponse(): string {
    return `${LIVEWIRE_FILE_PREFIX}${this.tmpFilename}`
  }

  /**
   * PHP parity: canUnserialize()
   */
  static canUnserialize(value: unknown): boolean {
    return typeof value === 'string' && value.startsWith(LIVEWIRE_FILE_PREFIX)
  }

  /**
   * PHP parity: unserializeFromLivewireRequest()
   *
   * `value` ultimately traces back to client-controlled request data (a property
   * update payload can carry an arbitrary `livewire-file:...` string through
   * `/livewire/update`, independent of the actual upload flow), so the embedded tmp
   * filename is guarded here at the source — this is the only construction site
   * that isn't already covered by a caller-side `assertValidTmpFilename` check
   * (`_finishUpload`, `_removeUpload`, and the preview route all guard themselves).
   * Throwing here on a malformed/traversal-shaped value is intentional and
   * consistent with those other 3 sites: surfacing a clear error beats silently
   * constructing a wrapper that points at an invalid or dangerous path.
   */
  static unserializeFromLivewireRequest(disk: Disk, value: string): TemporaryUploadedFile {
    const tmpFilename = value.slice(LIVEWIRE_FILE_PREFIX.length)
    assertValidTmpFilename(tmpFilename)
    return new TemporaryUploadedFile(disk, tmpFilename)
  }
}
