# Testing Components

**adonisjs-livewire** includes a fluent testing API integrated with Japa to test component mounts, property updates, action calls, event emissions, redirects, validation, downloads, and rendered template output.

There are two ways to test a component:

- **In-process testing** with `Livewire.test(ComponentClass)` — instantiates the component directly, in memory, without going through an HTTP request. This is fast and is the recommended way to test component behavior.
- **HTTP-level testing** with the `@japa/api-client` plugin — sends a real request to your `/livewire/update` endpoint and inspects the raw response. Use this when you need to assert on the actual wire response, middleware, or full request lifecycle.

## Basic Test Setup

To test a component, import `Livewire` from `adonisjs-livewire/services/main` (or use the `{ livewire }` Japa test context helper) and invoke `Livewire.test(ComponentClass)`:

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'
import Counter from '#app/livewire/counter'

test.group('Counter Component', () => {
  test('can increment count on action call', async () => {
    await Livewire.test(Counter, { initialCount: 5 })
      .call('increment')
      .assertSet('count', 6)
      .assertSee('Count: 6')
  })
})
```

### Using the Japa Test Context Helper

Register the `livewireTesting` plugin in `tests/bootstrap.ts` to expose a `livewire` helper on the test context, similar to `context.livewire.test()`:

```ts
// tests/bootstrap.ts
import { livewireTesting } from 'adonisjs-livewire/plugins/japa/testing'
import app from '@adonisjs/core/services/app'

export const plugins: Config['plugins'] = [livewireTesting(app)]
```

```ts
test('can increment count using Japa context', async ({ livewire }) => {
  await livewire
    .test(Counter)
    .call('increment')
    .assertSet('count', 1)
})
```

## Request Setup Methods

Chain setup methods **before** `.test()` to configure request context (cookies, headers, query parameters, or authentication):

| Method | Description |
|---|---|
| `.withQueryParams({ page: 2 })` | Configures HTTP query parameters for the request context. |
| `.withCookie('theme', 'dark')` | Sets a single raw request cookie. |
| `.withCookies({ session: '123' })` | Sets multiple request cookies. |
| `.withHeaders({ 'Accept-Language': 'en-US' })` | Sets HTTP request headers. |
| `.withoutLazyLoading()` | Disables lazy loading behavior during tests. |
| `.actingAs(user, guard?)` | Authenticates a user instance for the test request. |

### Authenticated Request Example

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'
import User from '#models/user'
import ProfilePage from '#app/livewire/profile_page'

test.group('Profile Page Component', () => {
  test('displays logged in user details', async () => {
    const user = await User.firstOrFail()

    await Livewire
      .actingAs(user)
      .withQueryParams({ tab: 'settings' })
      .test(ProfilePage)
      .assertSee(user.username)
  })
})
```

### Reading a Cookie During Mount

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'
import ThemeSwitcher from '#app/livewire/theme_switcher'

test('loads theme from cookie', async () => {
  await Livewire.withCookie('theme', 'dark')
    .test(ThemeSwitcher)
    .assertSet('theme', 'dark')
})
```

## Component Interaction Methods

After initializing `.test(ComponentClass)`, execute actions or mutate properties using chainable interaction methods:

| Method | Description |
|---|---|
| `.set('prop', value)` | Sets a component property value (supports dot notation, e.g. `'form.name'`). |
| `.call('method', ...args)` | Invokes a public action method with arguments. |
| `.toggle('prop')` | Toggles a boolean property between `true` and `false`. |
| `.refresh()` | Re-renders the component. |
| `.dispatch('event', ...params)` | Dispatches a browser event to the component, as if `wire:listen` or a global listener fired it. |
| `.get('prop')` | Returns the current value of a component property. |
| `.html()` | Returns the rendered HTML string of the component. |
| `.instance()` | Returns the raw component class instance. |

### Testing Event Listeners

```ts
import { test } from '@japa/runner'
import Livewire from 'adonisjs-livewire/services/main'
import PostCountBadge from '#app/livewire/post_count_badge'

test('updates the badge count when notified externally', async () => {
  await Livewire.test(PostCountBadge)
    .assertSee('0')
    .dispatch('post-created')
    .assertSee('1')
})
```

## Assertion Reference

### General & Render Assertions

```ts
await Livewire.test(Counter)
  .assertSee('Count: 0')                 // Asserts text exists in rendered HTML
  .assertDontSee('Count: 99')            // Asserts text is absent
  .assertSeeHtml('<h1>Count: 0</h1>')    // Asserts exact HTML string exists
  .assertDontSeeHtml('<h2>Count</h2>')   // Asserts exact HTML string is absent
  .assertSeeInOrder(['First', 'Second']) // Asserts text appears in exact order
  .assertSet('count', 0)                 // Asserts property equals value
  .assertNotSet('count', 10)             // Asserts property does not equal value
  .assertCount('todos', 3)               // Asserts array property length
```

### Event Assertions

```ts
await Livewire.test(CreateUser)
  .call('save')
  .assertDispatched('user-created')                      // Asserts event was dispatched
  .assertNotDispatched('user-deleted')                   // Asserts event was not dispatched
  .assertDispatchedTo('user-dashboard', 'refresh-list')  // Asserts event targeted specific component
```

`assertDispatched` also accepts an object of expected parameters, or a callback for custom matching:

```ts
await Livewire.test(PostShow)
  .call('delete', 3)
  .assertDispatched('notify', { message: 'Post deleted' })
  .assertDispatched('notify', (name, params) => params.message === 'Post deleted')
```

### Validation Assertions

```ts
await Livewire.test(ContactForm)
  .set('form.email', 'invalid-email')
  .call('submit')
  .assertHasErrors('form.email') // Asserts validation errors exist on field
  .assertHasNoErrors(['form.name']) // Asserts no errors exist on specified fields
```

`assertHasErrors` and `assertHasNoErrors` also accept an object mapping fields to specific failed rules:

```ts
await Livewire.test(ContactForm)
  .set('form.email', 'ab')
  .call('submit')
  .assertHasErrors({ 'form.email': ['required', 'email'] })
```

### Redirect Assertions

```ts
await Livewire.test(LoginForm)
  .call('login')
  .assertRedirect('/dashboard')            // Asserts redirect to URL
  .assertRedirectContains('/dash')         // Asserts redirect URL contains substring
  .assertRedirectToRoute('dashboard.index') // Asserts redirect to named route
  .assertNoRedirect()                      // Asserts no redirect occurred
```

### JavaScript Evaluation Assertions

```ts
await Livewire.test(MyComponent)
  .call('triggerJs')
  .assertJs('console.log("hello")') // Asserts JS payload was evaluated
  .assertNoJs()                     // Asserts no JS was dispatched
```

## HTTP-Level Testing

Register the `livewireApiClient` plugin alongside `@japa/api-client` to send real requests through your `/livewire/update` endpoint and assert on the actual wire response:

```ts
// tests/bootstrap.ts
import { assert } from '@japa/assert'
import { apiClient } from '@japa/api-client'
import { livewireApiClient } from 'adonisjs-livewire/plugins/japa/api_client'
import app from '@adonisjs/core/services/app'

export const plugins: Config['plugins'] = [assert(), apiClient(app), livewireApiClient(app)]
```

Mark a request as a Livewire request with `.withLivewire()`, then call `.livewire()` on the response to get a fluent, chainable wrapper equivalent to `Livewire::test()`'s assertion set:

```ts
test('updates count over the wire', async ({ client }) => {
  const response = await client.post('/livewire/update').withLivewire().send({
    /* Livewire update payload */
  })

  response
    .livewire()
    .assertSet('count', 5)
    .assertSee('Count: 5')
    .assertDispatched('count-updated')
    .assertRedirect('/dashboard')
})
```

Use `.withLivewireNavigate()` instead when simulating a `wire:navigate` request.

### Additional HTTP-Level Assertions

On top of every assertion available to `Livewire.test()`, `response.livewire()` also exposes:

| Method | Description |
|---|---|
| `.assertSeeText('...')` / `.assertDontSeeText('...')` | Asserts against the tag-stripped text content instead of raw HTML. |
| `.assertSeeHtmlInOrder([...])` | Asserts raw HTML fragments appear in order. |
| `.assertSnapshotSet('prop', value)` / `.assertSnapshotNotSet(...)` | Asserts against the value stored in the component snapshot, rather than the live state. |
| `.assertFileDownloaded()` / `.assertFileDownloaded('report.pdf')` | Asserts a file download effect was triggered, optionally with a specific filename. |
| `.assertNoFileDownloaded()` | Asserts no file download was triggered. |
| `.assertReturned(value)` | Asserts the last action's return value. |
| `.assertStatus(200)` | Asserts the raw HTTP response status code. |
| `.assertOk()` | Asserts a 2xx status code. |
| `.assertUnauthorized()` | Asserts a 401 status code. |
| `.assertForbidden()` | Asserts a 403 status code. |
| `.assertSnapshot(snapshot)` / `.assertSnapshotContains(partial)` | Asserts the full or partial component snapshot. |
| `.assertEffects(effects)` / `.assertEffectsContains(partial)` | Asserts the full or partial effects payload. |
| `.component(index)` | Switches assertions to another component when the response contains multiple, e.g. `response.livewire().component(1).assertSet(...)`. |
| `.id()` / `.name()` / `.getData()` / `.snapshot()` / `.effects()` | Raw getters for the underlying component data. |

```ts
test('rejects unauthenticated update requests', async ({ client }) => {
  const response = await client.post('/livewire/update').withLivewire().send({
    /* payload */
  })

  response.livewire().assertUnauthorized()
})

test('triggers a file download', async ({ client }) => {
  const response = await client.post('/livewire/update').withLivewire().send({
    /* payload calling an action that downloads a file */
  })

  response.livewire().assertFileDownloaded('report.pdf')
})
```

## See Also

- [Actions](actions): test component actions and interactions
- [Forms](forms): test form submissions and validation
- [Events](events): test event dispatching and listening
- [Components](components): create testable component structures
