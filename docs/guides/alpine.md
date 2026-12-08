# Alpine

[AlpineJS](https://alpinejs.dev) is a lightweight JavaScript library that makes it easy to add client-side interactivity to your web pages. Alpine was built by [Caleb Porzio](https://twitter.com/calebporzio) (the creator of Livewire) to complement Livewire, and **adonisjs-livewire** ships with Alpine out of the box — there is no need to install it into your project separately.

If you want to learn more about Alpine outside the context of Livewire, check out the [official Alpine documentation](https://alpinejs.dev/start-here).

## Script Setup

To include Livewire and Alpine.js in your application, place `@livewireScripts()` in your layout template before the closing `</body>` tag:

```edge
{{-- resources/views/components/layouts/app.edge --}}
<!DOCTYPE html>
<html>
<head>
  @livewireStyles()
</head>
<body>
  {{{ $slots.main() }}}

  @livewireScripts()
</body>
</html>
```

`@livewireScripts()` loads the vendored bundle containing both Livewire and Alpine.js and initializes Alpine automatically once the DOM is ready. You never need to add a separate `<script src="alpinejs">` tag — doing so would register Alpine twice.

## A Basic Alpine Component

Here's a simple "counter" component built with Alpine alone, with no Livewire involved:

```html
<div x-data="{ count: 0 }">
    <h2 x-text="count"></h2>
    <button x-on:click="count++">+</button>
</div>
```

As you can see, Alpine allows you to declare a chunk of state (`x-data`) and bind it to your HTML in various ways (`x-text`, `x-on:click`, ...).

## Using Alpine Inside a Livewire Component

Because Alpine is initialized automatically inside every Livewire component, you can freely mix the two. **adonisjs-livewire** keeps Alpine's state alive across Livewire re-renders as long as the surrounding element survives the [morph](morphing).

```edge
<div>
  <h1>{{ post.title }}</h1>

  <div x-data="{ expanded: false }">
    <button type="button" x-on:click="expanded = ! expanded">
      <span x-show="! expanded">Show post content...</span>
      <span x-show="expanded">Hide post content...</span>
    </button>

    <div x-show="expanded">
      {{ post.content }}
    </div>
  </div>
</div>
```

The example above uses Alpine to toggle the visibility of the post content on the client, without ever hitting the server.

## Controlling Livewire From Alpine Using `$wire`

`$wire` is a magic object available inside every Alpine component nested in a Livewire component. Think of it as a gateway from JavaScript into the server-side component instance.

### Accessing Livewire Properties

You can read a Livewire property directly from Alpine using `$wire.propertyName`:

```edge
<form wire:submit="save">
  <!-- ... -->

  <input wire:model="content" type="text">

  <small>
    Character count: <span x-text="$wire.content.length"></span>
  </small>

  <button type="submit">Save</button>
</form>
```

Because `$wire.content` is reactive, `x-text` will re-evaluate and update the character count on every keystroke — all client-side.

### Mutating Livewire Properties

You can also assign directly to a property on `$wire` to update the component's state:

```edge
<form wire:submit="save">
  <input wire:model="title" type="text">

  <button type="button" x-on:click="$wire.title = ''">Clear</button>

  <!-- ... -->

  <button type="submit">Save</button>
</form>
```

When the "Clear" button is pressed:

1. `$wire.title` is set to an empty string.
2. Because `title` is bound with `wire:model`, the bound `<input>` is updated to reflect the new, empty value.
3. A network request is triggered in the background to sync the change with the server-side component.

### Calling Livewire Actions

You can call any public method on the component (an [action](actions)) directly from Alpine:

```edge
<form wire:submit="save">
  <input wire:model="title" type="text" x-on:blur="$wire.save()">

  <!-- ... -->

  <button type="submit">Save</button>
</form>
```

> In the example above, `wire:model.live.blur` on the input would typically be a more idiomatic way to achieve the same result — but this shows that any action can be triggered from an arbitrary Alpine expression.

Method calls on `$wire` return a Promise that resolves with the value returned by the server-side method:

```edge
<button x-on:click="const result = await $wire.save(); alert(result)">
  Save Item
</button>
```

#### Passing Parameters

Just like `wire:click`, you can pass parameters to an action called from `$wire`:

```ts
// app/livewire/manage_posts.ts
async deletePost(postId: number) {
  const post = await Post.findOrFail(postId)

  // Authorize the user can delete this post...

  await post.delete()
}
```

```edge
<button type="button" x-on:click="$wire.deletePost(1)">
```

Or dynamically, inside a loop:

```edge
@each(post in posts)
  <button type="button" wire:key="{{ post.id }}" x-on:click="$wire.deletePost({{ post.id }})">
    Delete "{{ post.title }}"
  </button>
@end
```

This template would render something like the following for each post:

```html
<button type="button" x-on:click="$wire.deletePost(1)">Delete "Post One"</button>
<button type="button" x-on:click="$wire.deletePost(2)">Delete "Post Two"</button>
<button type="button" x-on:click="$wire.deletePost(3)">Delete "Post Three"</button>
```

### Refreshing a Component

You can trigger a network round-trip that simply re-renders the component (without calling any action) using `$refresh`:

```edge
<button type="button" x-on:click="$wire.$refresh()">
```

## Listening for Livewire Events in Alpine

You can listen for [events](events) dispatched from the server using `$wire.on()`:

```edge
<div x-data x-init="$wire.on('user-created', (user) => console.log('User created:', user))">
  User Manager
</div>
```

Or, since Livewire events are also dispatched as real browser `CustomEvent`s, using standard Alpine event directives:

```edge
<div x-data @user-created.window="console.log('User created:', $event.detail)">
  User Manager
</div>
```

## Sharing State Using `$wire.entangle`

> ⚠️ You probably don't need this. In almost all cases, you should use `$wire` directly to access Livewire properties from Alpine, as shown above. `$wire.entangle()` is intended for advanced cases where you need a fully independent, two-way-bound copy of a Livewire property inside Alpine's own `x-data` scope.

```edge
<div x-data="{ open: $wire.entangle('showDropdown') }">
  <button x-on:click="open = true">Show More...</button>

  <ul x-show="open">
    <li><button wire:click="archive">Archive</button></li>
  </ul>
</div>
```

Because `open` is entangled with the `showDropdown` server-side property, setting either one updates the other. By default, entangled updates are batched with the rest of Alpine's reactivity and only sent to the server on the next Livewire request. Pass `true` as the second argument to sync the change immediately:

```edge
<div x-data="{ open: $wire.entangle('showDropdown', true) }">
```

## Passing Server Data to Alpine

There's no dedicated `@js`-style directive in this port — instead, embed server data as raw JSON using Edge's unescaped output syntax (`{{{ }}}`):

```edge
<div x-data="{ posts: {{{ JSON.stringify(posts) }}} }">
  <!-- ... -->
</div>
```

Since `{{{ }}}` skips HTML-escaping, the resulting JSON is written into the `x-data` attribute verbatim and parsed by Alpine as a JavaScript object literal.

## Bundled Alpine Plugins

The vendored Livewire bundle includes the following official Alpine.js plugins, pre-registered — you never need to install or register them yourself:

| Plugin | Usage |
|---|---|
| `collapse` | Smooth collapse/expand animations using `x-collapse`. |
| `focus` | Focus trapping utilities using `x-trap`. |
| `persist` | State persistence across page reloads using `$persist`. |
| `intersect` | Element visibility detection using `x-intersect`. |
| `sort` | Drag-and-drop list sorting using `x-sort`. |
| `resize` | Element resize monitoring using `x-resize`. |
| `anchor` | Element positioning using `x-anchor`. |
| `morph` | The DOM-morphing engine [Livewire uses internally](morphing) to apply re-renders. |
| `mask` | Form input masking using `x-mask`. |

```html
{{-- x-collapse --}}
<div x-data="{ open: false }">
  <button @click="open = !open">Toggle Details</button>
  <div x-show="open" x-collapse>
    Collapsible content area...
  </div>
</div>

{{-- x-intersect --}}
<div x-data x-intersect="$wire.loadMore()">
  Loading indicator...
</div>

{{-- x-mask --}}
<input type="text" x-mask="99/99/9999" placeholder="MM/DD/YYYY" />
```

## Custom Alpine Directives and Components

Because Alpine is initialized automatically by the Livewire bundle, register your own directives, components, or plugins by listening for the `alpine:init` window event before Alpine boots:

```html
<script>
  document.addEventListener('alpine:init', () => {
    Alpine.directive('tooltip', (el, { expression }, { evaluateLater, effect }) => {
      // Custom directive implementation
    })
  })
</script>
```

> ⚠️ Not yet implemented: Laravel Livewire lets you opt out of the auto-injected bundle and manually import `Livewire`/`Alpine` from the package into your own Vite build (via `@livewireScriptConfig` and a bare `Livewire.start()` call). This port always serves its single vendored `assets/livewire.js` bundle through `@livewireScripts()` — there is currently no supported way to hand-roll your own bundle or tree-shake unused Alpine plugins out of it.

## See Also

- [Properties](properties): access Livewire properties from Alpine using `$wire`
- [Actions](actions): call Livewire actions from Alpine
- [JavaScript](javascript): execute custom JavaScript in components
- [Events](events): dispatch and listen for events with Alpine
