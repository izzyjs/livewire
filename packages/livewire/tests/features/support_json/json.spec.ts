import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import Json from '../../../src/features/support_json/json.js'
import { json } from '../../../src/decorators/index.ts'
import { livewireContext, DataStore, store } from '../../../src/store.js'
import { RequestHandler } from '../../../src/request_handler.js'
import { setupApp } from '../../helpers.js'

class JsonTestComponent extends Component {
  @json()
  async search(_query: string) {
    return [{ id: 1 }]
  }

  async plainAction() {
    return 'ok'
  }

  async render() {
    return '<div>Json Test</div>'
  }
}

test.group('Json Decorator', () => {
  test('call() skips render only for its own method', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsonTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const dataStore = new DataStore('test-store')
    const context = new ComponentContext(component)

    await livewireContext.run({ dataStore, context, features: [], ctx }, async () => {
      const decorator = new Json('search')
      decorator.__boot(component)

      await decorator.call('plainAction')
      assert.isFalse(store(component).has('skipRender'))

      await decorator.call('search')
      assert.isTrue(store(component).has('skipRender'))
    })
  })

  test('dehydrate pushes the method name onto memo.async', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsonTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const context = new ComponentContext(component)

    const decorator = new Json('search')
    decorator.__boot(component)

    await decorator.dehydrate(context)

    assert.deepEqual(context.memo.async, ['search'])
  })

  test('@json() decorator registers on the component', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new JsonTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorators = component.getDecorators()
    assert.isTrue(decorators.some((d) => d instanceof Json && d.name === 'search'))
  })

  test('callMethods isolates validation errors in @json actions to returnsMeta and prevents session flash', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class ValidatedJsonComponent extends Component {
      @json()
      async searchJson(query: string) {
        if (!query || query.length < 3) {
          const err: any = new Error('Validation failed')
          err.code = 'E_VALIDATION_ERROR'
          err.messages = { query: ['Query must be at least 3 characters'] }
          throw err
        }
        return [{ id: 1, title: 'Result' }]
      }

      async normalAction(query: string) {
        if (!query) {
          const err: any = new Error('Validation failed')
          err.code = 'E_VALIDATION_ERROR'
          err.messages = { query: ['Query required'] }
          throw err
        }
        return 'ok'
      }

      async render() {
        return '<div>Test</div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    let flashed = false
    ctx.session = {
      flashValidationErrors: () => {
        flashed = true
      },
    } as any

    const component = new ValidatedJsonComponent({
      ctx,
      app,
      router,
      id: 'test-json',
      name: 'validated-json',
    })

    const handler =
      (app as any).livewire?.requestHandler ||
      new RequestHandler(
        app as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        () => [],
        () => {}
      )
    const context = new ComponentContext(component)

    const calls = [{ path: '', method: 'searchJson', params: ['a'] }]
    const returns = await handler.callMethods(component, calls, context)

    assert.deepEqual(returns, [null])
    assert.isFalse(flashed, 'Validation error should NOT flash to session for @json action')
    assert.deepEqual(context.effects['returnsMeta'], [
      {
        status: 422,
        errors: {
          query: ['Query must be at least 3 characters'],
        },
      },
    ])
  })
})
