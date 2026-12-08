# Hydration

Using Livewire feels like connecting a TypeScript class directly to the browser. Calling server methods directly from button clicks reinforces that illusion. But in reality, that's exactly what it is: an illusion.

Behind the scenes, Livewire behaves like a traditional web application. It renders static HTML for the browser, listens for browser events, and then makes AJAX requests to invoke server-side code.

Because every AJAX request Livewire makes to the server is stateless (there is no long-lived process on the backend keeping the component instance alive), Livewire needs to recreate the last known state of a component before applying any updates.

It does this by taking "snapshots" of the TypeScript component after every server-side update, so the component can be recreated (or *resumed*) on the next request.

Throughout this documentation, we refer to the process of taking the snapshot as "dehydration" and the process of recreating a component from a snapshot as "hydration".

## Dehydrating

When Livewire *dehydrates* a server-side component, it does two things:

- Renders the component's template to HTML
- Creates a JSON snapshot of the component

### Rendering HTML

After a component is mounted or an update is made, Livewire calls the component's `render()` method to convert the Edge template into pure HTML.

Consider the following `counter` component:

```ts
import { Component } from 'adonisjs-livewire'

export default class Counter extends Component {
  count = 1

  increment() {
    this.count++
  }

  render() {
    return this.view.render('livewire/counter')
  }
}
```

```edge
<div>
  Count: {{ count }}

  <button wire:click="increment">+</button>
</div>
```

After each mount or update, Livewire renders the `counter` component above to the following HTML:

```html
<div>
  Count: 1

  <button wire:click="increment">+</button>
</div>
```

### The Snapshot

To recreate the `counter` component on the server during the next request, a JSON snapshot is created to capture as much of the component's state as possible:

```js
{
  data: {
    count: 1,
  },

  memo: {
    id: '1526456',
    name: 'counter',
    path: 'counter',
    method: 'GET',
    scripts: [],
    assets: [],
    errors: {},
    locale: 'en',
  },

  checksum: '...',
}
```

Notice three distinct parts of the snapshot: `memo`, `data`, and `checksum`.

The `memo` object holds the metadata needed to identify and recreate the component, the `data` object holds the values of all public component properties, and `checksum` is a hash used to verify that the snapshot was not tampered with between requests (see `packages/livewire/src/checksum.ts`).

> [!INFO]
> The snapshot above is a condensed version of a real snapshot. In real applications, snapshots may contain additional information such as validation errors, associated scripts/assets, and locale. For a detailed breakdown of the structure, see `ComponentSnapshot` and `ComponentMemo` in `packages/livewire/src/types.ts`.

### Embedding the Snapshot in HTML

When a component is rendered for the first time, Livewire stores the snapshot as JSON inside an HTML attribute named `wire:snapshot` (along with `wire:effects`, which carries effects gathered during mounting, such as event dispatches). Livewire's JavaScript core extracts the JSON and parses it back into an object at runtime:

```html
<div wire:id="..." wire:snapshot="{ data: {...}, memo: {...}, checksum: '...' }" wire:effects="{...}">
  Count: 1

  <button wire:click="increment">+</button>
</div>
```

This embedding happens in `packages/livewire/src/request_handler.ts`, where the output of `SnapshotManager.snapshot()` is serialized and injected into the HTML root via `insertAttributesIntoHtmlRoot`.

## Hydrating

When a component update is triggered — for example, clicking the "+" button on the `counter` component — a payload like the following is sent to the server:

```js
{
  calls: [
    { method: 'increment', params: [] },
  ],

  snapshot: {
    data: {
      count: 1,
    },

    memo: {
      id: '1526456',
      name: 'counter',
      path: 'counter',
      method: 'GET',
      scripts: [],
      assets: [],
      errors: {},
      locale: 'en',
    },

    checksum: '...',
  }
}
```

Before calling the `increment` method, Livewire must first create a new `counter` instance and populate it with the state from the snapshot.

This is exactly what `fromSnapshot()` does in `packages/livewire/src/request_handler.ts`:

```ts
async fromSnapshot(ctx: HttpContext, snapshot: ComponentSnapshot) {
  // Verify checksum before trusting any snapshot data
  this.checksum.verify(snapshot)

  const { data, memo } = snapshot
  const { name, id } = memo

  // Recreate an "empty" instance of the component
  const component = await this.new(ctx, name, id)
  const context = new ComponentContext(component)

  // Populate public properties from dehydrated state
  await this.snapshotManager.hydrateProperties(component, data, context)

  return [component, context] as [Component, ComponentContext]
}
```

After creating the `counter` object, its public properties are set based on the state provided by the snapshot.

## Advanced Hydration

The `counter` example above demonstrates the concept of hydration, but only shows how Livewire handles simple scalar values like integers (`1`).

Livewire supports much more sophisticated property types beyond integers — dates, arrays, form objects, and models require additional metadata to be restored correctly.

Consider a `todos` component that stores a list of tasks, where one task is a `Date` instance:

```ts
import { Component } from 'adonisjs-livewire'

export default class Todos extends Component {
  todos: [string, string, Date] = ['first', 'second', new Date('2024-01-01T00:00:00.000Z')]
}
```

Plain JSON cannot represent a `Date` object, so Livewire associates metadata with raw values inside a snapshot using a **synthetic tuple** (a two-element array where the second element contains an `s` key).

The dehydrated state of this `todos` component looks like this:

```js
data: {
  todos: [
    [ 'first', 'second', [ '2024-01-01T00:00:00.000Z', { s: 'date' } ] ],
    {},
  ],
}
```

When Livewire encounters one of these tuples while hydrating a component's state, it uses the key stored in `meta['s']` (the synthesizer key, e.g. `'date'`, `'arr'`, `'model'`) to select the appropriate synthesizer and hydrate the value stored in the first element.

`isSyntheticTuple` in `packages/livewire/src/utils/synthetic.ts` detects this format:

```ts
export function isSyntheticTuple(data: any): boolean {
  return Array.isArray(data) && data.length === 2 && data[1]?.['s'] !== undefined
}
```

And `SnapshotManager` (in `packages/livewire/src/snapshot_manager.ts`) uses that key to locate the right synthesizer:

```ts
async hydrate(data: any, context: ComponentContext, path: string) {
  if (!isSyntheticTuple(data)) {
    return data
  }

  const [value, meta] = data
  const synth = this.propertySynth(meta['s'], context, path)

  return await synth.hydrate(value, meta, async (name: string, child: any) => {
    return await this.hydrate(child, context, `${path}.${name}`)
  })
}
```

Here is how `DateSynth` (in `packages/livewire/src/synthesizers/date.ts`) implements this contract for `Date`:

```ts
export class DateSynth extends Synth {
  static key = 'date'

  static match(target: any): boolean {
    return target instanceof Date
  }

  async dehydrate(target: Date, _dehydrateChild: any): Promise<[string, Record<string, any>]> {
    return [target.toISOString(), {}]
  }

  async hydrate(value: string, _meta: Record<string, any>, _hydrateChild: any): Promise<Date> {
    return new Date(value)
  }
}
```

### Nested Tuples

A major benefit of this approach is the ability to dehydrate and hydrate deeply nested properties. In the `todos` example above, each list item is processed recursively by `ArraySynth` (`packages/livewire/src/synthesizers/array.ts`), which calls `dehydrateChild`/`hydrateChild` for every array index — even when an index contains another synthetic tuple (like the `Date` in the third position). Thus, collections of dates, arrays of arrays, or arbitrary combinations of supported types can be dehydrated and hydrated layer by layer.

### Supporting Custom Property Types

Internally, Livewire includes built-in hydration support for common TypeScript/AdonisJS types: primitives, arrays (`ArraySynth`), dates (`DateSynth`), file uploads (`FileUploadSynth`), form objects (`FormObjectSynth`), and models (`ModelSynth`) — see `packages/livewire/src/synthesizers/`.

To support types not covered by these built-in synthesizers, you can create a custom [Synthesizer](synthesizers) — the internal mechanism for dehydrating and hydrating non-primitive property types.

## See Also

- **[Lifecycle Hooks](lifecycle-hooks)**: use component `hydrate()`/`dehydrate()` hooks
- **[Properties](properties)**: how properties are preserved across requests
- **[Morphing](morphing)**: how Livewire updates the DOM
- **[Synthesizers](synthesizers)**: customize property serialization
