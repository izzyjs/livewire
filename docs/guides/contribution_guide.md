# Contribution Guide

Hi there and welcome to the adonisjs-livewire contribution guide. In this guide, we are going to take a look at how you can contribute to this project by submitting new features, fixing failing tests, or resolving bugs.

## Setting up the monorepo locally

To contribute, the easiest way is to fork and clone the [adonisjs-livewire](https://github.com/izzyjs/livewire) repository, then set up the pnpm workspace on your machine.

```bash
# Fork the repo on GitHub first, then clone your fork
git clone https://github.com/<your-username>/livewire.git
cd livewire

# Install dependencies for the whole workspace
pnpm install
```

The repository is a pnpm workspace:

- `packages/livewire`: the `adonisjs-livewire` package itself (TypeScript source, tests, vendored client assets).
- `packages/edge-tags`: `@izzyjs/edge-tags`, the HTML-like component tags (`<livewire:counter />`) for Edge.
- `docs`: the content of this documentation site, in Markdown (see `docs/README.md`).

Build the packages once after installing:

```bash
pnpm build
```

## Contributing a failing test

If you aren't sure how to fix something yet, the easiest approach is to contribute a failing test that reproduces the problem, so a maintainer (or another contributor) can pick it up.

### 1. Determine where to add your test

Tests live under `packages/livewire/tests/`. Most feature-specific tests live in `packages/livewire/tests/features/`, mirroring the runtime feature folders in `packages/livewire/src/features/`, for example:

```
packages/livewire/tests/features/support_computed.spec.ts
packages/livewire/tests/features/support_pagination.spec.ts
packages/livewire/tests/features/support_lazy_loading.spec.ts
packages/livewire/tests/features/support_nesting_components/
```

If you're fixing a bug in an existing feature, add a new `test()` block to the matching `*.spec.ts` file (or the matching folder if the feature has one). If you're testing something new, create a new `<feature_name>.spec.ts` file next to the others.

### 2. Write the test

adonisjs-livewire uses [Japa](https://japa.dev/) as its test runner. A typical component test spins up a `Component` subclass, exercises it through the store/context helpers, and asserts on the resulting state or rendered output:

```ts
import { test } from '@japa/runner'
import { Component } from '../../src/component.js'
import { setupApp } from '../helpers.js'

class CounterTestComponent extends Component {
  count = 0

  increment() {
    this.count++
  }

  async render() {
    return Promise.resolve('<div>{{ count }}</div>')
  }
}

test.group('Counter Component', (group) => {
  group.each.setup(async () => {
    await setupApp()
  })

  test('increments the count', async ({ assert }) => {
    const component = new CounterTestComponent()
    component.increment()

    assert.equal(component.count, 1)
  })
})
```

Browse existing specs under `packages/livewire/tests/features/` for real, working examples of testing decorators, hydration, events, and other features — reuse their setup helpers (`setupApp`, `HttpContextFactory`, `DataStore`, `ComponentContext`) rather than reinventing them.

### 3. Running the tests

From `packages/livewire`:

```bash
# Run the full suite
pnpm test

# Run without coverage instrumentation (faster feedback loop)
pnpm quick:test
```

Or from the repository root:

```bash
pnpm test
```

Both commands run through Japa's runner (`bin/test.ts`). You can filter to a single file or test by passing Japa CLI flags through `quick:test`, e.g. `pnpm quick:test --files "support_computed"`.

Also run the type checker and linter before opening a PR, since CI enforces both:

```bash
pnpm typecheck
pnpm lint
```

### 4. Preparing your pull request branch

```bash
git checkout -b fix/my-bug-description

# ...make your changes...

git add .
git commit -m "fix: describe the bug and the fix"
git push origin fix/my-bug-description
```

If your change affects a published package (`packages/livewire` or `packages/edge-tags`), add a changeset so the release notes and version bump are generated correctly:

```bash
pnpm changeset
```

### 5. Submitting your pull request

Navigate to your fork on GitHub, click "Compare & pull request," and fill in the template. Please make sure to answer:

1. What problem does this PR solve, or what feature does it add?
2. Is this change backwards compatible?
3. Did you add or update tests covering the change?
4. Does `pnpm typecheck` and `pnpm lint` pass locally?
5. Are there any related issues or discussions this PR closes or references?

Browser integration tests use `@japa/browser-client`, Playwright, and `livewireBrowser()`. See [Browser Testing](browser-testing) for plugin order, typed `page.livewire()` selection, and application-server lifecycle setup.
