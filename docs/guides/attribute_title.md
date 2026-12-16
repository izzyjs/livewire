# @title

The `@title()` decorator sets the page `<title>` for a full-page Livewire component.

## Basic usage

Apply `@title()` above a component class to give it a static title:

```ts
import { Component } from 'adonisjs-livewire'
import { title } from 'adonisjs-livewire/decorators'

@title('Create Post')
export default class CreatePost extends Component {
  formTitle = ''
  content = ''

  async save() {
    // Save post...
  }

  async render() {
    return this.view.render('livewire/create-post')
  }
}
```

The browser tab will display "Create Post" as the page title.

Under the hood, the decorator simply shares a `title` local with the view on render:

```ts
// packages/livewire/src/features/support_page_components/title.ts
async render(view) {
  view.share({
    title: this.title,
  })
}
```

## Layout configuration

For `@title()` to have any effect, your layout file must read a `title` local:

```edge
{{-- resources/views/components/layouts/main.edge --}}
<!DOCTYPE html>
<html>
<head>
  <title>{{ title ?? 'My App' }}</title>
</head>
<body>
  {{{ await $slots.main() }}}
</body>
</html>
```

The `?? 'My App'` provides a fallback title if none was set.

## Dynamic titles

There's no fluent `this.view.title(...)` method in this port. For a title that depends on component properties or state, share it yourself inside `render()`:

```ts
import { Component } from 'adonisjs-livewire'

export default class EditPost extends Component {
  post!: { id: number; title: string }

  async mount({ id }: { id: string }) {
    this.post = await Post.findOrFail(id)
  }

  async render() {
    this.view.share({ title: `Edit: ${this.post.title}` })
    return this.view.render('livewire/edit-post')
  }
}
```

The title will dynamically include the post's title.

## Combining with @layout

You can use `@title()` and `@layout()` together:

```ts
import { Component } from 'adonisjs-livewire'
import { layout, title } from 'adonisjs-livewire/decorators'

@layout('components/layouts/admin')
@title('Create Post')
export default class CreatePost extends Component {
  // ...
}
```

This component renders inside the admin layout with "Create Post" as the title.

## When to use

Use `@title()` when:

- Building full-page components
- You want a clean, declarative title
- The title is static or rarely changes
- You're following SEO best practices

Share `title` manually in `render()` when:

- The title depends on component properties
- You need to compute the title dynamically
- The title changes based on component state

## Example: CRUD pages

Here's a complete example showing titles across CRUD operations:

```ts
// livewire/posts/index.ts
import { Component } from 'adonisjs-livewire'
import { title } from 'adonisjs-livewire/decorators'

@title('All Posts')
export default class PostsIndex extends Component {
  async render() {
    return this.view.render('livewire/posts/index')
  }
}
```

```ts
// livewire/posts/create.ts
import { Component } from 'adonisjs-livewire'
import { title } from 'adonisjs-livewire/decorators'

@title('Create Post')
export default class PostsCreate extends Component {
  async render() {
    return this.view.render('livewire/posts/create')
  }
}
```

```ts
// livewire/posts/edit.ts
import { Component } from 'adonisjs-livewire'

export default class PostsEdit extends Component {
  post!: { id: number; title: string }

  async mount({ id }: { id: string }) {
    this.post = await Post.findOrFail(id)
  }

  async render() {
    this.view.share({ title: `Edit: ${this.post.title}` })
    return this.view.render('livewire/posts/edit')
  }
}
```

```ts
// livewire/posts/show.ts
import { Component } from 'adonisjs-livewire'

export default class PostsShow extends Component {
  post!: { id: number; title: string }

  async mount({ id }: { id: string }) {
    this.post = await Post.findOrFail(id)
  }

  async render() {
    this.view.share({ title: this.post.title })
    return this.view.render('livewire/posts/show')
  }
}
```

Each page has a contextually appropriate title that improves user experience and SEO.

## SEO considerations

Good page titles are crucial for SEO:

- **Be descriptive** - "Edit Post: Getting Started with AdonisJS" is better than "Edit"
- **Keep it concise** - aim for 50-60 characters to avoid truncation in search results
- **Include keywords** - help search engines understand your page content
- **Be unique** - each page should have a distinct title

> **Full-page components only.** `@title()` only has an effect on full-page components mounted through `router.livewire()`. Regular components rendered inside other views don't set the browser title — they inherit the parent page's title.

## Learn more

For more information about full-page components, layouts, and routing, see [Pages](pages#layouts).

## Reference

```ts
@title(content: string)
```

| Parameter | Type     | Default    | Description                                    |
| --------- | -------- | ---------- | ----------------------------------------------- |
| `content` | `string` | _required_ | The text to display in the browser's title bar |

See also: [@layout](attribute-layout).
