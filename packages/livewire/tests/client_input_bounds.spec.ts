import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import vine, { SimpleMessagesProvider } from '@vinejs/vine'
import { Component } from '../src/component.js'
import Livewire from '../src/livewire.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { edgePluginLivewire } from '../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../src/features/support_decorators/support_decorators.js'
import { SupportValidation } from '../src/features/support_validation/support_validation.js'
import { setupApp } from './helpers.js'

class Refused extends Error {}

class Target extends Component {
  name = 'Ada'
  flag = false
  items = ['a', 'b', 'c']
  profile: Record<string, any> = { city: 'Lisbon' }
  empty: any = null
  caught = ''
  after = 0

  fail() {
    throw new Refused('taken')
  }

  crash() {
    throw new Error('boom')
  }

  bump() {
    this.after++
  }

  async save() {
    await this.validateUsing(vine.object({ name: vine.string().minLength(10) }))
  }

  async exception(error: unknown, stopPropagation: () => void) {
    if (!(error instanceof Refused)) return
    this.caught = error.message
    stopPropagation()
  }

  async render() {
    return this.view.renderRaw('<div>{{ caught }}</div>')
  }
}

async function boot(cleanup: (fn: () => void) => void, i18n?: unknown) {
  const { app } = await setupApp()
  cleanup(() => app.terminate())
  const features = [...Livewire.FEATURES]
  cleanup(() => {
    Livewire.FEATURES = features
  })

  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators, SupportValidation]

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  if (i18n) Object.assign(ctx, { i18n })
  livewire.component('target', Target)

  return async (updates: Record<string, any>, calls: any[] = []) => {
    const html = (await livewire.mount(ctx, 'target'))!
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    const [next] = await livewire.update(
      ctx,
      snapshot,
      updates,
      calls.map((call) => ({ params: [], metadata: {}, ...call }))
    )
    return next
  }
}

test.group('client input | bounds', () => {
  test('refuses {path}')
    .with([
      { path: 'items.200000000', value: 'x' },
      { path: 'items.length', value: 4294967295 },
      { path: 'items.length', value: -1 },
      { path: 'flag.x', value: 1 },
      { path: 'name.x', value: 1 },
      { path: 'profile.toString.polluted', value: 1 },
    ])
    .run(async ({ assert, cleanup }, { path, value }) => {
      const update = await boot(cleanup)

      await assert.rejects(() => update({ [path]: value }), /cannot be updated from the browser/)
      assert.isUndefined((Object.prototype.toString as any).polluted)
    })

  test('still writes inside arrays, objects and empty properties', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const next = await update({ 'items.3': 'd', 'profile.address.city': 'Porto', 'empty.id': 1 })
    assert.lengthOf(next.data.items, 4)
    assert.include(JSON.stringify(next.data.profile), 'Porto')
    assert.include(JSON.stringify(next.data.empty), '"id":1')
  })
})

test.group('exception hook', () => {
  test('the component can stop an exception thrown by an action', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    const next = await update({}, [{ method: 'fail' }, { method: 'bump' }])
    assert.equal(next.data.caught, 'taken')
    assert.equal(next.data.after, 1)
  })

  test('what is not stopped is still thrown', async ({ assert, cleanup }) => {
    const update = await boot(cleanup)

    await assert.rejects(() => update({}, [{ method: 'crash' }]), 'boom')
  })
})

test.group('validation messages', () => {
  test('come from the i18n of the request', async ({ assert, cleanup }) => {
    const update = await boot(cleanup, {
      createMessagesProvider: () => new SimpleMessagesProvider({ minLength: 'Muito curto' }),
    })

    const next = await update({}, [{ method: 'save' }]).catch((error) => error)
    assert.include(JSON.stringify(next.memo?.errors ?? next.messages), 'Muito curto')
  })
})
