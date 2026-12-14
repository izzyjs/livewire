import { test } from '@japa/runner'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { RequestHistory } from '../../src/devtools/history.js'
import type { ProfileSummary, RequestProfile } from '../../src/devtools/profiler.js'

let seq = 0
function request(overrides: Partial<RequestProfile> = {}): [RequestProfile, ProfileSummary] {
  const profile: RequestProfile = {
    id: `r${++seq}`,
    method: 'GET',
    url: '/deals',
    kind: 'page',
    startedAt: new Date(2026, 11, 14, 10, seq).toISOString(),
    duration: 20,
    status: 200,
    components: [],
    queries: [],
    droppedQueries: 0,
    ...overrides,
  }
  const summary: ProfileSummary = {
    id: profile.id,
    method: profile.method,
    url: profile.url,
    kind: profile.kind,
    startedAt: profile.startedAt,
    duration: profile.duration,
    status: profile.status,
    components: profile.components.length,
    queries: profile.queries.length,
    queryTime: 0,
    slow: profile.queries.filter((query) => query.duration >= 100).length,
    repeated: profile.queries.length >= 5 ? 1 : 0,
  }
  return [profile, summary]
}

const query = (sql: string, duration = 1) => ({ sql, duration, connection: 'pg', bindings: 1 })
const thresholds = { slow: 100, repeated: 5 }

function history(keep = 10) {
  const file = join(mkdtempSync(join(tmpdir(), 'lw-history-')), 'nested', 'history.jsonl')
  return new RequestHistory({ file, keep, maxQueries: 3 }, thresholds)
}

test.group('Devtools history', () => {
  test('keeps requests across restarts, newest first', async ({ assert }) => {
    const first = history()
    first.add(...request({ url: '/a' }))
    first.add(...request({ url: '/b' }))
    await first.flush()

    const second = new RequestHistory(first.options, thresholds).load()
    assert.deepEqual(
      second.search().requests.map((entry) => entry.url),
      ['/b', '/a']
    )
  })

  test('searches by text, kind, status, slow queries, N+1 and component', ({ assert }) => {
    const store = history()
    store.add(...request({ url: '/deals', queries: [query('select * from "deals"', 150)] }))
    store.add(
      ...request({
        url: '/livewire/update',
        method: 'POST',
        kind: 'update',
        components: [{ name: 'pipeline', id: 'x', kind: 'update', phases: {}, total: 3 }],
        queries: Array.from({ length: 5 }, (_, i) =>
          query(`select * from "users" where id = ${i}`)
        ),
      })
    )
    store.add(...request({ url: '/boom', status: 500 }))

    const urls = (filter: any) => store.search(filter).requests.map((entry) => entry.url)
    assert.deepEqual(urls({ q: 'DEALS' }), ['/deals'])
    assert.deepEqual(urls({ q: 'users' }), ['/livewire/update'])
    assert.deepEqual(urls({ q: 'pipe' }), ['/livewire/update'])
    assert.deepEqual(urls({ kind: 'update' }), ['/livewire/update'])
    assert.deepEqual(urls({ errors: true }), ['/boom'])
    assert.deepEqual(urls({ slow: true }), ['/deals'])
    assert.deepEqual(urls({ repeated: true }), ['/livewire/update'])
    assert.deepEqual(urls({ component: 'pipeline' }), ['/livewire/update'])
  })

  test('pages with before and limit', ({ assert }) => {
    const store = history()
    for (let i = 0; i < 5; i++) store.add(...request({ url: `/p${i}` }))
    const page = store.search({ limit: 2 })
    assert.deepEqual(
      page.requests.map((entry) => entry.url),
      ['/p4', '/p3']
    )
    assert.equal(page.total, 5)
    const next = store.search({ limit: 2, before: page.next! })
    assert.deepEqual(
      next.requests.map((entry) => entry.url),
      ['/p2', '/p1']
    )
  })

  test('keeps the newest requests, caps queries and compacts the file', async ({ assert }) => {
    const store = history(4)
    for (let i = 0; i < 7; i++)
      store.add(
        ...request({ url: `/p${i}`, queries: [query('a'), query('b'), query('c'), query('d')] })
      )
    await store.flush()

    assert.equal(store.size, 4)
    const lines = readFileSync(store.options.file, 'utf-8').trim().split('\n')
    // Rewritten at the 7th request (more than 4 × 1.5 lines): only the 4 kept
    assert.lengthOf(lines, 4)
    const detail = store.get(store.search().requests[0].id)!
    assert.lengthOf(detail.queries, 3)
    assert.equal(detail.droppedQueries, 1)
    assert.isTrue(detail.fromHistory)
  })

  test('skips a line cut short and clears', async ({ assert }) => {
    const store = history()
    store.add(...request({ url: '/ok' }))
    await store.flush()
    writeFileSync(store.options.file, readFileSync(store.options.file, 'utf-8') + '{"id":"cut')
    const loaded = new RequestHistory(store.options, thresholds).load()
    assert.equal(loaded.size, 1)

    loaded.clear()
    await loaded.flush()
    assert.equal(loaded.size, 0)
    assert.equal(readFileSync(store.options.file, 'utf-8'), '')
  })
})
