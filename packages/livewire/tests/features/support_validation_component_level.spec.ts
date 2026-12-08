import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../helpers.js'
import { Component } from '../../src/component.js'
import { livewireContext, DataStore } from '../../src/store.js'
import ComponentContext from '../../src/component_context.js'
import vine from '@vinejs/vine'
import { validate } from '../../src/decorators/index.js'
import type { HasValidate } from '../../src/features/support_validation/types.js'

/**
 * The `@validate` decorator had coverage for being registered, and `validate()`
 * had coverage through `rules()`, but nothing executed the two together: a
 * component validating itself off its own decorated properties. These tests
 * close that gap, and pin the difference an initializer makes to the data a
 * component hands its view.
 */
class Create extends Component {
  @validate(() => vine.string().minLength(1).maxLength(255))
  title: HasValidate<string> = ''

  @validate(() => vine.string().minLength(1))
  content: HasValidate<string> = ''

  async save() {
    return this.validate()
  }

  async render() {
    return Promise.resolve('<div>Create</div>')
  }
}

class CreateDeclared extends Component {
  @validate(() => vine.string().minLength(1))
  declare title: HasValidate<string>

  async render() {
    return Promise.resolve('<div>Create</div>')
  }
}

function withComponentContext(component: Component, ctx: any, fn: () => Promise<void>) {
  const dataStore = new DataStore('component-level-validation')
  const componentContext = new ComponentContext(component)
  return livewireContext.run({ dataStore, context: componentContext, features: [], ctx }, fn)
}

test.group('Component-level @validate', () => {
  test('validate() returns the payload built from decorated properties', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new Create({ ctx, app, router, id: 'test-id', name: 'create' })
    component.title = 'Hello'
    component.content = 'Body copy'

    await withComponentContext(component, ctx, async () => {
      const data = await component.save()

      assert.deepEqual({ ...data }, { title: 'Hello', content: 'Body copy' })
    })
  })

  test('validate() rejects invalid data and fills the error bag', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const ctx = new HttpContextFactory().create()
    const component = new Create({ ctx, app, router, id: 'test-id', name: 'create' })

    await withComponentContext(component, ctx, async () => {
      let threw = false
      try {
        await component.save()
      } catch {
        threw = true
      }

      assert.isTrue(threw, 'an empty string must fail minLength(1)')
      assert.isTrue(component.hasError('title'))
      assert.isTrue(component.hasError('content'))
      assert.isString(component.getFirstError('title'))
    })
  })

  test('an initialized property reaches the view data on the first render', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const { default: Livewire } = await import('../../src/livewire.js')
    const ctx = new HttpContextFactory().create()
    const component = new Create({ ctx, app, router, id: 'test-id', name: 'create' })

    const data = (Livewire as any).generateComponentData(component)

    assert.isTrue('title' in data)
    assert.equal(data.title, '')
  })

  test('a "declare"d property is absent from the view data until it is assigned', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    const { default: Livewire } = await import('../../src/livewire.js')
    const ctx = new HttpContextFactory().create()
    const component = new CreateDeclared({ ctx, app, router, id: 'test-id', name: 'create' })

    assert.isFalse('title' in (Livewire as any).generateComponentData(component))

    component.title = 'set by an update request'

    assert.isTrue('title' in (Livewire as any).generateComponentData(component))
  })
})
