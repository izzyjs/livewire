# @transition

`@transition()` configures the [View Transition](wire-transition) that runs for the DOM morph following a specific action — a `type` to hint the animation, or `skip: true` to force an instant update with no animation at all.

## Basic usage

Apply `@transition()` to action methods that should trigger a specific transition animation:

```ts
import { Component, transition } from 'adonisjs-livewire'

export default class Wizard extends Component {
  step = 1

  @transition({ type: 'forward' })
  next() {
    this.step++
  }

  @transition({ type: 'backward' })
  previous() {
    this.step--
  }

  async render() {
    return this.view.render('livewire/wizard')
  }
}
```

```edge
<div>
  <div wire:transition="content">
    Step {{ step }}
  </div>

  <button wire:click="previous">Back</button>
  <button wire:click="next">Next</button>
</div>
```

The decorator alone doesn't animate anything — it only has a visible effect on elements marked with [`wire:transition`](wire-transition). See that page for what `type` is actually matched against and how named transition groups work.

The transition type can be targeted in CSS using the `:active-view-transition-type()` selector, since this is the browser's native View Transitions API rather than a Livewire-specific animation system:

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

## Skipping transitions

Use `skip: true` to disable the transition for a specific action:

```ts
@transition({ skip: true })
jumpToStep(step: number) {
  this.step = step
}
```

This is useful for actions like "reset" or "jump to step" that should update instantly, with no animation.

## Parameters

| Parameter | Type      | Description                                             |
| --------- | --------- | -------------------------------------------------------- |
| `type`    | `string`  | The transition type name (e.g. `'forward'`, `'backward'`) |
| `skip`    | `boolean` | Set to `true` to disable the transition for this action  |

## Alternative approaches

For conditional logic that can't be expressed as a fixed decorator option, call `this.transition()`/`this.skipTransition()` from inside the action instead.

### Using `this.transition()`

For a transition type that depends on runtime logic:

```ts
goToStep(step: number) {
  this.transition(step > this.step ? 'forward' : 'backward')
  this.step = step
}
```

### Using `this.skipTransition()`

You can also skip the transition imperatively:

```ts
reset() {
  this.skipTransition()
  this.step = 1
}
```

Both forms write to the same store key — whichever runs last during the request wins, same as calling either PHP API twice would.

## Learn more

For more information about view transitions, see the [`wire:transition`](wire-transition) documentation.
