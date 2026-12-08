# File Downloads

Trigger a file download from any component action using `this.download()`.

## Basic Usage

```ts
import { Component } from 'adonisjs-livewire'

export default class ExportButton extends Component {
  async exportCsv() {
    const csv = 'name,email\nAlice,alice@example.com\n'
    await this.download(Buffer.from(csv), 'contacts.csv', 'text/csv')
  }

  async render() {
    return this.view.renderRaw(`<button wire:click="exportCsv">Export CSV</button>`)
  }
}
```

Clicking the button runs `exportCsv()` on the server; the response carries the file back and the browser saves it — no separate download route or redirect involved.

## Signature

```ts
download(content: Buffer | string, name: string, contentType?: string): Promise<void>
```

- **`content`**: either raw bytes (`Buffer`) or a file path (`string`) to read from disk.
- **`name`**: the filename the browser saves the download as.
- **`contentType`**: MIME type sent along with it. Defaults to `application/octet-stream` if omitted; the browser doesn't need an accurate one to save the file correctly, it only affects how it might try to preview it.

## Downloading an Existing File From Disk

Pass a path instead of a `Buffer` — it's read for you:

```ts
import { Component } from 'adonisjs-livewire'
import app from '@adonisjs/core/services/app'

export default class ReportDownload extends Component {
  async downloadReport() {
    const path = app.makePath('storage/reports/monthly.pdf')
    await this.download(path, 'monthly-report.pdf', 'application/pdf')
  }
}
```

## How It Works

Unlike a typical file download (a dedicated route the browser navigates to), this one travels inside the normal `/livewire/update` response: the whole file is base64-encoded into a `download` effect (`{ content, contentType, name }`), and the client script decodes it into a `Blob`, builds a temporary object URL, and clicks an invisible `<a download>` for you. There's no signed URL, no extra request, and no separate route to register — the tradeoff is the whole file has to fit in one JSON response (fine for reports/exports; not a fit for huge files).

## Testing

`Livewire.test()` doesn't have a dedicated download assertion — check the `download` effect directly via `.effects()`:

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'

test('exporting contacts triggers a CSV download', async ({ assert }) => {
  const testable = await Livewire.test(ExportButton).call('exportCsv')

  assert.equal(testable.effects().download?.name, 'contacts.csv')
})
```

`assertFileDownloaded(filename?)` / `assertNoFileDownloaded()` do exist, but only on the Japa **HTTP API client** plugin (a full request/response cycle, not a component-level `Livewire.test()`):

```ts
const response = await client.post('/livewire/update').withLivewire().json({ /* ... */ })

response.livewire().assertFileDownloaded('contacts.csv')
response.livewire().assertNoFileDownloaded()
```
