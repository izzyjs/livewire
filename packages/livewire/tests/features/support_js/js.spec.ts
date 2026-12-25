import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import Js from '../../../src/features/support_js/js.js'
import { js } from '../../../src/decorators/index.ts'
import { livewireContext, DataStore } from '../../../src/store.js'
import { setupApp } from '../../helpers.js'

class JsTestComponent extends Component {
  @js()
  resetForm() {
    $wire.name = ''
    $wire.email = ''
  }

  @js()
  async logAndReset(reason: string) {
    console.log(reason)
    $js.resetForm()
  }

  async render() {
    return '<div>Js Test</div>'
  }
}

test.group('Js Decorator', () => {
  test('dehydrate pushes a <script> registering the method on $wire.$js', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Js('resetForm', JsTestComponent.prototype.resetForm)
      decorator.__boot(component)

      await decorator.dehydrate()

      const scripts = decorator.storeGet('scripts', {}) as Record<string, string>
      const script = scripts['js:resetForm']

      assert.isDefined(script)
      assert.include(script, '<script>')
      assert.include(script, '$wire.$js.resetForm = function()')
      assert.include(script, "$wire.name = ''")
      assert.include(script, "$wire.email = ''")
    })
  })

  test('preserves async and method parameters', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Js('logAndReset', JsTestComponent.prototype.logAndReset)
      decorator.__boot(component)

      await decorator.dehydrate()

      const script = decorator.storeGet('scripts', {} as Record<string, string>)['js:logAndReset']

      assert.include(script, '$wire.$js.logAndReset = async function(reason)')
      assert.include(script, '$js.resetForm()')
    })
  })

  test('does nothing when the decorated property is not a function', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Js('doesNotExist')
      decorator.__boot(component)

      await decorator.dehydrate()

      assert.isFalse(decorator.storeHas('scripts'))
    })
  })

  test('@js() decorator registers on the component', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    assert.isTrue(decorators.some((d) => d instanceof Js && d.name === 'resetForm'))
    assert.isTrue(decorators.some((d) => d instanceof Js && d.name === 'logAndReset'))
  })
})
