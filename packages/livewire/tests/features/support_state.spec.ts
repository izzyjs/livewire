import { test } from '@japa/runner'
import { Component } from '../../src/component.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../helpers.js'

test.group('Component State Helpers', () => {
  test('fill() should update matching component properties', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      name = 'John'
      age = 25
      city = 'New York'
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-1',
      name: 'test-component',
    })

    component.fill({ name: 'Jane', age: 30 })

    assert.equal(component.name, 'Jane')
    assert.equal(component.age, 30)
    assert.equal(component.city, 'New York')
  })

  test('reset() with no args should reset all public properties to initial values', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      query = 'initial-search'
      count = 10
      tags = ['alpha', 'beta']
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-2',
      name: 'test-component',
    })

    component.query = 'modified-search'
    component.count = 99
    component.tags.push('gamma')

    component.reset()

    assert.equal(component.query, 'initial-search')
    assert.equal(component.count, 10)
    assert.deepEqual(component.tags, ['alpha', 'beta'])
  })

  test('reset() with specific properties should reset only those properties', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      query = ''
      page = 1
      filter = 'all'
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-3',
      name: 'test-component',
    })

    component.query = 'shoes'
    component.page = 5
    component.filter = 'active'

    // Test rest args and array support
    component.reset('query', 'page')

    assert.equal(component.query, '')
    assert.equal(component.page, 1)
    assert.equal(component.filter, 'active')

    component.filter = 'archived'
    component.reset(['filter'])
    assert.equal(component.filter, 'all')
  })

  test('resetExcept() should reset all properties except specified ones', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      query = ''
      page = 1
      filter = 'all'
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-4',
      name: 'test-component',
    })

    component.query = 'shoes'
    component.page = 5
    component.filter = 'active'

    component.resetExcept('query')

    assert.equal(component.query, 'shoes')
    assert.equal(component.page, 1)
    assert.equal(component.filter, 'all')
  })

  test('pull() should return current value and reset the property', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      query = 'default'
      tags = ['one']
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-5',
      name: 'test-component',
    })

    component.query = 'current-query'
    const pulled = component.pull('query')

    assert.equal(pulled, 'current-query')
    assert.equal(component.query, 'default')
  })

  test('only() and except() should filter component properties correctly', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      name = 'John'
      email = 'john@example.com'
      password = 'secret-password'
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-6',
      name: 'test-component',
    })

    assert.deepEqual(component.only('name', 'email'), {
      name: 'John',
      email: 'john@example.com',
    })

    assert.deepEqual(component.except('password'), {
      name: 'John',
      email: 'john@example.com',
    })
  })

  test('reset() and pull() handle uninitialized/optional class properties', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      name = 'initial-name'
      optionalProp?: string
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-7',
      name: 'test-component',
    })

    // 1. reset() with no args sets extra property to undefined
    component.optionalProp = 'dynamically-set'
    component.name = 'modified-name'
    component.reset()
    assert.equal(component.name, 'initial-name')
    assert.equal(component.optionalProp, undefined)

    // 2. reset() with specific uninitialized property name sets it to undefined
    component.optionalProp = 'set-again'
    component.reset('optionalProp')
    assert.equal(component.optionalProp, undefined)

    // 3. resetExcept() resets uninitialized property to undefined if not excluded
    component.optionalProp = 'for-reset-except'
    component.name = 'modified-name-again'
    component.resetExcept('name')
    assert.equal(component.name, 'modified-name-again')
    assert.equal(component.optionalProp, undefined)

    // 4. pull() on uninitialized property retrieves value and resets to undefined
    component.optionalProp = 'for-pull'
    const pulled = component.pull('optionalProp')
    assert.equal(pulled, 'for-pull')
    assert.equal(component.optionalProp, undefined)
  })

  test('cloneValue supports Object.create(null) objects', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class TestComponent extends Component {
      dict: Record<string, any> = Object.assign(Object.create(null), { a: 1, b: 2 })
    }

    const ctx = new HttpContextFactory().create()
    const component = new TestComponent({
      ctx,
      app,
      router,
      id: 'test-8',
      name: 'test-component',
    })

    component.dict.a = 99
    component.dict.c = 3

    component.reset()

    assert.equal(component.dict.a, 1)
    assert.equal(component.dict.b, 2)
    assert.equal(component.dict.c, undefined)
    assert.equal(Object.getPrototypeOf(component.dict), null)
  })
})
