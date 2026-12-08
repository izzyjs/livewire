import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { SessionMiddlewareFactory } from '@adonisjs/session/factories'
import { Component } from '../../../src/component.js'
import Session from '../../../src/features/support_session/session.js'
import { session } from '../../../src/decorators/index.ts'
import { setupApp } from '../../helpers.js'

class SessionTestComponent extends Component {
  @session()
  declare sortBy: string

  @session('search-{authorId}')
  declare query: string

  declare authorId: number

  async render() {
    return '<div>Session Test</div>'
  }
}

async function makeSessionCtx() {
  const { app, router } = await setupApp()
  const ctx = new HttpContextFactory().create()
  const sessionMiddleware = await new SessionMiddlewareFactory().create()
  await sessionMiddleware.handle(ctx, async () => {})
  return { app, router, ctx }
}

test.group('Session Decorator', () => {
  test('mount hydrates the property from an existing session value', async ({
    assert,
    cleanup,
  }) => {
    const { app, router, ctx } = await makeSessionCtx()
    cleanup(() => app.terminate())

    ctx.session.put('test.sortBy', 'price')

    const component = new SessionTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const decorator = new Session('sortBy')
    decorator.__boot(component)

    await decorator.mount()

    assert.equal(component.sortBy, 'price')
  })

  test('mount leaves the property alone when nothing is stored yet', async ({
    assert,
    cleanup,
  }) => {
    const { app, router, ctx } = await makeSessionCtx()
    cleanup(() => app.terminate())

    const component = new SessionTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    component.sortBy = 'default'
    const decorator = new Session('sortBy')
    decorator.__boot(component)

    await decorator.mount()

    assert.equal(component.sortBy, 'default')
  })

  test('update writes the new value into the session under the default key', async ({
    assert,
    cleanup,
  }) => {
    const { app, router, ctx } = await makeSessionCtx()
    cleanup(() => app.terminate())

    const component = new SessionTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const decorator = new Session('sortBy')
    decorator.__boot(component)

    await decorator.update('sortBy', 'sortBy', 'name')

    assert.equal(ctx.session.get('test.sortBy'), 'name')
  })

  test('update ignores unrelated property changes', async ({ assert, cleanup }) => {
    const { app, router, ctx } = await makeSessionCtx()
    cleanup(() => app.terminate())

    const component = new SessionTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const decorator = new Session('sortBy')
    decorator.__boot(component)

    await decorator.update('somethingElse', 'somethingElse', 'value')

    assert.isFalse(ctx.session.has('test.sortBy'))
  })

  test('a custom key with a {placeholder} resolves against the component properties', async ({
    assert,
    cleanup,
  }) => {
    const { app, router, ctx } = await makeSessionCtx()
    cleanup(() => app.terminate())

    const component = new SessionTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    component.authorId = 42
    const decorator = new Session('query', 'search-{authorId}')
    decorator.__boot(component)

    await decorator.update('query', 'query', 'adonis')

    assert.equal(ctx.session.get('search-42'), 'adonis')
  })

  test('@session() decorator registers on the component', async ({ assert, cleanup }) => {
    const { app, router, ctx } = await makeSessionCtx()
    cleanup(() => app.terminate())

    const component = new SessionTestComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    const decorators = component.getDecorators()
    assert.isTrue(decorators.some((d) => d instanceof Session && d.name === 'sortBy'))
    assert.isTrue(
      decorators.some(
        (d) => d instanceof Session && d.name === 'query' && d.key === 'search-{authorId}'
      )
    )
  })
})
