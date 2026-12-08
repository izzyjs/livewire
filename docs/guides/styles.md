# Styles (`@livewireStyles`)

**adonisjs-livewire** ships a small built-in stylesheet that handles loading-state visibility, offline indicators, dirty-state indicators, Alpine cloaking, and the navigation progress bar color. It's served from a dedicated `/livewire.css` route and included via the `@livewireStyles()` Edge tag.

## Component Styles

Component templates can contain `<style>` blocks. Livewire extracts them from component HTML, stamps own-template elements with `data-lw-scope`, and scopes ordinary selectors to that component instance. Nested Livewire component DOM is not stamped by its parent. Use `<style global>` only for intentionally unscoped CSS.

Component style markup is removed from the response HTML. `@keyframes` and `@font-face` remain global CSS constructs.

## Including Styles (`@livewireStyles`)

Place the `@livewireStyles()` tag in the `<head>` of your layout template:

```edge
{{-- resources/views/components/layouts/app.edge --}}
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>
      {{ title || 'App' }}
    </title>

    @livewireStyles()
    </head>
    <body>
      {{{ $slots.main() }}}
      @livewireScripts()
      </body>
    </html>
```

The `@livewireStyles()` directive emits a `<link>` tag referencing the framework's CSS endpoint:

```html
<link rel="stylesheet" href="/livewire.css?v=..." />
```

That endpoint (`/livewire.css`, registered by `livewire_provider.ts`) returns the CSS below on every request, with a one-year `Cache-Control` header.

## Emitted CSS Utility Rules

### Loading States (`[wire:loading]`)

Elements decorated with `wire:loading` (and its `.delay*` and display modifiers, such as `.inline-block`, `.inline`, `.block`, `.flex`, `.table`, `.grid`, `.inline-flex`) are hidden by default and shown while a request is in flight — see [Loading States](loading-states) and [`wire:loading`](wire-loading):

```css
[wire\:loading],
[wire\:loading\.delay],
[wire\:loading\.inline-block],
[wire\:loading\.inline],
[wire\:loading\.block],
[wire\:loading\.flex],
[wire\:loading\.table],
[wire\:loading\.grid],
[wire\:loading\.inline-flex] {
  display: none;
}

[wire\:loading\.delay\.none],
[wire\:loading\.delay\.shortest],
[wire\:loading\.delay\.shorter],
[wire\:loading\.delay\.short],
[wire\:loading\.delay\.default],
[wire\:loading\.delay\.long],
[wire\:loading\.delay\.longer],
[wire\:loading\.delay\.longest] {
  display: none;
}
```

### Offline Indicators (`[wire:offline]`)

Elements decorated with `wire:offline` are hidden by default and displayed when the browser loses internet connectivity:

```css
[wire\:offline] {
  display: none;
}
```

### Dirty State Indicators (`[wire:dirty]`)

Non-input elements decorated with `wire:dirty` are hidden by default and displayed when form values differ from the server snapshot:

```css
[wire\:dirty]:not(textarea):not(input):not(select) {
  display: none;
}
```

### Cloaking (`[x-cloak]` and `[wire:cloak]`)

Both `[x-cloak]` and `[wire\:cloak]` are hidden with `display: none !important` while Alpine/Livewire initialize the element. The client bundle also removes the `wire:cloak` attribute from the element once it's initialized (mirroring `x-cloak`'s own removal), so the element becomes visible immediately after hydration:

```css
[x-cloak],
[wire\:cloak] {
  display: none !important;
}
```

### Navigation Progress Bar Color Variable

The stylesheet also sets the CSS variable `--livewire-progress-bar-color`, used by the [`navigate`](navigate) progress bar:

```css
:root {
  --livewire-progress-bar-color: #5a67d8;
}
```

## Customizing the Navigation Progress Bar Color

The default color comes from `config/livewire.ts`, so the easiest way to change it is to update `navigate.progressBarColor` — the value is interpolated straight into the served stylesheet:

```ts
import { defineConfig } from 'adonisjs-livewire'

export default defineConfig({
  navigate: {
    showProgressBar: true,
    progressBarColor: '#6366F1', // Custom hex or CSS color
  },
})
```

Alternatively, override the CSS variable in your application's own global stylesheet (loaded after `@livewireStyles()`):

```css
:root {
  --livewire-progress-bar-color: #10b981;
}
```

## Loading External CSS

Use the `@assets` tag to declare any per-page or global CSS/JS you need (it's automatically deduplicated by a generated key, so it's safe to repeat across multiple instances of the same component):

```edge
@assets
<link rel="stylesheet" href="/css/counter.css" />
@end
```

See [JavaScript](javascript) for more on how `@assets` and `@script` work together.
