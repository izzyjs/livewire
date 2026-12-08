import { test } from '@japa/runner'
import { setupApp, runJapaTest } from '../helpers.js'
import { Component } from '../../src/component.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'

/**
 * Component with a mount() that accepts params, used to verify that
 * `context.livewire.test()` auto-mounts (Task 2 behavior) when reached
 * through the Japa plugin (this task's scope).
 */
class GreeterComponent extends Component {
  greeting = ''

  async mount(params: { name?: string } = {}) {
    this.greeting = `Hello, ${params.name ?? 'stranger'}`
  }

  async render() {
    return Promise.resolve(`<div>${this.greeting}</div>`)
  }
}

/**
 * Binds a real Livewire instance to the app container under the `livewire`
 * key, mirroring what `LivewireProvider` does in production, without the
 * overhead of booting a full fake Adonis project just to read package.json.
 */
function bindLivewireSingleton(app: Awaited<ReturnType<typeof setupApp>>['app']) {
  const livewire = new LivewireFactory(app).create()
  app.container.singleton('livewire', () => livewire)
  return livewire
}

test.group('Japa Testing Plugin', () => {
  test('context.livewire is the real Livewire singleton instance', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const singleton = bindLivewireSingleton(app)

    await runJapaTest(app, async ({ livewire }) => {
      assert.strictEqual(livewire, singleton)
    })
  })

  test('context.livewire.test(Component, params) mounts immediately', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    bindLivewireSingleton(app)

    await runJapaTest(app, async ({ livewire }) => {
      const testable = await livewire.test(GreeterComponent, { name: 'Ada' })
      assert.equal(testable.get('greeting'), 'Hello, Ada')
    })
  })

  test('context.livewire fluent setters chain into test()', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    bindLivewireSingleton(app)

    await runJapaTest(app, async ({ livewire }) => {
      const testable = await livewire.withQueryParams({ ref: 'homepage' }).test(GreeterComponent)
      assert.instanceOf(testable, Object)
    })
  })
})
