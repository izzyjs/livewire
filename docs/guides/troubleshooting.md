# Troubleshooting

Here at adonisjs-livewire, we try to remove problems from your pathway before you hit them. However, sometimes there are problems we can't solve without introducing new ones, and other times there are problems we can't anticipate.

Here are some common errors and scenarios you may encounter in your adonisjs-livewire apps.

Many of them are caught for you: the dev server prints them in the terminal as they happen, and `node ace livewire:doctor` checks the whole app. See [Devtools](devtools).

## Component mismatches

When interacting with Livewire components on your page, you may encounter odd behavior or error messages like the following:

```
Error: Component already initialized
```

```
Error: Snapshot missing on Livewire component with id: ...
```

There are lots of reasons why you may encounter these messages, but the most common one is forgetting to add `wire:key` to elements and components inside a loop.

### Adding `wire:key`

Any time you have a loop or conditional in your Edge templates using something like `@each`, `@for`, or `@if`/`@elseif`, you need to add `wire:key` to the opening tag of the first element:

```edge
@each(post in posts)
  <div wire:key="{{ post.id }}">
    ...
  </div>
@end
```

This ensures adonisjs-livewire can keep track of different elements in the loop or conditional when it changes.

The same applies to Livewire components within a loop, using the `:key` prop on the `<livewire:x>` tag:

```edge
@each(post in posts)
  <livewire:show-post :key="post.id" :post="post" />
@end
```

However, here's a tricky scenario you might not have assumed:

When you have a Livewire component deeply nested inside an `@each` loop, you STILL need to add a key to it. For example:

```edge
@each(post in posts)
  <div wire:key="{{ post.id }}">
    ...
    <livewire:show-post :key="post.id" :post="post" />
    ...
  </div>
@end
```

Without the key on the nested Livewire component, adonisjs-livewire will be unable to match the looped components up between network requests. See [Nesting](understanding-nesting) for more on how child components are matched up across requests.

#### Prefixing keys

Another tricky scenario you may run into is having duplicate keys within the same component. This often results from using model IDs as keys, which can sometimes collide.

Here's an example where we need to add a `post-` and an `author-` prefix to designate each set of keys as unique. Otherwise, if you have a `post` and `author` model with the same ID, you would have an ID collision:

```edge
<div>
  @each(post in posts)
    <div wire:key="post-{{ post.id }}">...</div>
  @end
  @each(author in authors)
    <div wire:key="author-{{ author.id }}">...</div>
  @end
</div>
```

## Multiple instances of Alpine

When installing Alpine.js alongside adonisjs-livewire, you may run into error messages like the following:

```
Error: Detected multiple instances of Alpine running
```

```
Alpine Expression Error: $wire is not defined
```

If this is the case, you likely have two versions of Alpine running on the same page. adonisjs-livewire's bundled `livewire.js` already includes its own copy of Alpine under the hood, so you must remove any other version of Alpine from Livewire pages in your application.

One common scenario in which this happens is adding Alpine.js to a layout that already loads `@livewireScripts()` — for example, installing an Alpine starter kit or a CDN `<script>` tag before adding adonisjs-livewire, or after it.

The fix is simple: remove the extra Alpine instance.

### Removing a manually installed Alpine package

If you added `alpinejs` as a dependency and are bootstrapping it yourself (e.g. `import Alpine from 'alpinejs'` in your own frontend entrypoint), remove that bootstrapping code once `@livewireScripts()` is on the page — adonisjs-livewire's bundle already calls `Alpine.start()` for you:

```js
 import './bootstrap'
-import Alpine from 'alpinejs'
-
-window.Alpine = Alpine
-
-Alpine.start()
```

### Removing a CDN version of Alpine

Because the bundled `livewire.js` already ships Alpine, you don't need (and shouldn't keep) an Alpine CDN `<script>` tag in the head of your layout:

```edge
     ...
-    <script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.x.x/dist/cdn.min.js"></script>
    @livewireStyles()
  </head>
```

> **Note**
>
> You can also remove any additional Alpine plugin `<script>` tags. adonisjs-livewire's bundled Alpine includes the `collapse`, `focus`, `persist`, `intersect`, `sort`, `resize`, `anchor`, `morph`, and `mask` plugins — see [Alpine](alpine) for the full list — except `@alpinejs/ui`.

## Missing `@alpinejs/ui`

adonisjs-livewire's bundled version of Alpine includes all the plugins listed above EXCEPT `@alpinejs/ui`. If you are using headless components from Alpine Components, which relies on this plugin, you may encounter errors like the following:

```
Uncaught Alpine: no element provided to x-anchor
```

To fix this, include the `@alpinejs/ui` plugin as a CDN script in your layout file, after `@livewireScripts()` so Alpine is already initialized:

```edge
    @livewireScripts()
+   <script defer src="https://unpkg.com/@alpinejs/ui@3.13.7-beta.0/dist/cdn.min.js"></script>
  </body>
```

> **Note**
>
> Be sure to include the latest version of this plugin, which you can find on any component's documentation page at [Alpine Components](https://alpinejs.dev/components).

## `/livewire.js` or `/livewire.css` return a 404

This is covered in more depth in [Installation](installation#troubleshooting), but in short: `LivewireProvider` registers the `/livewire.js` and `/livewire.css` routes itself when your app boots. If you get a 404, confirm `adonisjs-livewire/livewire_provider` is present in the `providers` array of `adonisrc.ts` and hasn't been removed by hand after a merge or rebase.
