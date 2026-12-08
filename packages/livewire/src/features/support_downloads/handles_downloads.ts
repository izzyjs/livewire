import { readFile } from 'node:fs/promises'
import { store } from '../../store.js'
import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'

/**
 * Trigger a file download in the browser from a component action.
 *
 * The vendored client script (assets/livewire.js's supportFileDownloads.js)
 * expects the whole file base64-encoded straight into the response — it
 * builds a Blob URL client-side and clicks an invisible `<a download>`
 * itself. There's no separate download route/signed URL involved; the
 * bytes travel inside the same `/livewire/update` response as the rest of
 * the component's effects.
 */
export function HandlesDownloads<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    /**
     * @param content Raw file bytes, or a path to read from disk.
     * @param name The filename the browser will save the download as.
     * @param contentType MIME type sent to the browser (defaults to a
     *   generic binary type — the browser doesn't need an accurate one to
     *   save the file correctly, it only affects how it might preview it).
     */
    async download(
      content: Buffer | string,
      name: string,
      contentType: string = 'application/octet-stream'
    ): Promise<void> {
      const bytes = Buffer.isBuffer(content) ? content : await readFile(content)

      store(this).set('download', {
        content: bytes.toString('base64'),
        contentType,
        name,
      })
    }
  }
}
