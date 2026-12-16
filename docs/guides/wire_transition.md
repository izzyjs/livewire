# wire:transition

`wire:transition` enables smooth animations when elements appear, disappear, or change during a Livewire update. Unlike JavaScript-based animation libraries, it hooks into the browser's native [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API), which is hardware-accelerated and handled natively by the browser.

## Basic usage

Add `wire:transition` to any element that may be added, removed, or changed during a Livewire update:

```ts
// app/components/show_post.ts
import { Component } from 'adonisjs-livewire'

export default class ShowPost extends Component {
  declare post: Post
  declare showComments: boolean

  mount({ post }: { post: Post }) {
    this.post = post
    this.showComments = false
  }
}
```

```edge
<div>
  <button wire:click="$toggle('showComments')">Toggle comments</button>

  @if($showComments)
    <div wire:transition>
      @each(comment in $post.comments)
        <div>{{ comment.body }}</div>
      @end
    </div>
  @endif
</div>
```

When the comments appear or disappear, the browser will smoothly crossfade them instead of abruptly showing or hiding them.

## Named transitions

Livewire assigns the view-transition-name `match-element` to elements with `wire:transition` by default. You can provide a custom name for more advanced effects:

```edge
<div wire:transition="sidebar">...</div>
```

This sets the element's `viewTransitionName` CSS property to `sidebar`, which you can target with CSS for custom animations.

## Customizing animations with CSS

View Transitions are controlled entirely through CSS. You can customize animations by targeting the view-transition pseudo-elements:

```css
::view-transition-old(sidebar) {
  animation: 300ms ease-out both slide-out;
}

::view-transition-new(sidebar) {
  animation: 300ms ease-in both slide-in;
}

@keyframes slide-out {
  to { transform: translateX(-100%); }
}

@keyframes slide-in {
  from { transform: translateX(100%); }
}
```

The View Transitions API provides three pseudo-elements you can style:

- `::view-transition-old(name)` -- The outgoing element's snapshot
- `::view-transition-new(name)` -- The incoming element's snapshot
- `::view-transition-group(name)` -- Container for both snapshots

## Transition types

For more complex scenarios like step wizards needing different animations based on direction, you can use transition types to animate "forward" and "backward" differently.

Use `this.transition()` to set a transition type:

```ts
import { Component } from 'adonisjs-livewire'

export default class Wizard extends Component {
  declare step: number

  mount() {
    this.step = 1
  }

  goToStep(step: number) {
    this.transition(step > this.step ? 'forward' : 'backward')
    this.step = step
  }
}
```

Then target the type in CSS using `:active-view-transition-type()`:

```css
html:active-view-transition-type(forward) {
  &::view-transition-old(content) {
    animation: 300ms ease-out both slide-out-left;
  }
  &::view-transition-new(content) {
    animation: 300ms ease-in both slide-in-right;
  }
}

html:active-view-transition-type(backward) {
  &::view-transition-old(content) {
    animation: 300ms ease-out both slide-out-right;
  }
  &::view-transition-new(content) {
    animation: 300ms ease-in both slide-in-left;
  }
}

@keyframes slide-out-left {
  from { transform: translateX(0); opacity: 1; }
  to { transform: translateX(-100%); opacity: 0; }
}
@keyframes slide-in-right {
  from { transform: translateX(100%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
@keyframes slide-out-right {
  from { transform: translateX(0); opacity: 1; }
  to { transform: translateX(100%); opacity: 0; }
}
@keyframes slide-in-left {
  from { transform: translateX(-100%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
```

For methods that always transition in the same direction, use the `@transition()` decorator instead:

```ts
import { Component } from 'adonisjs-livewire'
import { transition } from 'adonisjs-livewire/decorators'

export default class Wizard extends Component {
  declare step: number

  mount() {
    this.step = 1
  }

  @transition({ type: 'forward' })
  next() {
    this.step++
  }

  @transition({ type: 'backward' })
  previous() {
    this.step--
  }
}
```

### Unnamed transitions during a typed swap

When a typed transition is active, Livewire treats the swap as a single orchestrated unit. Any unnamed `wire:transition` element inside that swap stays unnamed and rides along with its parent's snapshot, rather than becoming an independent group with the browser's default fade.

```edge
<div wire:transition="slide">
  <p>Step content</p>

  {{-- Unnamed: rides along with the parent's "slide" during a typed swap --}}
  <div wire:transition>
    <button>Save</button>
  </div>
</div>
```

If you need an inner element to animate independently during a typed swap, give it an explicit name:

```edge
<div wire:transition="badge">...</div>
```

Outside of a typed transition (a regular morph, like a validation error appearing), unnamed `wire:transition` elements continue to use `match-element` and animate independently as before.

## Skipping transitions

Sometimes you may want to disable transitions for specific actions -- for example, a "reset" button that should instantly jump to the first step without animation.

Use `this.skipTransition()` to disable transitions for the current request:

```ts
reset() {
  this.skipTransition()
  this.step = 1
}
```

Or use the `@transition()` decorator with `skip: true`:

```ts
import { transition } from 'adonisjs-livewire/decorators'

@transition({ skip: true })
reset() {
  this.step = 1
}
```

## Respecting reduced motion

Livewire automatically respects the user's `prefers-reduced-motion` setting. When enabled, transitions are disabled to avoid causing discomfort for users who are sensitive to motion.

## Browser support

View Transitions are supported in Chrome 111+, Edge 111+, and Safari 18+. In unsupported browsers, elements appear and disappear without animation -- functionality still works, just without the visual transition.

> Firefox 144+ supports basic view transitions, but does not support transition types.

See [caniuse.com](https://caniuse.com/view-transitions) for up-to-date browser support details.

## See also

- [wire:show](wire-show) -- Toggle visibility with CSS display
- [loading-states](loading-states) -- Show loading indicators during requests
- [alpine](alpine) -- For more complex animation needs with `x-transition`

## Reference

```edge
wire:transition="name"
```

| Expression | Description |
|---|---|
| (none) | Uses `match-element` as the view-transition-name |
| `"name"` | Uses the provided string as the view-transition-name |

This directive has no modifiers.
