# @json

`@json()` marks a server action as a data endpoint: its return value resolves directly on the client, and the component doesn't re-render — the action exists purely to fetch or compute something JavaScript wants back.

```ts
import { Component, json } from 'adonisjs-livewire'
import Post from '#models/post'

export default class Search extends Component {
  @json()
  async search(query: string) {
    return Post.query().where('title', 'like', `%${query}%`).limit(10)
  }

  async render() {
    return this.view.render('livewire/search')
  }
}
```

```edge
<div x-data="{ query: '', posts: [] }">
  <input
    type="text"
    x-model="query"
    x-on:input.debounce="$wire.search(query).then(data => posts = data)"
  >
  <ul>
    <template x-for="post in posts">
      <li x-text="post.title"></li>
    </template>
  </ul>
</div>
```

`search()` returns posts directly to Alpine, where they're stored in the `posts` array and rendered client-side — no Edge re-render involved.

## How it differs from a normal action

Every action's return value is already available to `await $wire.someAction()` — that's not specific to `@json()`. What `@json()` adds:

- **No re-render.** A normal action re-renders the component after running; a `@json()` action doesn't touch the DOM at all.
- **Runs outside the request queue**, same as [`@async()`](attribute-async) — it doesn't wait behind, or block, other in-flight actions.

## Handling responses

`await $wire.methodName()` resolves with whatever the action returns:

```js
let data = await $wire.search('query')
// data = [ { id: 1, title: '...' }, ...]
```

If the action throws a validation error or fails at the HTTP level, the returned promise rejects:

```js
try {
  let data = await $wire.search('q')
} catch (e) {
  // e.status -> 422 for validation errors, or HTTP status code
  // e.errors -> { query: ['Query must be at least 3 characters'] }
}
```

or with `.catch()`:

```js
$wire.search('q')
  .then((data) => {
    // handle success
  })
  .catch((e) => {
    if (e.status === 422) {
      console.error('Validation failed:', e.errors)
    }
  })
```

## Validation

When a method decorated with `@json()` throws a validation error (e.g. from `this.validate()` or Vine.js), Livewire isolates the error to the promise rejection:

- The returned promise rejects with `e.status === 422` and `e.errors` containing the field error messages.
- The validation errors do **not** touch `$wire.$errors` and are **not** flashed to the session error bag.
- The component does not re-render, leaving the existing DOM untouched.

## Use it for

- **Search-as-you-type / autocomplete**: fetching results for a dropdown or suggestion list.
- **Loading data into a JS library**: populating a chart, map, or other JS-driven widget.
- **One-off calculations**: anything where there's nothing on the page for a re-render to update.

## Learn more

See [Actions](actions) for more on how actions and the request queue work in general, and [`@async()`](attribute-async) for the queue-bypassing behavior `@json()` reuses.
