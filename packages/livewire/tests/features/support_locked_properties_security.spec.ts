import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { compose } from '@poppinss/utils'
import vine from '@vinejs/vine'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../src/component.js'
import { Form } from '../../src/form.js'
import Livewire from '../../src/livewire.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'
import { form, locked, on, url, validate } from '../../src/decorators/index.js'
import { edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../../src/features/support_decorators/support_decorators.js'
import { SupportEvents } from '../../src/features/support_events/support_events.js'
import { SupportFileUploads } from '../../src/features/support_file_uploads/support_file_uploads.js'
import { SupportFormObjects } from '../../src/features/support_form_objects/support_form_objects.js'
import { WithPagination } from '../../src/features/support_pagination/with_pagination.js'
import { ArraySynth } from '../../src/synthesizers/array.js'
import { DateSynth } from '../../src/synthesizers/date.js'
import { FileUploadSynth } from '../../src/synthesizers/file_upload.js'
import { FormObjectSynth } from '../../src/synthesizers/form_object.js'
import { ModelSynth } from '../../src/synthesizers/model.js'
import { encodeTmpFilename } from '../../src/features/support_file_uploads/tmp_filename.js'
import { componentMeta } from '../../src/devtools/components.js'
import { setupApp } from '../helpers.js'

/**
 * `@locked()` holds whatever route a browser write takes to the property:
 * through a Form, an upload, a pagination action or a subclass.
 */

class OrderForm extends Form {
  title = 'initial'
  note = ''
  avatar: any = null
  gallery: any[] = []
  @locked() ownerId = 1
  @validate(() => vine.string())
  declare email: any
  // No initial value and no decorator: indistinguishable from an invented key
  declare undeclared: any
}

class OrderPage extends compose(Component, WithPagination) {
  @form()
  declare form: OrderForm

  @locked() companyId = 1
  @locked() attachment: any = null
  @locked() attachments: any[] = []
  photo: any = null
  profile: any = { avatar: null }
  joinedAt: any = new Date(0)
  invoicesPage = 1
  // Compile-time privacy only: still an own property at runtime
  protected internalNote = 'server'

  getListeners() {
    return { 'filters-changed': 'resetPage' }
  }

  async render() {
    return this.view.renderRaw('<div>{{ companyId }}</div>')
  }
}

on('attribute-reset')(OrderPage.prototype, 'resetPage')

class SuperOverridePage extends compose(Component, WithPagination) {
  getListeners() {
    return { 'both-listeners': 'nextPage' }
  }

  nextPage(pageName?: string) {
    super.nextPage(pageName)
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}
on('both-listeners')(SuperOverridePage.prototype, 'gotoPage')

class OwnOverridePage extends compose(Component, WithPagination) {
  seen = ''

  nextPage(pageName: string = '') {
    this.seen = pageName
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class LazyPagerPage extends compose(Component, WithPagination) {
  declare usersPage: number
  ordersPage: number | null = null

  async mount() {
    const query = { paginate: async () => ({}) }
    await this.paginate(query, 10, 'usersPage')
    await this.paginate(query, 10, 'ordersPage')
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class BasePage extends Component {
  @locked() companyId = 1
  name = 'a'
  async render() {
    return this.view.renderRaw('<div></div>')
  }
}
class ChildPage extends BasePage {
  @locked() other = 1
}
class PlainChildPage extends BasePage {}

class HookedPage extends compose(Component, WithPagination) {
  quantity = 1
  invoicesPage = 1
  log: string[] = []

  getListeners() {
    return { advance: 'nextPage' }
  }

  updatingQuantity() {
    throw new Error('quantity is server controlled')
  }

  updatingPage(value: number) {
    this.log.push(`updating:${this.page}>${value}`)
  }

  updatedPage(value: number) {
    this.log.push(`updated:${value}`)
  }

  updatedInvoicesPage(value: number) {
    this.log.push(`invoices:${value}`)
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class HookedOverridePage extends HookedPage {
  nextPage(pageName?: string) {
    super.nextPage(pageName)
  }

  gotoPage(page: number, pageName?: string) {
    super.gotoPage(page, pageName)
    throw new Error('failed half-way')
  }

  exception(error: Error, stopPropagation: () => void) {
    if (error.message === 'failed half-way') stopPropagation()
  }
}

class ResettingPage extends compose(Component, WithPagination) {
  invoicesPage = 1
  quantity = 1
  search = ''

  updated(property: string) {
    this.resetPage()
    if (property === 'quantity') throw new Error('quantity is server controlled')
  }

  exception(_error: Error, stopPropagation: () => void) {
    stopPropagation()
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class StrictResettingPage extends ResettingPage {
  exception() {}
}

class SelfResettingPage extends compose(Component, WithPagination) {
  updatedPage() {
    this.resetPage()
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class LockedSuperPage extends compose(Component, WithPagination) {
  @locked()
  declare page: number

  nextPage() {
    super.nextPage()
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class UnsetPage extends compose(Component, WithPagination) {
  @url()
  declare quantity: number

  updatingQuantity() {
    throw new Error('quantity is server controlled')
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

class IgnoringOverridePage extends compose(Component, WithPagination) {
  nextPage(_pageName?: string) {
    this.page++
  }

  async render() {
    return this.view.renderRaw('<div></div>')
  }
}

const TMP = encodeTmpFilename('a.png')
const call = (method: string, ...params: any[]) => ({ method, params, metadata: {} })

async function boot(cleanup: (fn: () => any) => void, name = 'order') {
  const { app } = await setupApp()
  const features = [...Livewire.FEATURES]
  const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
  cleanup(async () => {
    Livewire.FEATURES = features
    Livewire.PROPERTY_SYNTHESIZERS = synths
    await app.terminate()
  })

  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators, SupportEvents, SupportFormObjects, SupportFileUploads]
  Livewire.PROPERTY_SYNTHESIZERS = [
    ModelSynth,
    FileUploadSynth,
    ArraySynth,
    DateSynth,
    FormObjectSynth,
  ]

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('order', OrderPage)
  livewire.component('super-override', SuperOverridePage)
  livewire.component('own-override', OwnOverridePage)
  livewire.component('lazy-pager', LazyPagerPage)
  livewire.component('hooked', HookedPage)
  livewire.component('hooked-override', HookedOverridePage)
  livewire.component('resetting', ResettingPage)
  livewire.component('strict-resetting', StrictResettingPage)
  livewire.component('self-resetting', SelfResettingPage)
  livewire.component('locked-super', LockedSuperPage)
  livewire.component('unset', UnsetPage)
  livewire.component('ignoring', IgnoringOverridePage)
  livewire.component('child', ChildPage)
  livewire.component('plain-child', PlainChildPage)

  const html = (await livewire.mount(ctx, name))!
  let snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))

  // Each call continues from the last signed snapshot, as the browser does.
  // The payload goes through JSON because that is how a request arrives.
  return async (updates: Record<string, any>, calls: any[] = []) => {
    const [next, effects] = await livewire.update(
      ctx,
      structuredClone(snapshot),
      JSON.parse(JSON.stringify(updates)),
      JSON.parse(JSON.stringify(calls))
    )
    snapshot = JSON.parse(JSON.stringify(next))
    return { data: snapshot.data, form: snapshot.data.form?.[0], effects: effects as any }
  }
}

type Payload = [updates: Record<string, any>, calls: any[]]
const wholeForm: Array<{ label: string; send: (value: any) => Payload }> = [
  { label: 'updates', send: (value) => [{ form: value }, []] },
  { label: '$set', send: (value) => [{}, [call('$set', 'form', value)]] },
  { label: '$sync', send: (value) => [{}, [call('$sync', 'form', value)]] },
]

test.group('@locked | whole form', () => {
  test('{label} cannot reach a locked component property')
    .with(wholeForm)
    .run(async ({ assert, cleanup }, { send }) => {
      const update = await boot(cleanup)
      const { data, form: fields } = await update(...send({ title: 'new', companyId: 99 }))

      assert.equal(data.companyId, 1)
      assert.equal(fields.title, 'new')
      assert.notProperty(fields, 'companyId')
    })

  test('{label} cannot reach any other component property')
    .with(wholeForm)
    .run(async ({ assert, cleanup }, { send }) => {
      const update = await boot(cleanup)
      const { data, form: fields } = await update(
        ...send({ title: 'new', internalNote: 'client', viewPath: 'x', bindings: 1, invented: 1 })
      )

      assert.equal(data.internalNote, 'server')
      assert.notProperty(data, 'viewPath')
      assert.notProperty(data, 'bindings')
      assert.notProperty(data, 'invented')
      assert.notProperty(fields, 'invented')
      assert.equal(fields.title, 'new')
    })

  test('{label} ignores a prototype key')
    .with(wholeForm)
    .run(async ({ assert, cleanup }, { send }) => {
      const update = await boot(cleanup)
      const { form: fields } = await update(
        ...send({ title: 'new', ['__proto__']: { polluted: 1 } })
      )

      assert.sameMembers(Object.keys(fields), ['title', 'note', 'avatar', 'gallery', 'ownerId'])
      assert.equal(fields.title, 'new')
      assert.isUndefined(({} as any).polluted)
    })

  test('{label} still updates the fields of the form')
    .with(wholeForm)
    .run(async ({ assert, cleanup }, { send }) => {
      const update = await boot(cleanup)
      const { data, form: fields } = await update(
        ...send({ title: 'new', note: 'n', email: 'a@b.c' })
      )

      assert.containsSubset(fields, {
        title: 'new',
        note: 'n',
        email: 'a@b.c',
      })
      assert.notProperty(data, 'email')
    })

  test('{label} ignores a form field without initial value or @validate')
    .with(wholeForm)
    .run(async ({ assert, cleanup }, { send }) => {
      const update = await boot(cleanup)
      const { data, form: fields } = await update(...send({ title: 'new', undeclared: 1 }))

      assert.notProperty(data, 'undeclared')
      assert.notProperty(fields, 'undeclared')
      assert.equal(fields.title, 'new')
    })

  test('{label} leaves a locked form field as it was')
    .with(wholeForm)
    .run(async ({ assert, cleanup }, { send }) => {
      const update = await boot(cleanup)
      const { form: fields } = await update(...send({ title: 'new', ownerId: 99 }))

      assert.equal(fields.ownerId, 1)
      assert.equal(fields.title, 'new')
    })
})

test.group('@locked | form paths', () => {
  test('{path} does not leave the form')
    .with([
      { path: 'form.component.companyId' },
      { path: 'form.companyId' },
      { path: 'form.ctx.companyId' },
      { path: 'form.app.companyId' },
      { path: 'form.propertyName' },
    ])
    .run(async ({ assert, cleanup }, { path }) => {
      const update = await boot(cleanup)
      const { data, form: fields } = await update({ [path]: 99 })

      assert.equal(data.companyId, 1)
      assert.sameMembers(Object.keys(fields), ['title', 'note', 'avatar', 'gallery', 'ownerId'])
    })

  test('a locked form field refuses {path}')
    .with([{ path: 'form.ownerId' }, { path: 'form.ownerId.nested' }])
    .run(async ({ assert, cleanup }, { path }) => {
      const update = await boot(cleanup)
      await assert.rejects(() => update({ [path]: 99 }), /locked/i)
    })
})

test.group('@locked | uploads', () => {
  test('{method} refuses {name}')
    .with(
      ['_finishUpload', '_removeUpload'].flatMap((method) =>
        [
          'attachment',
          'attachments',
          'companyId',
          'companyId.nested',
          ['companyId'],
          'form',
          'viewPath',
          'bindings',
          'render',
          '__id',
          'form.ownerId',
        ].map((name) => ({ method, name }))
      )
    )
    .run(async ({ assert, cleanup }, { method, name }) => {
      const update = await boot(cleanup)
      const args = method === '_finishUpload' ? [name, [TMP], false, false] : [name, TMP]
      await assert.rejects(
        () => update({}, [call(method, ...args)]),
        /locked property|cannot be updated from the browser/
      )
    })

  test('an ordinary property still takes and drops an upload', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const added = await update({}, [call('_finishUpload', 'photo', [TMP], false, false)])
    assert.include(JSON.stringify(added.data.photo), TMP)

    const removed = await update({}, [call('_removeUpload', 'photo', TMP)])
    assert.isNull(removed.data.photo)
  })
})

test.group('uploads | nested targets', () => {
  test('{name} takes, keeps and drops an upload')
    .with([
      { name: 'form.avatar', read: (data: any) => data.form[0].avatar },
      { name: 'profile.avatar', read: (data: any) => data.profile.avatar },
    ])
    .run(async ({ assert, cleanup }, { name, read }) => {
      const update = await boot(cleanup)

      const added = await update({}, [call('_finishUpload', name, [TMP], false, false)])
      assert.include(JSON.stringify(read(added.data)), TMP)
      assert.notInclude(Object.keys(added.data), name)

      const kept = await update({ 'form.title': 'later' })
      assert.include(JSON.stringify(read(kept.data)), TMP)

      const removed = await update({}, [call('_removeUpload', name, TMP)])
      assert.isNull(read(removed.data))
    })

  test('a form field takes several files', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)
    const other = encodeTmpFilename('b.png')

    await update({}, [call('_finishUpload', 'form.gallery', [TMP], true, false)])
    const both = await update({}, [call('_finishUpload', 'form.gallery', [other], true, true)])
    assert.include(JSON.stringify(both.form.gallery), TMP)
    assert.include(JSON.stringify(both.form.gallery), other)

    const one = await update({}, [call('_removeUpload', 'form.gallery', TMP)])
    assert.notInclude(JSON.stringify(one.form.gallery), TMP)
    assert.include(JSON.stringify(one.form.gallery), other)
  })

  test('refuses to upload to {name}')
    .with(
      ['form.companyId', 'form.undeclared', 'form.component.x', 'form.ctx.x', 'joinedAt.x'].map(
        (name) => ({ name })
      )
    )
    .run(async ({ assert, cleanup }, { name }) => {
      const update = await boot(cleanup)
      for (const args of [
        ['_finishUpload', name, [TMP], false, false],
        ['_removeUpload', name, TMP],
      ] as Array<[string, ...any[]]>) {
        await assert.rejects(() => update({}, [call(...args)]), /cannot upload to/)
      }
    })
})

test.group('@locked | pagination', () => {
  test('{method} refuses {name}')
    .with(
      ['setPage', 'gotoPage', 'nextPage', 'previousPage', 'resetPage'].flatMap((method) =>
        ['companyId', ['companyId'], 'form', 'viewPath'].map((name) => ({ method, name }))
      )
    )
    .run(async ({ assert, cleanup }, { method, name }) => {
      const update = await boot(cleanup)
      const args = ['setPage', 'gotoPage'].includes(method) ? [99, name] : [name]
      await assert.rejects(
        () => update({}, [call(method, ...args)]),
        /locked property|cannot be updated from the browser/
      )
    })

  test('an event listener cannot be used to name the property', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)
    await update({ page: 5 })
    await assert.rejects(
      () => update({}, [call('__dispatch', 'filters-changed', 'companyId')]),
      /locked property/
    )

    const { data } = await update({}, [call('__dispatch', 'filters-changed')])
    assert.equal(data.page, 1)
  })

  test('{event} takes a payload that is not a string as `page`: {payload}')
    .with(
      ['filters-changed', 'attribute-reset'].flatMap((event) =>
        [[], [1], 42, true].map((payload) => ({ event, payload }))
      )
    )
    .run(async ({ assert, cleanup }, { event, payload }) => {
      const update = await boot(cleanup)
      await update({ page: 5 })
      const { data } = await update({}, [call('__dispatch', event, payload)])
      assert.equal(data.page, 1)
    })

  test('{event} refuses an undeclared string payload')
    .with([{ event: 'filters-changed' }, { event: 'attribute-reset' }])
    .run(async ({ assert, cleanup }, { event }) => {
      const update = await boot(cleanup)
      await assert.rejects(
        () => update({}, [call('__dispatch', event, 'inventado')]),
        /cannot be updated/
      )
    })

  test('an override calling super refuses an undeclared property', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'super-override')
    await assert.rejects(() => update({}, [call('nextPage', 'inventado')]), /cannot be updated/)
    const { data } = await update({}, [call('nextPage')])
    assert.equal(data.page, 2)
    assert.notProperty(data, 'inventado')
  })

  test('a second listener does not lift the refusal', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'super-override')
    await assert.rejects(
      () => update({}, [call('__dispatch', 'both-listeners', 'inventado')]),
      /cannot be updated/
    )
  })

  test('an override without super keeps its own meaning', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'own-override')
    const { data } = await update({}, [call('nextPage', 'inventado')])
    assert.equal(data.seen, 'inventado')
  })

  test('a paginator without initial value can be navigated: {name}')
    .with([{ name: 'usersPage' }, { name: 'ordersPage' }])
    .run(async ({ assert, cleanup }, { name }) => {
      const update = await boot(cleanup, 'lazy-pager')
      const { data } = await update({}, [call('nextPage', name)])
      assert.equal(data[name], 2)
    })

  test('ordinary page properties still work', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)
    const { data } = await update({}, [call('gotoPage', 4, 'invoicesPage'), call('nextPage')])
    assert.equal(data.invoicesPage, 4)
    assert.equal(data.page, 2)
  })

  test('refuses to page an undeclared property: {name}')
    .with([{ name: 'inventado' }, { name: 'joinedAt' }, { name: 'a.b' }, { name: ['page'] }])
    .run(async ({ assert, cleanup }, { name }) => {
      const update = await boot(cleanup)
      for (const method of ['setPage', 'gotoPage', 'nextPage', 'previousPage', 'resetPage']) {
        const args = ['setPage', 'gotoPage'].includes(method) ? [2, name] : [name]
        await assert.rejects(() => update({}, [call(method, ...args)]), /cannot be updated/)
      }
      const { data } = await update({})
      assert.notProperty(data, 'inventado')
      assert.notProperty(data, 'a')
    })

  test('an event payload object resets `page`', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)
    await update({ page: 5 })
    const { data } = await update({}, [call('__dispatch', 'filters-changed', {})])
    assert.equal(data.page, 1)
    assert.notProperty(data, '[object Object]')
  })

  test('an invalid page from the client counts as page 1: {value}')
    .with([{ value: 'abc' }, { value: -1 }, { value: 1.5 }, { value: {} }, { value: '3' }])
    .run(async ({ assert, cleanup }, { value }) => {
      const update = await boot(cleanup)
      const { data } = await update({ page: value }, [call('nextPage')])
      assert.strictEqual(data.page, value === '3' ? 4 : 2)
    })
})

test.group('pagination from the browser | update hooks', () => {
  test('a throwing updating* hook keeps the value: {name}')
    .with([{ name: 'hooked' }, { name: 'hooked-override' }])
    .run(async ({ assert, cleanup }, { name }) => {
      const update = await boot(cleanup, name)
      await assert.rejects(
        () => update({}, [call('setPage', 999, 'quantity')]),
        /server controlled/
      )
      const { data } = await update({})
      assert.equal(data.quantity, 1)
    })

  test('a handled failure after writing leaves the value alone', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'hooked-override')
    const { data } = await update({}, [call('gotoPage', 999, 'quantity')])
    assert.equal(data.quantity, 1)
  })

  test('fires the page hooks once: {label}')
    .with([
      { label: 'action', name: 'hooked', send: call('nextPage') },
      { label: 'override', name: 'hooked-override', send: call('nextPage') },
      { label: 'listener', name: 'hooked', send: call('__dispatch', 'advance') },
    ])
    .run(async ({ assert, cleanup }, { name, send }) => {
      const update = await boot(cleanup, name)
      const { data } = await update({}, [send])
      assert.equal(data.page, 2)
      assert.deepEqual(data.log, ['updating:1>2', 'updated:2'])
    })

  test('a named paginator fires its own hook', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'hooked')
    const { data } = await update({}, [call('nextPage', 'invoicesPage')])
    assert.equal(data.invoicesPage, 2)
    assert.deepEqual(data.log, ['invoices:2'])
  })
})

test.group('pagination from the browser | hooks that reset the page', () => {
  test('a generic updated() does not undo {method}')
    .with([
      { method: 'nextPage', send: call('nextPage'), page: 2 },
      { method: 'setPage', send: call('setPage', 4), page: 4 },
    ])
    .run(async ({ assert, cleanup }, { send, page }) => {
      const update = await boot(cleanup, 'resetting')
      const { data } = await update({}, [send])
      assert.equal(data.page, page)
    })

  test('a named paginator does not reset page, another property does', async ({
    assert,
    cleanup,
  }) => {
    const update = await boot(cleanup, 'resetting')
    await update({}, [call('setPage', 4)])
    const paged = await update({}, [call('nextPage', 'invoicesPage')])
    assert.equal(paged.data.page, 4)
    assert.equal(paged.data.invoicesPage, 2)
    const searched = await update({}, [call('$set', 'search', 'a')])
    assert.equal(searched.data.page, 1)
  })

  test('the mark is gone after a handled failure', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'resetting')
    await update({}, [call('setPage', 4)])
    const { data } = await update({}, [call('setPage', 9, 'quantity'), call('resetPage')])
    assert.equal(data.page, 1)
  })

  test('a throwing generic updated() still applies to setPage', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'strict-resetting')
    await assert.rejects(() => update({}, [call('setPage', 9, 'quantity')]), /server controlled/)
  })

  test('updatedPage() may still reset the page', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'self-resetting')
    const { data } = await update({}, [call('nextPage')])
    assert.equal(data.page, 1)
  })

  test('an override may move a locked page', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'locked-super')
    const { data } = await update({}, [call('nextPage')])
    assert.equal(data.page, 2)
  })

  test('a paginator without a value yet runs its hooks', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, 'unset')
    await assert.rejects(() => update({}, [call('setPage', 999, 'quantity')]), /server controlled/)
    const { data } = await update({})
    assert.isUndefined(data.quantity)
  })

  test('an own override ignoring an unknown name creates no property', async ({
    assert,
    cleanup,
  }) => {
    const update = await boot(cleanup, 'ignoring')
    const { data } = await update({}, [call('nextPage', 'inventado')])
    assert.equal(data.page, 2)
    assert.notProperty(data, 'inventado')
    // Framework plumbing stays refused before the override runs
    await assert.rejects(
      () => update({}, [call('nextPage', 'viewPath')]),
      /cannot be updated from the browser/
    )
  })
})

test.group('@locked | inheritance', () => {
  test('{name} keeps the locks of its parent class')
    .with([{ name: 'child' }, { name: 'plain-child' }])
    .run(async ({ assert, cleanup }, { name }) => {
      const update = await boot(cleanup, name)
      await assert.rejects(() => update({ companyId: 99 }), /locked/i)

      const Ctor = name === 'child' ? ChildPage : PlainChildPage
      const meta = await componentMeta(
        { resolveComponent: async () => Ctor, componentSource: () => null },
        '/',
        name
      )
      assert.include(meta.locked, 'companyId')

      const { data } = await update({ name: 'b' })
      assert.equal(data.name, 'b')
    })
})
