import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../src/component.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { edgePluginLivewire } from '../src/plugins/edge/plugin.js'
import { Testable } from '../src/features/support_testing/testable.js'
import ComponentHook from '../src/component_hook.js'
import { setupApp } from './helpers.js'

/**
 * A component renders its template through Edge exactly once. Its output is
 * finished HTML: compiling it again would turn user data containing `{{ }}`
 * into code run on the server (template injection).
 */
class GreetingComponent extends Component {
  name = 'Ada'

  async mount(params: { name?: string } = {}) {
    if (params.name !== undefined) this.name = params.name
  }

  async render() {
    return this.view.renderRaw('<div>Hello {{ name }}</div>')
  }
}

/**
 * Passes its state explicitly: Testable does not re-share component data
 * with the view after set().
 */
class ExplicitStateGreeting extends Component {
  name = 'Ada'

  async render() {
    return this.view.renderRaw('<div>Hello {{ name }}</div>', { name: this.name })
  }
}

function setup(app: any) {
  const livewire = new LivewireFactory(app).create()
  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('greeting', GreetingComponent)
  return { livewire, ctx }
}

function snapshotOf(html: string) {
  const match = html.match(/wire:snapshot="([^"]+)"/)
  return JSON.parse(match![1].replace(/&quot;/g, '"'))
}

test.group('Rendering runs the template once', () => {
  test('mount does not evaluate {{ }} coming from component data', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx } = setup(app)

    const html = await livewire.mount(ctx, 'greeting', { name: '{{ 7*7 }}' })

    assert.include(html!, 'Hello {{ 7*7 }}')
    assert.notInclude(html!, 'Hello 49')
  })

  test('mount does not fail on {{ }} that would throw if evaluated', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx } = setup(app)

    const html = await livewire.mount(ctx, 'greeting', { name: '{{ missing.deeply.nested }}' })

    assert.include(html!, 'Hello {{ missing.deeply.nested }}')
  })

  test('update does not evaluate {{ }} set through a property update', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx } = setup(app)

    const snapshot = snapshotOf((await livewire.mount(ctx, 'greeting'))!)
    const [, effects] = await livewire.update(ctx, snapshot, { name: '{{ 6*7 }}' }, [])

    assert.include(effects.html!, 'Hello {{ 6*7 }}')
    assert.notInclude(effects.html!, 'Hello 42')
  })

  test('mount fires the "render" hooks once', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx } = setup(app)

    let renders = 0
    class CountRenders extends ComponentHook {
      async render() {
        renders++
      }
    }
    livewire.componentHook(CountRenders)

    await livewire.mount(ctx, 'greeting')

    assert.equal(renders, 1)
  })

  test('Livewire.test() does not evaluate {{ }} coming from component data', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const livewire = new LivewireFactory(app).create()
    app.container.singleton('livewire' as any, () => livewire)
    const ctx = new HttpContextFactory().create()
    Object.defineProperty(ctx, 'view', {
      value: Edge.create().createRenderer(),
      writable: true,
      configurable: true,
    })

    const testable = new Testable(ExplicitStateGreeting, app, router, ctx)
    await testable.mount()
    await testable.set('name', '{{ 7*7 }}')

    assert.include(testable.html(), 'Hello {{ 7*7 }}')
  })

  test('a render() that returns template source is still compiled, once', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { livewire, ctx } = setup(app)

    class SourceComponent extends Component {
      count = 42
      async render() {
        return '<div>Count: {{ count }}</div>'
      }
    }
    livewire.component('source', SourceComponent)

    const html = await livewire.mount(ctx, 'source')

    assert.include(html!, 'Count: 42')
  })
})
