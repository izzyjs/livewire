# UI Components

[Izzy UI](https://ui.izzyjs.com) is a component kit for AdonisJS built to work with adonisjs-livewire. It gives you Edge components (buttons, inputs, dialogs, menus, tabs, toasts, pagination and more) that you copy into your app and own, plus native Web Components for the interactive parts.

Izzy UI is a separate package. adonisjs-livewire works with any markup, and Izzy UI works without Livewire too.

## Install

```bash
npm install @izzyjs/ui
node ace configure @izzyjs/ui --stack=livewire
```

The `livewire` stack tells Izzy UI that Alpine.js comes from adonisjs-livewire, so it does not install or start a second copy. Then add the styles and the client to your entry points:

```css
/* resources/css/app.css */
@import "tailwindcss";
@import "@izzyjs/ui/css";
@source "../views";
```

```js
// resources/js/app.js
import '@izzyjs/ui/client'
```

Copy the components you need. They land in `resources/views/components/ui` and their dependencies come along:

```bash
node ace ui:add button input native-select dialog toaster pagination
```

## Binding to component state

Pass `wire:*` attributes as props. They land on the element that holds the value:

```edge
@!ui.input({ label: 'Name', name: 'name', 'wire:model.live': 'name' })
@!ui.nativeSelect({ label: 'Role', name: 'role', options: roles, 'wire:model': 'role' })
@!ui.textarea({ label: 'Bio', name: 'bio', autosize: true, 'wire:model': 'bio' })

@ui.button({ tone: 'brand', 'wire:click': 'save' })
  Save changes
@end
```

Livewire shares validation errors from `this.validate()` with the template as `errors.default`. Pass the first message to the field's `error` prop:

```edge
@!ui.input({
  label: 'Email',
  name: 'email',
  'wire:model': 'email',
  error: errors.default.email?.[0],
})
```

## Surviving morphs

Livewire updates the page by morphing the DOM. Izzy elements keep their state (open, selected tab, value) in attributes, so a morph keeps it. You do not need `wire:ignore` around them.

## Toasts and dialogs from a component

Place the toaster once in your layout:

```edge
@!ui.toaster()
```

Then dispatch browser events from any component:

```ts
async save() {
  // ...
  this.dispatch('izzy:toast', { message: 'Profile saved', tone: 'success' })
  this.dispatch('izzy:dialog-close', { id: 'edit-profile' })
}
```

Confirm dialogs pass unknown attributes to their confirm button, so the action runs only after the user confirms:

```edge
@!ui.confirmDialog({
  id: 'delete-project',
  title: 'Delete this project?',
  message: 'This cannot be undone.',
  confirmLabel: 'Delete',
  tone: 'danger',
  'wire:click': 'destroy',
})
```

## Pagination

With `wire: true`, pagination renders buttons that call the component instead of links:

```edge
@!ui.pagination({ paginator: posts, wire: true })
```

## Learn more

The full component reference, with live examples, is at [ui.izzyjs.com](https://ui.izzyjs.com).
