# SPA Navigation (`wire:navigate`)

Many modern web applications are built as "single page applications" (SPAs). In these applications, each page no longer requires a full browser reload, avoiding the overhead of re-downloading JavaScript and CSS assets on every request.

The alternative is a multi-page application, where every link click requests and renders an entirely new HTML page. **adonisjs-livewire** offers a single-page-application experience via a simple attribute you add to links: `wire:navigate`.

## Basic Usage

Consider a typical `start/routes.ts` file with three Livewire components registered as page routes:

```ts
// start/routes.ts
import router from '@adonisjs/core/services/router'

router.livewire('/', 'dashboard')
router.livewire('/posts', 'show-posts')
router.livewire('/users', 'show-users')
```

By adding `wire:navigate` to each link in a navigation menu, Livewire prevents the browser's default link handling and replaces it with its own, faster version:

```edge
<nav>
  <a href="/" wire:navigate>Dashboard</a>
  <a href="/posts" wire:navigate>Posts</a>
  <a href="/users" wire:navigate>Users</a>
</nav>
```

Here's what happens when a `wire:navigate` link is clicked:

- The user clicks a link
- Livewire prevents the browser from visiting the new page
- Instead, Livewire requests the page in the background and shows a loading bar at the top of the page
- When the HTML for the new page arrives, Livewire replaces the current page's URL, `<title>` tag, and `<body>` contents with the elements from the new page

This results in much faster page load times — often twice as fast — and makes the application "feel" like a JavaScript-powered single page application.

## Redirects

When a component redirects a user to another URL, you can also instruct Livewire to use `wire:navigate` for the transition instead of a full page load. Pass `true` as the second argument to `this.redirect()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class PostForm extends Component {
  async save() {
    // Save post logic...

    return this.redirect('/posts', true)
  }
}
```

Now, instead of a full page request, Livewire replaces the contents and URL of the current page with the new one. See [Redirecting](redirecting) for the full API, including `redirectRoute()`.

## Prefetching Links

By default, Livewire includes a gentle strategy to prefetch pages before a user clicks a link:

- A user presses down on their mouse button
- Livewire starts requesting the page
- The user lifts up on the mouse button to complete the click
- Livewire finishes the request and navigates to the new page

Surprisingly, the time between pressing down and lifting up on the mouse button is often enough to load half or even an entire page from the server.

For a more aggressive approach, use the `.hover` modifier on a link:

```edge
<a href="/posts" wire:navigate.hover>Posts</a>
```

The `.hover` modifier instructs Livewire to prefetch the page after a user has hovered over the link for 60 milliseconds.

> **Prefetching on hover increases server usage.** Because not all users click a link they hover over, adding `.hover` requests pages that may not be needed, though Livewire mitigates some of this overhead by waiting 60 milliseconds before prefetching.

### Preserving Scroll Position (`wire:navigate.preserve-scroll`)

By default, navigating to a new page resets scroll position back to the top. Use `.preserve-scroll` to keep the user's current scroll coordinates:

```edge
<a href="/dashboard?tab=analytics" wire:navigate.preserve-scroll>
  Switch Tab
</a>
```

Modifiers can be chained together in any order:

```edge
<a href="/reports" wire:navigate.hover.preserve-scroll>Reports</a>
<a href="/reports" wire:navigate.preserve-scroll.hover>Reports (same behavior)</a>
```

### Parent Container Propagation

Applying `wire:navigate` to a parent container automatically enables SPA navigation for all descendant `<a>` links:

```edge
<nav wire:navigate class="flex gap-4">
  <a href="/home">Home</a>
  <a href="/about">About</a>
  <a href="/contact">Contact</a>
</nav>
```

## Persisting Elements Across Page Visits (`@persist`)

Sometimes there are parts of the UI you need to persist between page loads, such as audio or video players. For example, a podcasting app might want to keep an episode playing while a user browses other pages.

Wrap an element in the `@persist` tag with a unique key. When a new page is requested via `wire:navigate`, Livewire looks for an element on the new page with a matching key and reuses the existing DOM node instead of recreating it, preserving its state:

```edge
@persist('player')
  <audio src="{{ episode.file }}" controls></audio>
@endpersist
```

If that markup appears on both the current page and the next one, the original element is reused — in the case of an audio player, playback isn't interrupted when navigating from one page to another.

The persisted element must be placed outside your Livewire components — typically in your main layout:

```edge
{{-- resources/views/components/layouts/main.edge --}}
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{ title ?? 'My App' }}</title>
    @livewireStyles()
  </head>
  <body>
    <main>
      {{{ slots.main() }}}
    </main>

    @persist('player')
      <audio src="/stream.mp3" controls></audio>
    @endpersist

    @livewireScripts()
  </body>
</html>
```

`@persist` is a pure markup transform — it emits `<div x-persist="key">...</div>` — the actual DOM-reuse behavior across a `wire:navigate` swap is implemented client-side in the vendored bundle. See [@persist](directive-persist) for the full tag reference, and [@teleport](directive-teleport) for the equivalent that moves markup to another location in the DOM.

### Highlighting Active Links

Highlighting the currently active page link with server-rendered conditionals (e.g. `class="{{ ctx.request.url() === '/' ? 'font-bold' : '' }}"`) does **not** work inside persisted elements, since they are reused between page loads rather than re-rendered. Instead, use one of these two options:

#### Using the `data-current` Attribute

Livewire automatically adds a `data-current` attribute to any `wire:navigate` link that matches the current page, so you can style active links with CSS or Tailwind without any extra directive:

```edge
<nav wire:navigate>
  <a href="/dashboard" class="data-current:font-bold data-current:text-zinc-800">Dashboard</a>
  <a href="/posts" class="data-current:font-bold data-current:text-zinc-800">Posts</a>
  <a href="/users" class="data-current:font-bold data-current:text-zinc-800">Users</a>
</nav>
```

Or with plain CSS:

```css
[data-current] {
  font-weight: bold;
  color: #18181b;
}
```

To disable this behavior on a specific link while still using `wire:navigate`, add `wire:current.ignore`:

```edge
<a href="/posts" wire:navigate wire:current.ignore>Posts</a>
```

#### Using the `wire:current` Directive

Alternatively, use [`wire:current`](wire-current) to add CSS classes to the currently active link explicitly:

```edge
<nav wire:navigate>
  <a href="/dashboard" wire:current="font-bold text-zinc-800">Dashboard</a>
  <a href="/posts" wire:current="font-bold text-zinc-800">Posts</a>
  <a href="/users" wire:current="font-bold text-zinc-800">Users</a>
</nav>
```

Now, when `/posts` is visited, the "Posts" link gets a stronger font treatment than the others.

> Using `data-current` directly is often simpler, since it doesn't require an extra directive and works seamlessly with Tailwind's data-attribute variants. Reach for `wire:current` when you need class names that aren't expressible as pure CSS/Tailwind data selectors.

### Preserving Scroll Position of an Element

By default, Livewire preserves the scroll position of the whole page when navigating back and forth. To preserve the scroll position of an individual persisted element (like a scrollable sidebar), add `wire:navigate:scroll` to the element containing the scrollbar:

```edge
@persist('sidebar')
<div class="overflow-y-scroll" wire:navigate:scroll>
  <!-- ... -->
</div>
@endpersist
```

## JavaScript Hooks

Each page navigation triggers three lifecycle events, dispatched on `document`:

- `livewire:navigate`
- `livewire:navigating`
- `livewire:navigated`

These fire for navigations of every kind: clicking a `wire:navigate` link, calling `Livewire.navigate()` manually, a server redirect with SPA navigation enabled, and browser back/forward button presses.

```js
document.addEventListener('livewire:navigate', (event) => {
  // Triggers when a navigation is about to happen.

  // Can be "cancelled" (prevent the navigation from being performed):
  event.preventDefault()

  // Contains helpful context about the navigation trigger:
  let context = event.detail

  // A URL object of the intended destination of the navigation...
  context.url

  // A boolean indicating whether this navigation was triggered
  // by a back/forward (history state) navigation...
  context.history

  // A boolean indicating whether there's a cached version of this
  // page to use instead of fetching a new one over the network...
  context.cached
})

document.addEventListener('livewire:navigating', (e) => {
  // Triggered when new HTML is about to be swapped onto the page...

  // This is a good place to mutate any HTML before the page
  // is navigated away from...

  // Register an onSwap callback to run code after the new HTML is
  // swapped onto the page but before scripts are loaded. Handy for
  // applying critical styles like dark mode to avoid flickering...
  e.detail.onSwap(() => {
    // ...
  })
})

document.addEventListener('livewire:navigated', () => {
  // Triggered as the final step of any page navigation...

  // Also triggered on the initial page load instead of "DOMContentLoaded"...
})
```

> **Event listeners persist across pages.** When you attach a listener to `document`, it isn't removed when you navigate to a different page. If you only want it to run once, pass `{ once: true }`:
> ```js
> document.addEventListener('livewire:navigated', () => {
>   // ...
> }, { once: true })
> ```

## Manually Visiting a New Page

In addition to `wire:navigate`, call `Livewire.navigate()` from JavaScript to trigger a visit to a new page:

```html
<script>
  Livewire.navigate('/new/url')
</script>
```

## Using with Analytics Software

When navigating with `wire:navigate`, `<script>` tags in the `<head>` only evaluate on the initial page load. This is a problem for analytics tools that rely on a `<script>` snippet re-running on every page change. Google Analytics handles this automatically, but tools like Fathom Analytics need `data-spa="auto"` on the script tag:

```edge
<head>
  <!-- ... -->

  <!-- Fathom Analytics -->
  <script src="https://cdn.usefathom.com/script.js" data-site="ABCDEFG" data-spa="auto" defer></script>
</head>
```

## Script Evaluation

When navigating with `wire:navigate`, it feels like the browser has changed pages, but from the browser's perspective you're technically still on the original page. Scripts and styles execute normally on the first page load, but on subsequent navigations you may need to tweak how you write JavaScript.

### Don't Rely on `DOMContentLoaded`

It's common to place JavaScript inside a `DOMContentLoaded` listener so it only runs once the page has fully loaded. With `wire:navigate`, `DOMContentLoaded` only fires on the first page visit, not subsequent ones.

Swap `DOMContentLoaded` with `livewire:navigated` to run code on every page visit:

```js
-document.addEventListener('DOMContentLoaded', () => {
+document.addEventListener('livewire:navigated', () => {
     // ...
})
```

This is useful for initializing third-party libraries on every navigation, not just the first.

### Scripts in `<head>` Are Loaded Once

If two pages include the same `<script>` tag in the `<head>`, it only runs on the initial visit:

```edge
<!-- Page one -->
<head>
  <script src="/app.js"></script>
</head>

<!-- Page two -->
<head>
  <script src="/app.js"></script>
</head>
```

### New `<head>` Scripts Are Evaluated

If a subsequent page includes a new `<script>` tag in the `<head>` that wasn't present on the initial page, Livewire runs it when the user navigates there:

```edge
<!-- Page one -->
<head>
  <script src="/app.js"></script>
</head>

<!-- Page two -->
<head>
  <script src="/app.js"></script>
  <script src="/third-party.js"></script>
</head>
```

> **Head assets are blocking.** If a new page's `<head>` contains an asset like `<script src="...">`, it's fetched and processed before the navigation completes and the new page is swapped in — surprising, but it ensures scripts that depend on those assets have immediate access to them.

### Reloading When Assets Change

It's common to include a version hash in your main JavaScript file name so users get fresh assets after a deploy rather than a stale cached copy. But once `wire:navigate` means most visits aren't a fresh browser load, users can still receive stale JavaScript.

Add `data-navigate-track` to a `<script>` tag in `<head>` to opt it into this check:

```edge
<!-- Page one -->
<head>
  <script src="/app.js?id=123" data-navigate-track></script>
</head>

<!-- Page two -->
<head>
  <script src="/app.js?id=456" data-navigate-track></script>
</head>
```

When a user visits page two, Livewire detects the fresh asset and triggers a full browser page reload.

> ⚠️ Not yet implemented: Laravel's Vite plugin auto-injects `data-navigate-track` onto `@vite(...)` asset tags. This port has no equivalent auto-injection — if you want reload-on-deploy behavior, add `data-navigate-track` to your bundler's script tags by hand.

Only the tracked element's query string is compared (`?id=456`), not the URI itself (`/app.js`) — a matching URI with a changed query string triggers the reload.

### Scripts in the `<body>` Are Re-evaluated

Because Livewire replaces the entire `<body>` contents on every new page, all `<script>` tags on the new page run:

```edge
<!-- Page one -->
<body>
  <script>console.log('Runs on page one')</script>
</body>

<!-- Page two -->
<body>
  <script>console.log('Runs on page two')</script>
</body>
```

If you have a `<script>` in the body that should only run once, add `data-navigate-once`:

```edge
<script data-navigate-once>
  console.log('Runs only on page one')
</script>
```

## Customizing the Progress Bar

When a page takes longer than 150ms to load, Livewire shows a progress bar at the top of the page. Customize its color or disable it entirely in `config/livewire.ts`:

```ts
import { defineConfig } from 'adonisjs-livewire'

export default defineConfig({
  navigate: {
    showProgressBar: true,
    progressBarColor: '#5A67D8', // Hex, RGB, or named color
  },
})
```

To disable the progress bar globally:

```ts
export default defineConfig({
  navigate: {
    showProgressBar: false,
  },
})
```

## See Also

- [Pages](pages): create routable page components
- [Redirecting](redirecting): navigate programmatically from actions
- [@persist](directive-persist): persist elements across page navigations
- [wire:current](wire-current): highlight the currently active navigation link
