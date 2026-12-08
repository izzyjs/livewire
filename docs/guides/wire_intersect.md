# wire:intersect

The `wire:intersect` directive triggers a server-side action method when an element enters or leaves the browser's viewport. This is useful for lazy loading content, triggering analytics, or creating scroll-based interactions.

`wire:intersect` is a thin wrapper around Alpine's [`x-intersect`](https://alpinejs.dev/plugins/intersect) plugin -- every `x-intersect` modifier works here too.

## Basic Usage

Add `wire:intersect` to an element to run an action when it becomes visible:

```edge
<div wire:intersect="loadMore">
  {{-- Content loads when scrolled into view --}}
</div>
```

When the element enters the viewport, the `loadMore` action will be called on your component.

```ts
import { Component } from 'adonisjs-livewire'

export default class PostFeed extends Component {
  posts: any[] = []
  page = 1

  async loadMore() {
    this.page++
    // Fetch next page of posts...
  }
}
```

## Enter and Leave Events

You can specify whether to run the action on enter, leave, or both:

```edge
{{-- Runs when entering viewport (default) --}}
<div wire:intersect="trackView">...</div>

{{-- Runs when entering viewport (explicit) --}}
<div wire:intersect:enter="trackView">...</div>

{{-- Runs when leaving viewport --}}
<div wire:intersect:leave="pauseVideo">...</div>
```

Note the **colon** before `enter` / `leave` -- these are values, not dot-modifiers.

## Visibility Modifiers

Control how much of the element needs to be visible before triggering:

```edge
{{-- Trigger when any part is visible (default) --}}
<div wire:intersect="load">...</div>

{{-- Trigger when half is visible --}}
<div wire:intersect.half="load">...</div>

{{-- Trigger when fully visible --}}
<div wire:intersect.full="load">...</div>

{{-- Trigger at a custom threshold (0-100) --}}
<div wire:intersect.threshold.25="load">...</div>
```

## Margin

Add a margin around the viewport to trigger the action before/after the element actually enters:

```edge
{{-- Trigger 200px before entering viewport --}}
<div wire:intersect.margin.200px="loadMore">...</div>

{{-- Use percentage-based margin --}}
<div wire:intersect.margin.10%="loadMore">...</div>

{{-- Different margins for each side (top, right, bottom, left) --}}
<div wire:intersect.margin.10%.25px.25px.25px="loadMore">...</div>
```

## Fire Once

Use the `.once` modifier to ensure the action only fires on the first intersection:

```edge
<div wire:intersect.once="trackImpression">
  {{-- Action only fires once, even if scrolled past multiple times --}}
</div>
```

This is particularly useful for analytics or tracking when you only want to record the first time a user sees something.

## Combining Modifiers

You can combine multiple modifiers to create precise behaviors:

```edge
{{-- Load when half visible, only once, with 100px margin --}}
<div wire:intersect.once.half.margin.100px="loadSection">
  {{-- ... --}}
</div>
```

## Common Use Cases

### Infinite Scroll

```edge
<div>
  @each(post in posts)
    <div>{{ post.title }}</div>
  @end

  <div wire:intersect="loadPosts">
    Loading more posts...
  </div>
</div>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class PostFeed extends Component {
  declare posts: any[]
  declare page: number

  async mount() {
    this.posts = []
    this.page = 1
    await this.loadPosts()
  }

  async loadPosts() {
    // Fetch next page and append...
    this.page++
  }
}
```

### Lazy Loading Images

```edge
<div>
  @if(imageLoaded)
    <img src="/path/to/image.jpg" alt="Product">
  @else
    <div wire:intersect.once="loadImage" class="bg-gray-200 h-64">
      {{-- Placeholder --}}
    </div>
  @endif
</div>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class ProductImage extends Component {
  imageLoaded = false

  loadImage() {
    this.imageLoaded = true
  }
}
```

### Tracking Visibility

```edge
<div wire:intersect:enter.once="trackView" wire:intersect:leave="trackLeave">
  {{-- Track when users view and leave this content --}}
</div>
```

## Comparison with Alpine's x-intersect

If you're familiar with Alpine.js, `wire:intersect` works similarly to `x-intersect` but triggers Livewire server-side actions instead of Alpine expressions. The modifiers and behavior are identical -- `wire:intersect` simply delegates to Alpine's intersect plugin under the hood.

If you need to run a client-side Alpine expression instead of a server round-trip, use [`x-intersect`](https://alpinejs.dev/plugins/intersect) directly.

## Modifier Reference

| Modifier | Description |
| --- | --- |
| `.once` | Only fire the action on the first intersection |
| `.half` | Trigger when half of the element is visible |
| `.full` | Trigger when the entire element is visible |
| `.threshold.[0-100]` | Trigger at a custom visibility threshold percentage |
| `.margin.[value]` | Add margin around the viewport (e.g. `.margin.200px`, `.margin.10%`) |
| `:enter` | Explicitly trigger on enter (default behavior) |
| `:leave` | Trigger when leaving the viewport |
