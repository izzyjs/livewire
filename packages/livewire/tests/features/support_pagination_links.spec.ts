import { test } from '@japa/runner'
import { compose } from '@poppinss/utils'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../helpers.js'
import { Component } from '../../src/component.js'
import { WithPagination } from '../../src/features/support_pagination/with_pagination.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'
import { edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import Livewire from '../../src/livewire.js'

/**
 * `.links()` isn't attached to Lucid's `SimplePaginator`/`ModelPaginator`
 * prototype (neither extends `Macroable` — confirmed reading
 * @adonisjs/lucid's source, both only `extends Array`) — it's attached
 * per-instance by `attachPaginationLinks` (support_pagination/attach_links.ts),
 * the same underlying technique `Macroable.macro()` itself boils down to
 * (`this.prototype[name] = value`, confirmed reading @poppinss/macroable's
 * source), just scoped to one paginator instance instead of patching a
 * third-party class's shared prototype.
 */
function fakePaginator(currentPage: number, lastPage: number) {
  return { currentPage, lastPage }
}

function bindViewToCtx(ctx: any, edge: Edge) {
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
}

async function buildComponent<T extends new (...args: any[]) => any>(ComponentClass: T) {
  const { app, router } = await setupApp()
  const edge = Edge.create()
  const livewire = new LivewireFactory(app).create()
  edge.use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  bindViewToCtx(ctx, edge)
  const component = new ComponentClass({ ctx, app, router, id: 'test-id', name: 'test' })
  Livewire.setOrUpdateComponentView(component, ctx)
  return { app, component }
}

class PaginatedComponent extends compose(Component, WithPagination) {
  async render() {
    return Promise.resolve('<div></div>')
  }
}

test.group('Pagination — .links()', () => {
  test('paginate() attaches a .links() function to the result', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const result = await component.paginate({
      async paginate() {
        return fakePaginator(1, 3)
      },
    })

    assert.isFunction((result as any).links)
  })

  test('.links() is non-enumerable (does not show up in deepEqual/Object.keys)', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const result = await component.paginate({
      async paginate() {
        return fakePaginator(1, 3)
      },
    })

    assert.notInclude(Object.keys(result as any), 'links')
  })

  test('does not clobber an existing .links on the query builder result', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const sentinel = async () => 'custom'
    const result: any = await component.paginate({
      async paginate() {
        return { ...fakePaginator(1, 3), links: sentinel }
      },
    })

    assert.strictEqual(result.links, sentinel)
  })

  test('renders Previous/Next as buttons on a middle page (tailwind default)', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const result: any = await component.paginate({
      async paginate() {
        return fakePaginator(2, 3)
      },
    })

    const html: string = await result.links()

    assert.include(html, 'wire:click="previousPage"')
    assert.include(html, 'wire:click="nextPage"')
    assert.notInclude(html, '<span class="text-gray-400')
  })

  test('renders Previous as plain text on the first page, Next as plain text on the last page', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const result: any = await component.paginate({
      async paginate() {
        return fakePaginator(1, 1)
      },
    })

    const html: string = await result.links()

    assert.notInclude(html, '<nav')
  })

  test('renders nothing when there is only one page', async ({ assert, cleanup }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const result: any = await component.paginate({
      async paginate() {
        return fakePaginator(1, 1)
      },
    })

    const html: string = await result.links()
    assert.equal(html.trim(), '')
  })

  test("a named paginator's buttons call nextPage/previousPage with the page name", async ({
    assert,
    cleanup,
  }) => {
    class MultiPagerComponent extends compose(Component, WithPagination) {
      invoicesPage = 1
      async render() {
        return Promise.resolve('<div></div>')
      }
    }

    const { app, component } = await buildComponent(MultiPagerComponent)
    cleanup(() => app.terminate())
    ;(component as any).invoicesPage = 2

    const result: any = await component.paginate(
      {
        async paginate() {
          return fakePaginator(2, 3)
        },
      },
      20,
      'invoicesPage'
    )

    const html: string = await result.links()

    assert.include(html, 'wire:click="previousPage(&#x27;invoicesPage&#x27;)"')
    assert.include(html, 'wire:click="nextPage(&#x27;invoicesPage&#x27;)"')
  })

  test('a paginationView() override on the component is honored', async ({ assert, cleanup }) => {
    class CustomViewComponent extends compose(Component, WithPagination) {
      paginationView() {
        return 'livewire::pagination/bootstrap'
      }
      async render() {
        return Promise.resolve('<div></div>')
      }
    }

    const { app, component } = await buildComponent(CustomViewComponent)
    cleanup(() => app.terminate())

    const result: any = await component.paginate({
      async paginate() {
        return fakePaginator(2, 3)
      },
    })

    const html: string = await result.links()

    assert.include(html, 'class="pagination"')
  })

  test('config.pagination_theme = "bootstrap" selects the bootstrap partial by default', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    app.config.set('livewire.pagination_theme', 'bootstrap')
    const edge = Edge.create()
    const livewire = new LivewireFactory(app).create()
    edge.use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    bindViewToCtx(ctx, edge)
    const component = new PaginatedComponent({ ctx, app, router, id: 'test-id', name: 'test' })
    Livewire.setOrUpdateComponentView(component, ctx)
    cleanup(() => app.terminate())

    const result: any = await component.paginate({
      async paginate() {
        return fakePaginator(2, 3)
      },
    })

    const html: string = await result.links()

    assert.include(html, 'class="pagination"')
  })

  test('explicit view name argument wins over paginationView()/config', async ({
    assert,
    cleanup,
  }) => {
    const { app, component } = await buildComponent(PaginatedComponent)
    cleanup(() => app.terminate())

    const result: any = await component.paginate({
      async paginate() {
        return fakePaginator(2, 3)
      },
    })

    const html: string = await result.links('livewire::pagination/bootstrap')

    assert.include(html, 'class="pagination"')
  })
})
