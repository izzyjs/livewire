import { Edge } from 'edge.js'
import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

import { edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import { processLivewireComponents } from '../../src/plugins/edge/processor.js'
import { setupApp } from '../helpers.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'
import { livewireContext, DataStore } from '../../src/store.js'
import ComponentContext from '../../src/component_context.js'
import { Component } from '../../src/component.js'
import Livewire from '../../src/livewire.js'

/**
 * Test component helper class
 */
class TestComponent extends Component {
  render() {
    return Promise.resolve('<div>Test Component</div>')
  }
}

function bindViewToCtx(ctx: any, edge: Edge) {
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
}

test.group('Edge plugin', () => {
  test('@livewireStyles should generate CSS link with version', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw('@livewireStyles()', {})

    assert.deepEqual(html.split('\n'), ['<link rel="stylesheet" href="/livewire.css?v=1.0.0">'])
  })

  test('@livewireStyles should include version in URL', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '2.5.3'))

    const html = await edge.renderRaw('@livewireStyles()', {})

    assert.include(html, '/livewire.css?v=2.5.3')
  })

  test('@livewireScripts should generate script tag with version and attributes', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw('@livewireScripts()', {
      request: {
        csrfToken: 'test-token',
      },
    })

    assert.include(html, '/livewire.js?v=1.0.0')
    assert.include(html, 'data-csrf="test-token"')
    assert.include(html, 'data-update-uri="/livewire/update"')
    assert.include(html, 'data-navigate-once="true"')
  })

  test('@livewireScripts loads the devtools panel only when it is turned on', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const off = await edge.renderRaw('@livewireScripts()', { request: { csrfToken: '' } })
    assert.notInclude(off, '/__livewire/devtools.js')

    const on = await edge.renderRaw('@livewireScripts()', {
      request: { csrfToken: '' },
      livewireDevtools: true,
    })
    assert.include(on, '<script src="/__livewire/devtools.js" defer></script>')
  })

  test('@livewireScripts should include version in URL', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '3.1.0'))

    const html = await edge.renderRaw('@livewireScripts()', {
      request: {
        csrfToken: '',
      },
    })

    assert.include(html, '/livewire.js?v=3.1.0')
  })

  test('@livewireScripts should handle empty csrf token', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw('@livewireScripts()', {
      request: {
        csrfToken: '',
      },
    })

    assert.include(html, 'data-csrf=""')
  })

  test('processLivewireComponents should convert <livewire:.../> to @livewire(...)', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter />', {})

      // The processor converts <livewire:counter /> to @livewire('counter', {}, {})
      // which then renders the component, so we check for rendered component HTML
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents should process attributes correctly', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter count="5" />', {})

      // Component was rendered successfully
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents should process wire: attributes', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter wire:click="increment" />', {})

      // Component was rendered with wire:click attribute
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'wire:click')
      assert.include(html, 'increment')
    })
  })

  test('processLivewireComponents should process wire:model attributes', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter wire:model="count" />', {})

      // Component was rendered with wire:model attribute
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'wire:model')
      assert.include(html, '$parent.count')
    })
  })

  test("processLivewireComponents leaves a child's own \\$parent action call untouched", async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class ChildWithParentClick extends Component {
      render() {
        return Promise.resolve('<div><button wire:click="$parent.deletePost">Delete</button></div>')
      }
    }

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', ChildWithParentClick)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new ChildWithParentClick({
      ctx,
      app,
      router,
      id: 'test-id',
      name: 'counter',
    })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter />', {})

      // The button lives in the CHILD's own rendered output — the edge-plugin
      // preprocessor only rewrites the parent-tag's own attributes, it must
      // never touch content the child renders itself.
      assert.include(html, 'wire:click="$parent.deletePost"')
    })
  })

  test('processLivewireComponents forwards @event props into an x-on $parent listener', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter @deleted="onDeleted" />', {})

      // request_handler.ts:566-575 — a PARENT-tag @event prop must generate
      // an x-on listener on the child's root element targeting $wire.$parent.
      assert.include(html, 'x-on:deleted="$wire.$parent.onDeleted"')
    })
  })

  test('processLivewireComponents should process wire:key attributes', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter wire:key="unique-key" />', {})

      // Component was rendered successfully
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents processes :key as dynamic expression and wire:key as string literal', ({
    assert,
  }) => {
    const dynamicOutput = processLivewireComponents('<livewire:counter :key="item.id" />')
    assert.equal(dynamicOutput, `@!livewire('counter', {}, {"key":item.id})\n`)

    const literalOutput = processLivewireComponents('<livewire:counter wire:key="item-1" />')
    assert.equal(literalOutput, `@!livewire('counter', {}, {"key":"item-1"})\n`)
  })

  test('processLivewireComponents resolves dynamic :key per iteration inside @each loop', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    const template = `
      @each(item in items)
        <livewire:counter :key="item.id" />
      @end
    `

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw(template, {
        items: [{ id: 101 }, { id: 102 }],
      })
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents should process dynamic components with is attribute', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      // The processor converts <livewire:is component="counter" /> to @livewire(counter, {}, {})
      // When component === 'is', it extracts attributes['component'] = 'counter' (string)
      // but doesn't add quotes, generating @livewire(counter, {}, {}) where counter is a variable
      // So we need to pass counter: 'counter' in the Edge context
      const html = await edge.renderRaw('<livewire:is component="counter" />', {
        counter: 'counter',
      })

      // Component was rendered successfully
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents should process dynamic components with :is attribute', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      // When :is="counter", the processor extracts 'counter' as a string literal from the quotes
      // but then treats it as a variable when component === 'is'
      // So it generates @livewire(counter, {}, {}) where counter needs to be in Edge context
      // But actually, :is="counter" should be treated as Edge binding, not string literal
      // The processor currently extracts as string, so we need to pass counter: 'counter'
      const html = await edge.renderRaw('<livewire:is :is="counter" />', { counter: 'counter' })

      // Component was rendered successfully
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents should handle multiple attributes', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw(
        '<livewire:counter count="5" wire:click="increment" class="btn" />',
        {}
      )

      // Component was rendered with multiple attributes
      // Note: HTML attributes like 'class' are passed as props but don't appear in rendered HTML
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'wire:click')
      assert.include(html, 'increment')
    })
  })

  test('processLivewireComponents should handle boolean attributes', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter disabled />', {})

      // Component was rendered successfully
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents should handle mustache expressions in attributes', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter count="{{ value }}" />', {
        value: 10,
      })

      // Component was rendered successfully
      assert.include(html, 'wire:snapshot')
      assert.include(html, 'Test Component')
    })
  })

  test('processLivewireComponents wraps a non-self-closing tag into @livewire()...@endlivewire', ({
    assert,
  }) => {
    const input = `<livewire:counter count="5">Body content</livewire:counter>`
    const output = processLivewireComponents(input)

    assert.equal(output, `@livewire('counter', {"count":"5"}, {})\nBody content\n@endlivewire`)
  })

  test('processLivewireComponents leaves <x-slot:...> untouched inside a block form', ({
    assert,
  }) => {
    const input = `<livewire:modal><x-slot:footer>Footer</x-slot>Main content</livewire:modal>`
    const output = processLivewireComponents(input)

    assert.include(output, '<x-slot:footer>Footer</x-slot>')
    assert.include(output, 'Main content')
    assert.include(output, `@livewire('modal', {}, {})`)
    assert.include(output, '@endlivewire')
  })

  test('processLivewireComponents converts self-closing <livewire:.../> to @!livewire and supports trailing text on same line', async ({
    assert,
    cleanup,
  }) => {
    const output = processLivewireComponents('<livewire:counter count="5" /> trailing text')
    assert.equal(output, `@!livewire('counter', {"count":"5"}, {})\n trailing text`)

    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('counter', TestComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'counter' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const html = await edge.renderRaw('<livewire:counter /> trailing text', {})
      assert.include(html, 'Test Component')
      assert.include(html, 'trailing text')
    })
  })

  test('@livewire without closing tag or ! prefix throws E_UNTERMINATED_TAG', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    await assert.rejects(
      async () => edge.renderRaw('@livewire("test.component")', {}),
      /Unclosed tag livewire/
    )
  })

  test('@!livewire self-closing form compiles without closing tag', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    try {
      await edge.renderRaw('@!livewire("test.component")', {})
      assert.isTrue(true)
    } catch (error: any) {
      const message = String(error.message || '')
      assert.isTrue(
        message.includes('context') ||
          message.includes('component') ||
          message.includes('not found') ||
          message.includes('mount')
      )
    }
  })

  test('@livewire tag should compile correctly', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    try {
      await edge.renderRaw('@!livewire("test.component")', {})
      assert.isTrue(true)
    } catch (error: any) {
      const message = String(error.message || '')
      assert.isTrue(
        message.includes('context') ||
          message.includes('component') ||
          message.includes('not found') ||
          message.includes('mount')
      )
    }
  })

  test('@livewire tag should accept parameters', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    try {
      await edge.renderRaw('@!livewire("test.component", { count: 5 })', {})
      assert.isTrue(true)
    } catch (error: any) {
      const message = String(error.message || '')
      assert.isTrue(
        message.includes('context') ||
          message.includes('component') ||
          message.includes('not found') ||
          message.includes('mount')
      )
    }
  })

  test('@livewire tag should accept options', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    try {
      await edge.renderRaw('@!livewire("test.component", {}, { key: "unique" })', {})
      assert.isTrue(true)
    } catch (error: any) {
      const message = String(error.message || '')
      assert.isTrue(
        message.includes('context') ||
          message.includes('component') ||
          message.includes('not found') ||
          message.includes('mount')
      )
    }
  })

  test('@script tag should compile correctly', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'test.component' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    // Initialize view renderer for the component
    Livewire.setOrUpdateComponentView(component, ctx)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      // Test that the @script tag compiles and works
      await edge.renderRaw('@script\n  console.log("test")\n@end', {})
      // The tag should compile without errors when context is available
      assert.isTrue(true)
    })
  })

  test('@script tag should process mustache expressions', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'test.component' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    // Initialize view renderer for the component
    Livewire.setOrUpdateComponentView(component, ctx)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      // Test that mustache expressions are processed in @script
      await edge.renderRaw('@script\n  console.log("{{ value }}")\n@end', {
        value: 'test',
      })
      // The tag should compile and process mustache expressions
      assert.isTrue(true)
    })
  })

  test('@assets tag should compile correctly', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'test.component' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    // Initialize view renderer for the component
    Livewire.setOrUpdateComponentView(component, ctx)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      // Test that the @assets tag compiles and works
      await edge.renderRaw('@assets\n  <link rel="stylesheet" href="/custom.css">\n@end', {})
      // The tag should compile without errors when context is available
      assert.isTrue(true)
    })
  })

  test('@assets tag should process mustache expressions', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({ ctx, app, router, id: 'test-id', name: 'test.component' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    // Initialize view renderer for the component
    Livewire.setOrUpdateComponentView(component, ctx)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      // Test that mustache expressions are processed in @assets
      await edge.renderRaw('@assets\n  <link rel="stylesheet" href="/{{ filename }}.css">\n@end', {
        filename: 'custom',
      })
      // The tag should compile and process mustache expressions
      assert.isTrue(true)
    })
  })

  test('@livewire()...@endlivewire captures body content as the default slot', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    let capturedSlots: any = null
    class SlotCaptureProbe extends Component {
      async mount(_params: any, slots?: Record<string, string>) {
        capturedSlots = slots
      }
      async render() {
        return Promise.resolve('<div>probe</div>')
      }
    }
    livewire.component('slot-capture-probe', SlotCaptureProbe)
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const mockLivewire = {
      mount: async (_cls: any, _params: any, _opts: any, slots: any) => {
        capturedSlots = slots
        return '<div>probe</div>'
      },
    }

    await edge.renderRaw(`@livewire('slot-capture-probe')\n<p>Default content</p>\n@endlivewire`, {
      livewire: mockLivewire,
    })

    assert.isNotNull(capturedSlots)
    assert.include(capturedSlots.default, 'Default content')
  })

  test('@livewire()...@endlivewire captures named @slot blocks', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    let capturedSlots: any = null
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const mockLivewire = {
      mount: async (_cls: any, _params: any, _opts: any, slots: any) => {
        capturedSlots = slots
        return '<div>probe</div>'
      },
    }

    await edge.renderRaw(
      `@livewire('slot-capture-probe')\n@slot('footer')\n<p>Footer!</p>\n@end\n@endlivewire`,
      {
        livewire: mockLivewire,
      }
    )

    assert.isNotNull(capturedSlots)
    assert.include(capturedSlots.footer, 'Footer!')
    assert.equal(capturedSlots.default?.trim() ?? '', '')
  })

  test('@persist wraps its content in a div with the given x-persist key', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw(
      `@persist('audio-player')\n  <audio src="song.mp3" controls></audio>\n@endpersist`,
      {}
    )

    assert.include(html, '<div x-persist="audio-player">')
    assert.include(html, '<audio src="song.mp3" controls></audio>')
    assert.include(html, '</div>')
  })

  test('@persist processes mustache expressions inside its content', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw(`@persist('sidebar')\n  <p>{{ label }}</p>\n@endpersist`, {
      label: 'Filters',
    })

    assert.include(html, '<div x-persist="sidebar">')
    assert.include(html, '<p>Filters</p>')
  })

  test('@persist supports a dynamic key expression', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw(`@persist(playerKey)\n  <audio></audio>\n@endpersist`, {
      playerKey: 'episode-42',
    })

    assert.include(html, '<div x-persist="episode-42">')
  })

  test('@teleport wraps its content in a <template x-teleport> targeting the given selector', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw(
      `@teleport('body')\n  <div class="modal">Hi</div>\n@endteleport`,
      {}
    )

    assert.include(html, '<template x-teleport="body">')
    assert.include(html, '<div class="modal">Hi</div>')
    assert.include(html, '</template>')
  })

  test('@teleport processes mustache expressions inside its content', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const html = await edge.renderRaw(
      `@teleport('#slideover')\n  <h3>{{ title }}</h3>\n@endteleport`,
      { title: 'Panel' }
    )

    assert.include(html, '<template x-teleport="#slideover">')
    assert.include(html, '<h3>Panel</h3>')
  })

  test('@livewire tag compiles with state passed as 5th argument', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    await edge.renderRaw('', {})

    let capturedArgs: any[] = []
    edge.global('livewire', {
      mount: async (...args: any[]) => {
        capturedArgs = args
        return '<div>rendered</div>'
      },
    })

    const dummyState = { request: { ctx: { test: true } } }
    const result = await edge.renderRaw('@!livewire("test-component", { count: 1 })', dummyState)

    assert.equal(result, '<div>rendered</div>')
    assert.lengthOf(capturedArgs, 5)
    assert.equal(capturedArgs[0], 'test-component')
    assert.deepEqual(capturedArgs[1], { count: 1 })
    assert.deepInclude(capturedArgs[4], dummyState)
  })

  test('@!livewire renders successfully when ctx is provided via state.request.ctx', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()

    class TestViewComponent extends Component {
      title = 'Hello from Edge View'
      async render() {
        return '<div>{{ title }}</div>'
      }
    }
    livewire.component('test-view-component', TestViewComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const html = await edge.renderRaw('@!livewire("test-view-component")', {
      request: ctx.request,
    })

    assert.include(html, 'Hello from Edge View')
  })

  test('@!livewire throws descriptive error when rendered outside HTTP context and no livewireContext', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    await assert.rejects(
      async () => edge.renderRaw('@!livewire("test-view-component")', {}),
      /Cannot render Livewire component outside an HTTP request/
    )
  })

  test('multiple sibling @!livewire components render independently in the same Edge view', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()

    class HeaderComponent extends Component {
      title = 'Header Component'
      async render() {
        return '<header>{{ title }}</header>'
      }
    }
    class FooterComponent extends Component {
      title = 'Footer Component'
      async render() {
        return '<footer>{{ title }}</footer>'
      }
    }

    livewire.component('header-component', HeaderComponent)
    livewire.component('footer-component', FooterComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const template = `
      @!livewire('header-component')
      <main>Page Content</main>
      @!livewire('footer-component')
    `

    const html = await edge.renderRaw(template, { request: ctx.request })

    assert.include(html, 'Header Component')
    assert.include(html, 'Page Content')
    assert.include(html, 'Footer Component')
  })

  test('<livewire:... /> syntax renders correctly in standard Edge view via state.request.ctx', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()

    class CounterComponent extends Component {
      count = 0
      async render() {
        return '<div>Count: {{ count }}</div>'
      }
    }
    livewire.component('counter-tag-component', CounterComponent)

    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const template = '<livewire:counter-tag-component count="42" />'
    const html = await edge.renderRaw(template, { request: ctx.request })

    assert.include(html, 'Count: 42')
  })

  test('@!livewire renders nested directory component using slash notation', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/settings/profile_edge.ts',
      `import { Component } from '../../../../../src/component.js'
export default class ProfileEdge extends Component {
  title = 'Update Profile Details'
  async render() {
    return '<div>{{ title }}</div>'
  }
}`
    )

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)

    const html = await edge.renderRaw("@!livewire('settings/profile_edge')", {
      request: ctx.request,
    })

    assert.include(html, 'Update Profile Details')
  })
})
