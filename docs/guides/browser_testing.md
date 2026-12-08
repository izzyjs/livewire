# Browser Testing

The browser plugin connects Japa's Playwright pages to mounted Livewire components. It is useful when a test needs the real browser runtime, DOM morphing, or the browser event boundary in addition to component-level tests.

## Install and configure

Install the peer dependencies in the application that runs the browser suite:

```sh
pnpm add -D @japa/browser-client playwright
```

Register the Livewire plugin immediately after Japa's browser client. The browser client creates the Playwright page decorators collection that `livewireBrowser()` extends.

```ts
// tests/bootstrap.ts
import { browserClient } from '@japa/browser-client'
import { livewireBrowser } from 'adonisjs-livewire/plugins/japa/browser'

export const plugins = [browserClient({ runInSuites: ['browser'] }), livewireBrowser()]
```

Keep browser specs in a browser suite and start the application HTTP server in that suite's lifecycle hook. In a standard AdonisJS test bootstrap, `testUtils.httpServer().start()` in `configureSuite` gives `visit()` a running application for every browser test.

```ts
test.group('Counter', () => {
  test('updates through the browser', async ({ visit, route }) => {
    const page = await visit(route('browser-e2e-counter'))
    const counter = await page.livewire()

    await counter.call('increment')
    await counter.assertSet('count', 1)
  })
})
```

`page.livewire()` resolves the first mounted Livewire root on the page and intentionally has the broad runtime component contract. Visiting a typed route does not narrow that call: routes and `visit()` remain the normal AdonisJS APIs.

For a nested component, pass its generated component name. This is the typed selection API. If a name appears more than once, select one instance by its Livewire id.

```ts
const child = await page.livewire('css-scope-test.counter', { id: 'child-wire-id' })
await child.call('increment')
```

## Component helpers

Each resolved component provides these browser helpers:

- Actions: `call`, `set`, `dispatch`, and `refresh`.
- State and DOM: `get`, `assertSet`, `assertNotSet`, `assertSee`, and `assertDontSee`.
- Browser effects: `assertDispatched`, `assertHasError`, `assertNoErrors`, `assertLoading`, and `assertNotLoading`.

Start `assertDispatched()` before the action that emits the event so it can subscribe before the browser handles the response:

```ts
const saved = counter.assertDispatched('saved', { name: 'Ada' })
await counter.call('save')
await saved
```

## Generated contracts and tooling

The application assembler generates `.adonisjs/livewire/components.json` and `.adonisjs/livewire/components.d.ts`. `components.json` is a versioned, generated interchange file owned by `adonisjs-livewire`; do not hand-edit it or make an editor extension depend on undocumented fields. The declaration file augments the public browser plugin with component names, props, methods, and events.

Only discoverable Livewire component classes have rich contracts. A pure Edge template without a matching component class is intentionally `unknown`; test its HTML with ordinary Playwright locators rather than inventing a Livewire contract for it.

Editor extensions may consume the generated schema and declarations for navigation and completion, but remain separate consumers. They must not change application runtime behavior, redefine the schema, or treat ordinary Edge templates as Livewire components.
