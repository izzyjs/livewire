import { test } from '@japa/runner'
import { compose } from '@poppinss/utils'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../helpers.js'
import { Component } from '../../src/component.js'
import { WithPagination } from '../../src/features/support_pagination/with_pagination.js'
import { url } from '../../src/decorators/index.js'

class PaginatedComponent extends compose(Component, WithPagination) {
  async render() {
    return Promise.resolve('<div>Pagination Test</div>')
  }
}

async function buildComponent() {
  const { app, router } = await setupApp()
  const ctx = new HttpContextFactory().create()
  const component = new PaginatedComponent({ ctx, app, router, id: 'test-id', name: 'test' })
  return { app, component }
}

test.group('WithPagination (opt-in trait)', () => {
  test('is not present on a plain Component (opt-in only)', async ({ assert, cleanup }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class PlainComponent extends Component {
      async render() {
        return Promise.resolve('<div></div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const plain = new PlainComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    assert.isUndefined((plain as any).nextPage)
    assert.isUndefined((plain as any).page)
  })

  test('declares page = 1 with zero extra setup', async ({ assert, cleanup }) => {
    const { app } = await buildComponent()
    cleanup(() => app.terminate())
    const { component } = await buildComponent()

    assert.equal(component.page, 1)
  })

  test('nextPage() increments the page property', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    component.nextPage()
    assert.equal(component.page, 2)
  })

  test('previousPage() decrements the page property, floored at 1', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    component.page = 3
    component.previousPage()
    assert.equal(component.page, 2)

    component.page = 1
    component.previousPage()
    assert.equal(component.page, 1)
  })

  test('setPage() jumps directly to a page, floored at 1', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    component.setPage(7)
    assert.equal(component.page, 7)

    component.setPage(-3)
    assert.equal(component.page, 1)
  })

  test('gotoPage() is an alias of setPage()', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    component.gotoPage(7)
    assert.equal(component.page, 7)

    component.gotoPage(-3)
    assert.equal(component.page, 1)
  })

  test('resetPage() sets the page property back to 1', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    component.page = 9
    component.resetPage()
    assert.equal(component.page, 1)
  })

  test('a second paginator in the same component uses a distinct pageName', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class MultiPagerComponent extends compose(Component, WithPagination) {
      invoicesPage = 1

      async render() {
        return Promise.resolve('<div></div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new MultiPagerComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    component.nextPage()
    component.setPage(5, 'invoicesPage')

    assert.equal(component.page, 2)
    assert.equal(component.invoicesPage, 5)
  })

  test('paginate() calls the query builder with the current page and given perPage', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    component.page = 3
    let calledWith: [number, number] | null = null
    const fakeQueryBuilder = {
      async paginate(page: number, perPage: number) {
        calledWith = [page, perPage]
        return { data: ['row1', 'row2'] }
      },
    }

    const result = await component.paginate(fakeQueryBuilder, 15)

    assert.deepEqual(calledWith, [3, 15])
    assert.deepEqual(result, { data: ['row1', 'row2'] })
  })

  test('paginate() never passes an invalid page to the query builder', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    for (const value of ['abc', -1, 0, 1.5, Number.NaN, Infinity, {}, null]) {
      component.page = value as any
      let received: unknown
      await component.paginate({
        async paginate(page: number) {
          received = page
          return {}
        },
      })
      assert.strictEqual(received, 1)

      component.setPage(value as any)
      assert.strictEqual(component.page, 1)
    }
  })

  test('paginate() defaults perPage to 20 when omitted', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent()
    cleanup(() => app.terminate())

    let receivedPerPage: number | null = null
    const fakeQueryBuilder = {
      async paginate(_page: number, perPage: number) {
        receivedPerPage = perPage
        return {}
      },
    }

    await component.paginate(fakeQueryBuilder)

    assert.equal(receivedPerPage, 20)
  })

  test('@url() can be layered on top of the mixin-provided page property for URL sync', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())

    class UrlSyncedComponent extends compose(Component, WithPagination) {
      @url()
      declare page: number

      async render() {
        return Promise.resolve('<div></div>')
      }
    }

    const ctx = new HttpContextFactory().create()
    const component = new UrlSyncedComponent({ ctx, app, router, id: 'test-id', name: 'test' })

    const UrlModule = await import('../../src/features/support_query_string/url.js')
    const Url = UrlModule.default
    const decorator = component.getDecorators().find((d) => d instanceof Url) as
      | InstanceType<typeof Url>
      | undefined

    assert.isDefined(decorator, 'expected a Url decorator to be registered for "page"')
    assert.equal(decorator!.name, 'page')
  })
})
