import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from './helpers.js'
import { Component } from '../src/component.js'
import { lazy, url } from '../src/decorators/index.js'
import Lazy from '../src/features/support_lazy_loading/lazy.js'
import Url from '../src/features/support_query_string/url.js'

function findDecorator<T>(component: Component, Ctor: new (...args: any[]) => T): T {
  const found = component.getDecorators().find((d) => d instanceof Ctor) as T | undefined
  if (!found) throw new Error(`No ${Ctor.name} decorator found on component`)
  return found
}

test.group('@lazy() decorator sugar', () => {
  test('with no arguments defaults to isolate=true, bundle unset (regression)', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    @lazy()
    class NoArgsComponent extends Component {
      async render() {
        return '<div></div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new NoArgsComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = findDecorator(component, Lazy)
    assert.isTrue(decorator.isolate)
    assert.isUndefined(decorator.bundle)
  })

  test('with only isolate positional argument still works (regression)', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    @lazy(false)
    class IsolateOnlyComponent extends Component {
      async render() {
        return '<div></div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new IsolateOnlyComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = findDecorator(component, Lazy)
    assert.isFalse(decorator.isolate)
    assert.isUndefined(decorator.bundle)
  })

  test('second options argument exposes bundle mode', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    @lazy(true, { bundle: true })
    class BundleComponent extends Component {
      async render() {
        return '<div></div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new BundleComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = findDecorator(component, Lazy)
    assert.isTrue(decorator.isolate)
    assert.isTrue(decorator.bundle)
  })
})

test.group('@url() decorator sugar', () => {
  test('with no arguments defaults to as=null and the Url class defaults (regression)', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class NoArgsComponent extends Component {
      @url()
      declare page: number

      async render() {
        return '<div></div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new NoArgsComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = findDecorator(component, Url)
    assert.equal(decorator.name, 'page')
    assert.isNull(decorator.as)
    assert.isFalse(decorator.history)
    assert.isFalse(decorator.keep)
    assert.isNull(decorator.except)
    assert.isNull(decorator.nullable)
  })

  test('with only the as positional argument still works (regression)', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class AsOnlyComponent extends Component {
      @url('p')
      declare page: number

      async render() {
        return '<div></div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new AsOnlyComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = findDecorator(component, Url)
    assert.equal(decorator.as, 'p')
    assert.isFalse(decorator.history)
  })

  test('second options argument exposes history/keep/except/nullable', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class FullOptionsComponent extends Component {
      @url('q', { history: true, keep: true, except: ['all'], nullable: true })
      declare search: string

      async render() {
        return '<div></div>'
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new FullOptionsComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const decorator = findDecorator(component, Url)
    assert.equal(decorator.name, 'search')
    assert.equal(decorator.as, 'q')
    assert.isTrue(decorator.history)
    assert.isTrue(decorator.keep)
    assert.deepEqual(decorator.except, ['all'])
    assert.isTrue(decorator.nullable)
  })
})
