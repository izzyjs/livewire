# File Uploads

**adonisjs-livewire** provides native temporary file uploads out of the box. Files are uploaded asynchronously in the background before form submission and exposed as `TemporaryUploadedFile` instances on your component properties.

## Single File Uploads

Bind a component property to a file input using `wire:model`:

```ts
import { Component } from 'adonisjs-livewire'
import type TemporaryUploadedFile from 'adonisjs-livewire/features/support_file_uploads/temporary_uploaded_file'

export default class ProfileAvatar extends Component {
  photo: TemporaryUploadedFile | null = null

  async save() {
    if (this.photo) {
      // Move temporary file to persistent storage: storage/uploads/avatars/
      const filePath = await this.photo.store('uploads/avatars')
    }
  }

  async render() {
    return this.view.render('livewire/profile_avatar')
  }
}
```

In your Edge template:

```edge
<form wire:submit="save">
  <input type="file" wire:model="photo" />

  @if(photo)
    <p>File selected: {{ photo.getClientOriginalName() }}</p>
  @endif

  <button type="submit">Upload Avatar</button>
</form>
```

## Multiple File Uploads

To allow multiple file uploads, set the `multiple` attribute on your HTML `<input type="file">`. The corresponding component property will contain an array of `TemporaryUploadedFile` instances:

```ts
import { Component } from 'adonisjs-livewire'
import type TemporaryUploadedFile from 'adonisjs-livewire/features/support_file_uploads/temporary_uploaded_file'

export default class GalleryUpload extends Component {
  photos: TemporaryUploadedFile[] = []

  async save() {
    for (const photo of this.photos) {
      await photo.store('uploads/gallery')
    }
  }
}
```

```edge
<form wire:submit="save">
  <input type="file" wire:model="photos" multiple />

  <button type="submit">Upload All Photos</button>
</form>
```

## Uploading to a Form Object

File inputs can also be bound to a field of a [Form Object](forms), such as `wire:model="form.avatar"`. Give the field an initial value (`avatar: TemporaryUploadedFile | null = null`) or decorate it with `@validate()`.

## Previewing Image Uploads (`temporaryUrl`)

Use `await photo.temporaryUrl()` to generate temporary signed preview URLs for uploaded images:

```ts
import { Component } from 'adonisjs-livewire'
import type TemporaryUploadedFile from 'adonisjs-livewire/features/support_file_uploads/temporary_uploaded_file'

export default class AvatarPreview extends Component {
  photo: TemporaryUploadedFile | null = null
}
```

In Edge template:

```edge
<div>
  <input type="file" wire:model="photo" />

  @if(photo && photo.isPreviewable())
    <img src="{{ await photo.temporaryUrl() }}" alt="Preview" class="w-32 h-32 rounded-full" />
  @endif
</div>
```

> `isPreviewable()` returns `true` for supported image MIME types (`png`, `jpg`, `jpeg`, `gif`, `bmp`, `webp`). Temporary URLs expire after 30 minutes.

## Upload Progress

While a file is uploading, the vendored client dispatches DOM `CustomEvent`s on the input element (and its ancestors, since they bubble) so you can build custom progress indicators:

| Event | `detail` | Fired when |
|---|---|---|
| `livewire-upload-start` | `{ id, property }` | The upload begins. |
| `livewire-upload-progress` | `{ progress }` | Periodically, with `progress` as a 0-100 percentage. |
| `livewire-upload-finish` | `{ id, property }` | The upload completes successfully. |
| `livewire-upload-error` | `{ id, property }` | The upload fails. |
| `livewire-upload-cancel` | `{ id, property }` | The upload is cancelled (also clears the file input's value). |

```edge
<input type="file" wire:model="photo" x-on:livewire-upload-start="uploading = true" x-on:livewire-upload-finish="uploading = false" x-on:livewire-upload-progress="progress = $event.detail.progress" x-data="{ uploading: false, progress: 0 }" />

<div x-show="uploading">
  <progress max="100" x-bind:value="progress"></progress>
</div>
```

Every element that triggers a file upload also gets [`data-loading` styling and the `wire:loading`/`wire:target` treatment](loading-states) for free, so `wire:loading wire:target="photo"` works during an upload the same way it does for any other request.

## Cancelling Uploads

`$wire` exposes upload-specific magic actions for cancelling or removing an in-progress or already-uploaded file:

```edge
<button type="button" wire:click="$cancelUpload('photo')">Cancel Upload</button>

<button type="button" wire:click="$removeUpload('photo', '{{ photo.getTmpFilename() }}')">Remove File</button>
```

`$cancelUpload` aborts the in-flight HTTP request and clears any queued uploads for that property. `$removeUpload` deletes an already-finished temporary file from disk and removes it from the component property (from the array, when the property holds multiple files).

## `TemporaryUploadedFile` API Reference

The `TemporaryUploadedFile` class provides the following helper methods:

| Method | Description |
|---|---|
| `getClientOriginalName()` | Returns the original filename sent by the client. |
| `await getSize()` | Returns the file size in bytes. |
| `await getMimeType()` | Returns the file MIME type (e.g. `'image/png'`). |
| `isPreviewable()` | Returns `true` if the file format supports image previews. |
| `await temporaryUrl()` | Generates a temporary signed preview URL (expires in 30 minutes). |
| `await store(path, { name? })` | Persists the file to `storage/<path>/` and returns the path. |
| `await exists()` | Returns `true` if the temporary file exists on disk. |
| `await delete()` | Deletes the temporary file from disk immediately. |

## Temporary Upload Configuration

Configure temporary upload limits and retention policies in `config/livewire.ts`:

```ts
import { defineConfig } from 'adonisjs-livewire'

export default defineConfig({
  temporaryFileUpload: {
    maxUploadTime: 5, // Maximum upload duration in minutes (default: 5)
    maxSize: 12 * 1024 * 1024, // Maximum file size in bytes (default: 12MB)
    cleanup: true, // Enable automatic cleanup of old temporary files
    cleanupRetentionHours: 24, // Delete temporary files older than 24 hours
  },
})
```

> Note: Body size enforcement is processed by AdonisJS's core bodyparser first before Livewire's `maxSize` check runs.

## Cleaning Up Temporary Files CLI

To manually purge expired temporary uploads, execute the Ace CLI command:

```bash
node ace livewire:clear-uploads
```

This command deletes temporary upload files that exceed `cleanupRetentionHours`.
