# CSP

Content Security Policy (CSP) is a browser security standard that restricts which scripts, styles, and other resources a page is allowed to load and execute. It is one of the most effective defenses against Cross-Site Scripting (XSS) and code-injection attacks.

## The `unsafe-eval` problem

To evaluate directive expressions — the JavaScript inside `wire:click="increment"`, `wire:model="user.name"`, or any `x-*` Alpine attribute — the vendored client bundle (`packages/livewire/assets/livewire.js`) compiles the expression string with `new Function(...)` (and `new AsyncFunction(...)` for expressions containing `await`):

```js
let func = new Function(['scope'], `with (scope) { let __result = ${expression}; return __result }`)
```

This is safer than a raw `eval()`, but browsers still classify it as dynamic code evaluation. A strict Content-Security-Policy that omits `'unsafe-eval'` from `script-src` will throw and directives will silently stop working:

```
Uncaught EvalError: Refused to evaluate a string as JavaScript because 'unsafe-eval'
is not an allowed source of script in the following Content Security Policy directive: "script-src 'self'"
```

## Nonce support

Livewire can add a CSP `nonce` attribute to every `<script>` and `<style>` tag it emits — both the server-rendered tags (`@livewireScripts`, `@livewireStyles`) and the elements the client bundle creates at runtime (injected styles, dynamically loaded modules).

Configure the nonce in `config/livewire.ts`:

```ts
import { defineConfig } from '@adonisjs/livewire'

export default defineConfig({
  csp: {
    // Static nonce string:
    nonce: 'my-random-nonce-value',

    // Or a function that returns the nonce (called once at boot):
    // nonce: () => generateNonce(),
  },
})
```

When configured, Livewire will:

1. Emit `window.livewireScriptConfig = { nonce: "..." }` before the main bundle loads, so the client can apply the nonce to any element it creates dynamically.
2. Add `nonce="..."` to the `<script>` tags emitted by `@livewireScripts()`.
3. Add `nonce="..."` to the `<link>` tag emitted by `@livewireStyles()`.

The client bundle already reads `window.livewireScriptConfig['nonce']` and applies it to every `<style>` and `<link>` element it injects at runtime — no client-side changes are needed.

## The `unsafe-eval` limitation

Even with nonce support, Alpine's expression evaluator uses `new Function(...)` to compile directive expressions (`wire:click="increment"`, `x-show="open"`, etc.). Browsers classify this as dynamic code evaluation, which means **`'unsafe-eval'` is still required in `script-src`**:

```
Content-Security-Policy: script-src 'self' 'unsafe-eval' 'nonce-{your-nonce}'; style-src 'self' 'nonce-{your-nonce}';
```

The nonce eliminates the need for `'unsafe-inline'` in both `script-src` and `style-src`, but `'unsafe-eval'` cannot be removed until a non-eval expression parser is implemented upstream. This is a limitation of the vendored Alpine/Livewire client bundle, not something configurable at the application level.

## Allowing `'unsafe-eval'` for Livewire

The practical path is to explicitly allow `'unsafe-eval'` in your `script-src` directive alongside the nonce:

```
Content-Security-Policy: script-src 'self' 'unsafe-eval' 'nonce-{random}'; object-src 'none';
```

If you're managing CSP headers with AdonisJS middleware (for example through `@adonisjs/shield` or your own `Content-Security-Policy` header), make sure the `script-src` directive you configure includes `'unsafe-eval'` for pages that render Livewire components — otherwise every `wire:*` directive and Alpine expression on that page will fail silently in the console.

## Reducing your exposure

Even without CSP-safe mode, you can shrink the amount of inline expression logic the browser has to `eval`:

- **Move non-trivial logic into component methods** instead of writing it inline in `wire:click` — call `wire:click="doSomething"` and implement `doSomething()` on the component class rather than embedding multi-step JavaScript in the attribute.
- **Keep Alpine expressions simple** (`x-show="open"`, `x-on:click="open = !open"`) and push anything more elaborate into an `Alpine.data()` component defined in a real `<script>` file, which does not need `new Function` to run.

Related: [Security](security), [JavaScript](javascript), [Troubleshooting](troubleshooting)
