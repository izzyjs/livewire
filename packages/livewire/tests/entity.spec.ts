import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../src/component.js'
import Livewire from '../src/livewire.js'
import { LivewireFactory } from '../factories/livewire_factory.js'
import { edgePluginLivewire } from '../src/plugins/edge/plugin.js'
import { SupportDecorators } from '../src/features/support_decorators/support_decorators.js'
import { entity } from '../src/decorators/index.js'
import { EntityNotFoundException } from '../src/features/support_entities/entity.js'
import { kyselyEntity, drizzleEntity } from '../src/features/support_entities/adapters.js'
import { sensitiveRowFields, warnSensitiveRowOnce } from '../src/utils/leak_guard.js'
import { setupApp } from './helpers.js'

/**
 * A stand-in for Kysely/Drizzle: rows are plain objects, loaded by key.
 */
type Company = { id: number; name: string; secret_token: string }
type Big = { id: bigint; label: string }

const companies = new Map<number, Company>()
const bigs = new Map<bigint, Big>()
const calls = { load: 0, loadMany: 0, loadEach: 0 }

const companyEntity = {
  key: (row: Company) => row.id,
  load: async (id: number) => {
    calls.load++
    return companies.get(id) ?? null
  },
}

class EditCompany extends Component {
  @entity(companyEntity)
  declare company: Company | null

  @entity({
    ...companyEntity,
    loadMany: async (ids: number[]) => {
      calls.loadMany++
      // Unordered on purpose: the synth must restore the order of the keys
      return [...companies.values()].filter((row) => ids.includes(row.id)).reverse()
    },
  })
  declare related: Company[]

  @entity({
    key: (row: Company) => row.id,
    load: async (id: number) => {
      calls.loadEach++
      return companies.get(id) ?? null
    },
  })
  declare pinned: Company[]

  @entity({ key: (row: Big) => row.id, load: async (id: bigint) => bigs.get(id) ?? null })
  declare big: Big | null

  touched = 0

  mount() {
    this.company = companies.get(1)!
    this.related = [companies.get(1)!, companies.get(2)!, companies.get(3)!]
    this.pinned = [companies.get(3)!, companies.get(1)!]
    this.big = bigs.get(9007199254740993n)!
  }

  touch() {
    this.touched++
  }

  async render() {
    return this.view.renderRaw(
      '<div>{{ company ? company.name : "none" }}|{{ related.map((c) => c.name).join(",") }}|{{ pinned.map((c) => c.name).join(",") }}|{{ big ? big.label : "" }}</div>'
    )
  }
}

class EditCompanyChild extends EditCompany {}

class NullCompany extends EditCompany {
  mount() {
    super.mount()
    this.company = null
  }
}

function seed() {
  companies.clear()
  companies.set(1, { id: 1, name: 'Acme', secret_token: 'tok-1' })
  companies.set(2, { id: 2, name: 'Globex', secret_token: 'tok-2' })
  companies.set(3, { id: 3, name: 'Initech', secret_token: 'tok-3' })
  bigs.clear()
  bigs.set(9007199254740993n, { id: 9007199254740993n, label: 'huge' })
  calls.load = 0
  calls.loadMany = 0
  calls.loadEach = 0
}

async function boot(app: any, cleanup: (fn: () => void) => void, Ctor: typeof EditCompany) {
  const features = [...Livewire.FEATURES]
  const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
  cleanup(() => {
    Livewire.FEATURES = features
    Livewire.PROPERTY_SYNTHESIZERS = synths
  })

  const livewire = new LivewireFactory(app).create()
  Livewire.FEATURES = [SupportDecorators]
  // Nothing registered: @entity() needs no setup
  Livewire.PROPERTY_SYNTHESIZERS = []

  const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
  const ctx = new HttpContextFactory().create()
  Object.defineProperty(ctx, 'view', {
    value: edge.createRenderer(),
    writable: true,
    configurable: true,
  })
  livewire.component('edit-company', Ctor)

  const mount = async () => {
    const html = (await livewire.mount(ctx, 'edit-company'))!
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    return { html, snapshot }
  }
  const update = (snapshot: any, updates: Record<string, any>, methodCalls: any[] = []) =>
    livewire.update(
      ctx,
      snapshot,
      updates,
      methodCalls.map((c) => ({ params: [], metadata: {}, ...c }))
    )

  return { mount, update }
}

test.group('@entity()', (group) => {
  group.each.setup(() => seed())

  test('the snapshot holds only keys, never the other columns', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount } = await boot(app, cleanup, EditCompany)

    const { html, snapshot } = await mount()

    assert.deepEqual(snapshot.data.company, [null, { key: 1, s: 'ent' }])
    assert.deepEqual(snapshot.data.related, [null, { keys: [1, 2, 3], s: 'ent' }])
    assert.deepEqual(snapshot.data.big, [null, { key: { bigint: '9007199254740993' }, s: 'ent' }])
    assert.notInclude(html, 'tok-')
    assert.include(html, 'Acme|Acme,Globex,Initech|Initech,Acme|huge')
  })

  test('records are loaded again on the next request, fresh', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount, update } = await boot(app, cleanup, EditCompany)
    const { snapshot } = await mount()

    companies.get(1)!.name = 'Acme Renamed'
    calls.load = 0
    const [next, effects] = await update(snapshot, {}, [{ method: 'touch' }])

    assert.include(effects.html, 'Acme Renamed|Acme Renamed,Globex,Initech|Initech,Acme Renamed')
    assert.equal(next.data.touched, 1)
    assert.equal(calls.load, 1)
    assert.equal(calls.loadMany, 1)
  })

  test('arrays keep their order, with or without loadMany', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount, update } = await boot(app, cleanup, EditCompany)
    const { snapshot } = await mount()

    calls.loadEach = 0
    const [, effects] = await update(snapshot, {}, [{ method: 'touch' }])

    assert.include(effects.html, '|Acme,Globex,Initech|Initech,Acme|')
    assert.equal(calls.loadEach, 2)
  })

  test('bigint keys survive the round trip', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount, update } = await boot(app, cleanup, EditCompany)
    const { snapshot } = await mount()

    const [, effects] = await update(snapshot, {}, [{ method: 'touch' }])
    assert.include(effects.html, '|huge</div>')
  })

  test('a record that disappeared is a 404', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount, update } = await boot(app, cleanup, EditCompany)
    const { snapshot } = await mount()

    companies.delete(2)
    try {
      await update(snapshot, {}, [{ method: 'touch' }])
      assert.fail('expected EntityNotFoundException')
    } catch (error) {
      assert.instanceOf(error, EntityNotFoundException)
      assert.equal((error as EntityNotFoundException).status, 404)
      assert.include((error as Error).message, '[related]')
    }
  })

  test('the browser cannot write {path}')
    .with([
      { path: 'company', value: { id: 2, name: 'x', secret_token: 'y' } },
      { path: 'company.name', value: 'x' },
      { path: 'related', value: [] },
      { path: 'related.0', value: { id: 3 } },
    ])
    .run(async ({ assert, cleanup }, { path, value }) => {
      const { app } = await setupApp()
      cleanup(() => app.terminate())
      const { mount, update } = await boot(app, cleanup, EditCompany)
      const { snapshot } = await mount()

      await assert.rejects(() => update(snapshot, { [path]: value }), /cannot be updated/)
    })

  test('null stays null without loading anything', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount, update } = await boot(app, cleanup, NullCompany)
    const { snapshot } = await mount()
    assert.isNull(snapshot.data.company)

    calls.load = 0
    const [, effects] = await update(snapshot, {}, [{ method: 'touch' }])
    assert.match(effects.html ?? '', />none\|/)
    assert.equal(calls.load, 0)
  })

  test('a subclass inherits the declarations', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const { mount, update } = await boot(app, cleanup, EditCompanyChild)
    const { snapshot } = await mount()

    assert.deepEqual(snapshot.data.company, [null, { key: 1, s: 'ent' }])
    const [, effects] = await update(snapshot, {}, [{ method: 'touch' }])
    assert.include(effects.html, 'Acme|')
  })
})

test.group('@entity() adapters', () => {
  async function sqlite() {
    const { default: Database } = await import('better-sqlite3')
    const raw = new Database(':memory:')
    raw.exec(`
      create table companies (id integer primary key, name text not null, secret_token text not null);
      insert into companies (id, name, secret_token) values
        (1, 'Acme', 'tok-1'), (2, 'Globex', 'tok-2'), (3, 'Initech', 'tok-3');
    `)
    return raw
  }

  async function bootWith(app: any, cleanup: (fn: () => void) => void, Ctor: any) {
    const features = [...Livewire.FEATURES]
    const synths = [...Livewire.PROPERTY_SYNTHESIZERS]
    cleanup(() => {
      Livewire.FEATURES = features
      Livewire.PROPERTY_SYNTHESIZERS = synths
    })
    const livewire = new LivewireFactory(app).create()
    Livewire.FEATURES = [SupportDecorators]
    Livewire.PROPERTY_SYNTHESIZERS = []
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    Object.defineProperty(ctx, 'view', { value: edge.createRenderer(), writable: true })
    livewire.component('adapter-test', Ctor)

    const html = (await livewire.mount(ctx, 'adapter-test'))!
    const snapshot = JSON.parse(html.match(/wire:snapshot="([^"]+)"/)![1].replace(/&quot;/g, '"'))
    const [, effects] = await livewire.update(ctx, snapshot, {}, [
      { method: 'touch', params: [], metadata: {} },
    ])
    return { html, snapshot, rerendered: effects.html ?? '' }
  }

  test('kyselyEntity loads one row and arrays in one query', async ({ assert, cleanup }) => {
    const { Kysely, SqliteDialect } = await import('kysely')
    const raw = await sqlite()
    const queries: string[] = []
    const db = new Kysely<any>({
      dialect: new SqliteDialect({ database: raw }),
      log: (event) => {
        queries.push(event.query.sql)
      },
    })
    cleanup(() => db.destroy())

    const rows = await db.selectFrom('companies').selectAll().orderBy('id').execute()

    class KyselyPage extends Component {
      @entity(kyselyEntity(db, 'companies'))
      declare company: any

      @entity(kyselyEntity(db, 'companies'))
      declare list: any[]

      touched = 0
      mount() {
        this.company = rows[1]
        this.list = [rows[2], rows[0]]
      }
      touch() {
        this.touched++
      }
      async render() {
        return this.view.renderRaw(
          '<div>{{ company.name }}|{{ list.map((c) => c.name).join(",") }}</div>'
        )
      }
    }

    const { app } = await setupApp()
    cleanup(() => app.terminate())
    queries.length = 0
    const { html, snapshot, rerendered } = await bootWith(app, cleanup, KyselyPage)

    assert.deepEqual(snapshot.data.company, [null, { key: 2, s: 'ent' }])
    assert.deepEqual(snapshot.data.list, [null, { keys: [3, 1], s: 'ent' }])
    assert.notInclude(html, 'tok-')
    assert.include(rerendered, 'Globex|Initech,Acme')
    assert.lengthOf(queries, 2)
    assert.match(queries.join('\n'), /"id" in \(\?, \?\)/)
  })

  test('drizzleEntity loads one row and arrays with inArray', async ({ assert, cleanup }) => {
    const { drizzle } = await import('drizzle-orm/better-sqlite3')
    const { sqliteTable, integer, text } = await import('drizzle-orm/sqlite-core')
    const { eq, inArray, asc } = await import('drizzle-orm')
    const raw = await sqlite()
    cleanup(() => raw.close())
    const queries: string[] = []
    const db = drizzle(raw, { logger: { logQuery: (query) => void queries.push(query) } })
    const companiesTable = sqliteTable('companies', {
      id: integer('id').primaryKey(),
      name: text('name').notNull(),
      secretToken: text('secret_token').notNull(),
    })

    const rows = await db.select().from(companiesTable).orderBy(asc(companiesTable.id))

    class DrizzlePage extends Component {
      @entity(drizzleEntity(db, companiesTable, 'id', { eq, inArray }))
      declare company: any

      @entity(drizzleEntity(db, companiesTable, 'id', { eq, inArray }))
      declare list: any[]

      touched = 0
      mount() {
        this.company = rows[0]
        this.list = [rows[1], rows[2]]
      }
      touch() {
        this.touched++
      }
      async render() {
        return this.view.renderRaw(
          '<div>{{ company.name }}|{{ list.map((c) => c.name).join(",") }}</div>'
        )
      }
    }

    const { app } = await setupApp()
    cleanup(() => app.terminate())
    queries.length = 0
    const { html, snapshot, rerendered } = await bootWith(app, cleanup, DrizzlePage)

    assert.deepEqual(snapshot.data.company, [null, { key: 1, s: 'ent' }])
    assert.deepEqual(snapshot.data.list, [null, { keys: [2, 3], s: 'ent' }])
    assert.notInclude(html, 'tok-')
    assert.include(rerendered, 'Acme|Globex,Initech')
    assert.lengthOf(queries, 2)
    assert.match(queries.join('\n'), / in \(\?, \?\)/)
  })

  test('drizzleEntity rejects a column the table does not have', async ({ assert }) => {
    const { sqliteTable, integer } = await import('drizzle-orm/sqlite-core')
    const table = sqliteTable('t', { id: integer('id') })
    assert.throws(
      () => drizzleEntity({}, table, 'uuid', { eq: () => null }),
      /could not find column "uuid"/
    )
  })
})

test.group('leak guard', () => {
  test('reports rows with sensitive columns, not forms or rows without them', ({ assert }) => {
    assert.deepEqual(
      sensitiveRowFields({ id: 1, email: 'a@b.c', password_hash: 'x', rememberMeToken: 'y' }),
      ['password_hash', 'rememberMeToken']
    )
    assert.deepEqual(sensitiveRowFields([{ user_id: 2, apiKey: 'k' }]), ['apiKey'])
    // A login form has no id: not a row
    assert.deepEqual(sensitiveRowFields({ email: 'a@b.c', password: 'x' }), [])
    assert.deepEqual(sensitiveRowFields({ id: 1, name: 'Acme', tokenizer: 'ok' }), [])
    assert.deepEqual(sensitiveRowFields('password'), [])
    assert.deepEqual(sensitiveRowFields([]), [])
  })

  test('warns once per component property, naming fields but never values', ({ assert }) => {
    const messages: string[] = []
    warnSensitiveRowOnce('leak-once', 'user', ['password_hash'], (m) => messages.push(m))
    warnSensitiveRowOnce('leak-once', 'user', ['password_hash'], (m) => messages.push(m))
    assert.lengthOf(messages, 1)
    assert.include(messages[0], '[leak-once.user]')
    assert.include(messages[0], 'password_hash')
    assert.include(messages[0], '@entity()')
  })

  test('a raw row in a public property is reported; an @entity() one is not', async ({
    assert,
    cleanup,
  }) => {
    const messages: string[] = []
    const original = console.warn
    console.warn = (message: string) => void messages.push(String(message))
    cleanup(() => {
      console.warn = original
    })

    class LeakyPage extends Component {
      rawUser = { id: 7, email: 'a@b.c', password_hash: 'super-secret-hash' }

      @entity({ key: (row: any) => row.id, load: async () => ({ id: 7 }) })
      declare safeUser: any

      mount() {
        this.safeUser = { id: 7, email: 'a@b.c', password_hash: 'super-secret-hash' }
      }

      async render() {
        return this.view.renderRaw('<div></div>')
      }
    }

    const { app } = await setupApp()
    cleanup(() => app.terminate())
    const features = [...Livewire.FEATURES]
    cleanup(() => {
      Livewire.FEATURES = features
    })
    Livewire.FEATURES = [SupportDecorators]
    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))
    const ctx = new HttpContextFactory().create()
    Object.defineProperty(ctx, 'view', { value: edge.createRenderer(), writable: true })
    livewire.component('leaky-page', LeakyPage)
    await livewire.mount(ctx, 'leaky-page')

    const leaks = messages.filter((m) => m.includes('database row'))
    assert.lengthOf(leaks, 1)
    assert.include(leaks[0], '[leaky-page.rawUser]')
    assert.notInclude(leaks[0], 'super-secret-hash')
  })
})
