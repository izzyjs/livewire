# Synthesizers

> Make sure you understand [hydration](hydration) first, before attempting to understand synthesizers.

Because Livewire components are dehydrated (serialized) into JSON, then hydrated (deserialized) back into TypeScript component instances between requests, their properties need to be JSON-serializable.

TypeScript's primitive values (strings, numbers, booleans, plain objects, and arrays of those) are natively JSON-serializable, so Livewire can dehydrate and hydrate them without any help. But supporting richer types — `Date` objects, Lucid models, file uploads, form objects, or your own custom classes — as public properties requires a more robust system. Livewire calls this system **synthesizers**.

A synthesizer is a small class that knows how to convert one specific type of value into a JSON-safe tuple (dehydrate), and convert that tuple back into a live instance of the original type (hydrate).

## Understanding synthesizers

Consider a simple component with a plain string property:

```ts
export default class CreatePost extends Component {
  title = ''
}
```

Because `title` is already a JSON-serializable string, Livewire can dehydrate it as-is. If you were to look at the JSON snapshot Livewire generates for this component, you'd see something like the following:

```js
data: { title: '' }
```

Now, suppose instead `title` were a `Date` object:

```ts
export default class CreatePost extends Component {
  publishedAt = new Date()
}
```

`Date` instances can't be serialized to JSON directly (`JSON.stringify(new Date())` produces a plain string with no way to tell it apart from a real string property). To get around this, Livewire represents non-primitive properties as a two-element tuple: the serializable value, followed by a metadata object carrying a synthesizer key (`s`):

```js
data: { publishedAt: ['2024-01-01T00:00:00.000Z', { s: 'date' }] }
```

That `{ s: 'date' }` metadata tells Livewire which synthesizer to use to hydrate the value back into a real `Date` on the next request. This particular behavior is handled internally by `DateSynth`, in `packages/livewire/src/synthesizers/date.ts`:

```ts
import { Synth } from './synth.js'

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

Let's break down each piece of `DateSynth`.

### The `key` static property

```ts
static key = 'date'
```

Every synthesizer must declare a unique static `key`. This is the string stored in the `s` metadata field (`{ s: 'date' }`) so that, on the next request, Livewire knows exactly which synthesizer to hydrate the value with — it doesn't have to guess the type from the JSON value alone. Calling `.getKey()` on a synthesizer that never declared `key` throws `You need to define static $key property on: <ClassName>`.

### The `match()` method

```ts
static match(target: any): boolean {
  return target instanceof Date
}
```

`match()` is a static method that returns `true` if the given value belongs to the type this synthesizer handles. Livewire calls `match()` on every registered synthesizer, in registration order, until one returns `true`, and uses that one to dehydrate the property. If none match, and the value isn't a JSON-primitive, dehydration falls back to logging the error and returning the raw value unchanged (see `SnapshotManager.dehydrate()` in `packages/livewire/src/snapshot_manager.ts`).

### The `dehydrate()` method

```ts
async dehydrate(target: Date, _dehydrateChild: any): Promise<[string, Record<string, any>]> {
  return [target.toISOString(), {}]
}
```

`dehydrate()` receives the live value and must return a `[value, meta]` tuple, where `value` is JSON-serializable and `meta` is a plain object of any extra metadata the synthesizer needs at hydration time. Livewire automatically stamps `meta.s` with the synthesizer's key afterward, so you never set `s` yourself.

### The `hydrate()` method

```ts
async hydrate(value: string, _meta: Record<string, any>, _hydrateChild: any): Promise<Date> {
  return new Date(value)
}
```

`hydrate()` is the mirror image: it receives the serialized `value` and the `meta` object, and must return a live instance of the original type.

Livewire ships several built-in synthesizers, registered automatically by `LivewireProvider`: `ModelSynth` (Lucid models, when Lucid is installed), `FileUploadSynth` (uploaded files), `ArraySynth` (arrays containing non-primitive items), `DateSynth` (`Date` objects), and `FormObjectSynth` ([form objects](forms)). `EntitySynth` handles [`@entity()` properties](properties#records-from-kysely-drizzle-or-any-data-layer) and needs no registration: the property's declaration picks it, since rows from query builders are plain objects. You can find their source under `packages/livewire/src/synthesizers/`.

## Registering a custom synthesizer

Suppose your component has a property that's an instance of a custom class:

```ts
export default class UpdateProperty extends Component {
  address = new Address()
}
```

```ts
// app/dtos/address.ts
export class Address {
  street = ''
  city = ''
  state = ''
  zip = ''
}
```

Because `Address` doesn't match any built-in synthesizer, Livewire will throw `Property type not supported in Livewire for property: [...]` the moment it tries to dehydrate it. To support it, write your own synthesizer by extending `Synth`:

```ts
// app/synths/address_synth.ts
import { Synth } from '@lncitador/adonisjs-livewire'
import { Address } from '../dtos/address.js'

export class AddressSynth extends Synth {
  static key = 'address'

  static match(target: any): boolean {
    return target instanceof Address
  }

  async dehydrate(target: Address, _dehydrateChild: any) {
    return [
      {
        street: target.street,
        city: target.city,
        state: target.state,
        zip: target.zip,
      },
      {},
    ]
  }

  async hydrate(value: any, _meta: any, _hydrateChild: any): Promise<Address> {
    const instance = new Address()

    instance.street = value.street
    instance.city = value.city
    instance.state = value.state
    instance.zip = value.zip

    return instance
  }
}
```

Then register it from a service provider's `boot()` method, using `Livewire.registerPropertySynthesizer()`:

```ts
// providers/app_provider.ts
import type { ApplicationService } from '@adonisjs/core/types'

export default class AppProvider {
  constructor(protected app: ApplicationService) {}

  async boot() {
    const { default: Livewire } = await import('@lncitador/adonisjs-livewire/services/main')
    const { AddressSynth } = await import('../app/synths/address_synth.js')

    Livewire.registerPropertySynthesizer(AddressSynth)
  }
}
```

`registerPropertySynthesizer()` also accepts an array, if you have several synthesizers to register at once:

```ts
Livewire.registerPropertySynthesizer([AddressSynth, SomeOtherSynth])
```

Registered synthesizers are checked in the order they were registered, alongside the built-in ones, so an `Address` property will now dehydrate and hydrate correctly across requests.

## Supporting data binding

If you want Livewire to support `wire:model` binding directly onto nested keys of your custom type (for example `wire:model="address.street"`), your synthesizer also needs to implement `get()` and `set()`:

```ts
export class AddressSynth extends Synth {
  static key = 'address'

  static match(target: any): boolean {
    return target instanceof Address
  }

  async dehydrate(target: Address, _dehydrateChild: any) {
    return [
      {
        street: target.street,
        city: target.city,
        state: target.state,
        zip: target.zip,
      },
      {},
    ]
  }

  async hydrate(value: any, _meta: any, _hydrateChild: any): Promise<Address> {
    const instance = new Address()

    instance.street = value.street
    instance.city = value.city
    instance.state = value.state
    instance.zip = value.zip

    return instance
  }

  get(target: Address, key: string) {
    return target[key]
  }

  set(target: Address, key: string, value: any): void {
    target[key] = value
  }
}
```

`Synth`'s base class already provides a default `get()`/`set()` implementation that reads and writes plain object and array properties directly, so most custom synthesizers can skip overriding them entirely — only override these when your underlying type needs special handling to read or write an individual key (a Map, a class with computed properties, and so on).
