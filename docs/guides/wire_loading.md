# wire:loading

Loading indicators play a key role in good UI design by providing visual feedback during server requests so users know a process is underway.

:::tip
**Consider using `data-loading` selectors instead** — Livewire automatically adds a `data-loading` attribute to elements that trigger network requests. You can style loading states directly with Tailwind or CSS without `wire:target` directives, and it works even when dispatching events to other components. [Learn more about `data-loading` →](loading-states)
:::

## Basic Usage

When `wire:loading` is added to any element, Livewire hides it by default (`display: none`) and shows it whenever a server request is in flight.

```edge
<form wire:submit="save">
  {{-- ... --}}

  <button type="submit">Save</button>

  <div wire:loading>
    Saving post...
  </div>
</form>
```

When the user presses "Save", the "Saving post..." text appears while the action executes. It disappears once the response is received and processed.

### Removing Elements

Appending `.remove` produces the inverse effect — the element shows by default and hides during requests:

```edge
<div wire:loading.remove>...</div>
```

## Toggling Classes

Beyond toggling visibility, you can change an element's styling by adding or removing CSS classes during server requests. This enables things like background color changes, opacity adjustments, and spinning animations.

This example uses Tailwind's `opacity-50` to make the "Save" button fainter during submission:

```edge
<button wire:loading.class="opacity-50">Save</button>
```

The inverse operation uses `.remove`. Here, `bg-blue-500` is removed while the request is active:

```edge
<button class="bg-blue-500" wire:loading.class.remove="bg-blue-500">
  Save
</button>
```

## Toggling Attributes

Livewire automatically disables submit buttons and adds `readonly` to inputs during form processing. For other cases, the `.attr` modifier lets you toggle attributes on elements outside forms or on non-submit buttons:

```edge
<button
  type="button"
  wire:click="remove"
  wire:loading.attr="disabled">
  Remove
</button>
```

Since this isn't a submit button, Livewire won't auto-disable it — `wire:loading.attr="disabled"` handles it manually.

## Targeting Specific Actions

By default, `wire:loading` triggers on any component request. When multiple elements can trigger requests, scope your indicators with `wire:target`:

```edge
<form wire:submit="save">
  {{-- ... --}}

  <button type="submit">Save</button>
  <button type="button" wire:click="remove">Remove</button>

  <div wire:loading wire:target="remove">
    Removing post...
  </div>
</form>
```

This shows "Removing post..." only when "Remove" is clicked, not when "Save" is pressed.

### Targeting Multiple Actions

Pass comma-separated actions to `wire:target` to react to several, but not all, actions:

```edge
<form wire:submit="save">
  <input type="text" wire:model.live.blur="title">

  {{-- ... --}}
  <button type="submit">Save</button>
  <button type="button" wire:click="remove">Remove</button>

  <div wire:loading wire:target="save, remove">
    Updating post...
  </div>
</form>
```

The indicator now shows only for "Remove" or "Save", not for `$title` property updates.

### Targeting Action Parameters

When the same action is called with different parameters, you can scope `wire:target` with those parameters:

```edge
<div>
  @each(post in posts)
    <div wire:key="{{ post.id }}">
      <h2>{{ post.title }}</h2>

      <button wire:click="remove({{ post.id }})">Remove</button>

      <div wire:loading wire:target="remove({{ post.id }})">
        Removing post...
      </div>
    </div>
  @end
</div>
```

Without the `{{ post.id }}` parameter, the message would appear when any "Remove" button is clicked. With unique parameters, only the matching button triggers its indicator.

### Targeting Property Updates

You can target specific property updates by passing the property name to `wire:target`:

```edge
<form wire:submit="save">
  <input type="text" wire:model.live="username">
  @if($error('username'))
    <span>{{ $error('username') }}</span>
  @endIf

  <div wire:loading wire:target="username">
    Checking availability of username...
  </div>

  {{-- ... --}}
</form>
```

The availability check message appears as the user types into the real-time validated input.

### Excluding Specific Loading Targets

To show an indicator for every request *except* a particular action, use `wire:target.except`:

```edge
<div wire:loading wire:target.except="download">...</div>
```

This shows for all update requests except the "download" action.

### Auto-Scoping Without `wire:target`

If a `wire:loading` element has no `wire:target`, Livewire automatically scopes it to any other `wire:` action directive on the **same element**. For example, `wire:loading wire:click="save"` only shows its loading state when that specific button triggers a request — no explicit `wire:target` needed.

## Customizing CSS Display Property

Livewire uses `none` to hide and `inline-block` to show by default. Append a display modifier for elements using different display values:

```edge
<div class="flex" wire:loading.flex>...</div>
```

Available display values:

```edge
<div wire:loading.inline-flex>...</div>
<div wire:loading.inline>...</div>
<div wire:loading.block>...</div>
<div wire:loading.table>...</div>
<div wire:loading.flex>...</div>
<div wire:loading.grid>...</div>
```

## Delaying a Loading Indicator

On fast connections, indicators may flash briefly and become distracting. The `.delay` modifier delays showing the indicator:

```edge
<div wire:loading.delay>...</div>
```

This element only appears if the request exceeds 200 milliseconds. Custom delay intervals are available:

```edge
<div wire:loading.delay.shortest>...</div> {{-- 50ms --}}
<div wire:loading.delay.shorter>...</div>  {{-- 100ms --}}
<div wire:loading.delay.short>...</div>    {{-- 150ms --}}
<div wire:loading.delay>...</div>          {{-- 200ms --}}
<div wire:loading.delay.long>...</div>     {{-- 300ms --}}
<div wire:loading.delay.longer>...</div>   {{-- 500ms --}}
<div wire:loading.delay.longest>...</div>  {{-- 1000ms --}}
```

## Styling with `data-loading`

Livewire automatically adds a `data-loading` attribute to elements that trigger network requests, enabling direct CSS or Tailwind styling.

### Using Tailwind's Data Attribute Variant

Apply styles using Tailwind's `data-loading` variant:

```edge
<button
  wire:click="save"
  class="data-loading:opacity-50 data-loading:pointer-events-none">
  Save Changes
</button>
```

When the request is in-flight, the button becomes semi-transparent and unclickable.

### Using CSS

Standard CSS can target the attribute:

```css
[data-loading] {
  opacity: 0.5;
  pointer-events: none;
}

button[data-loading] {
  background-color: #ccc;
  cursor: wait;
}
```

### Styling Parent and Child Elements

Use `has-data-loading:` to style a parent when a child is loading:

```edge
<div class="has-data-loading:opacity-50">
  <button wire:click="save">Save</button>
</div>
```

Use `in-data-loading:` to style children when a parent is loading:

```edge
<button wire:click="save">
  <span class="in-data-loading:hidden">Save</span>
  <span class="hidden in-data-loading:block">Saving...</span>
</button>
```

## See Also

- [Loading States](loading-states): Modern approach with `data-loading` attributes
- [Actions](actions): Show feedback during action processing
- [Forms](forms): Display form submission progress

## Reference

```
wire:loading
wire:target="action"
wire:target="property"
wire:target.except="action"
```

### Modifiers

| Modifier | Description |
|---|---|
| `.remove` | Show element by default, hide during loading |
| `.class="class-name"` | Add a CSS class during loading |
| `.class.remove="class-name"` | Remove a CSS class during loading |
| `.attr="attribute"` | Add an HTML attribute during loading |
| `.delay` | Delay showing indicator by 200ms |
| `.delay.shortest` | Delay by 50ms |
| `.delay.shorter` | Delay by 100ms |
| `.delay.short` | Delay by 150ms |
| `.delay.long` | Delay by 300ms |
| `.delay.longer` | Delay by 500ms |
| `.delay.longest` | Delay by 1000ms |
| `.inline-flex` | Use `inline-flex` display value |
| `.inline` | Use `inline` display value |
| `.block` | Use `block` display value |
| `.table` | Use `table` display value |
| `.flex` | Use `flex` display value |
| `.grid` | Use `grid` display value |
