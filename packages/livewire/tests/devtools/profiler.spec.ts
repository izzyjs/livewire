import { test } from '@japa/runner'
import { normalizeSql, repeatedQueries, RequestProfiler } from '../../src/devtools/profiler.js'
import { PhaseClock } from '../../src/devtools/lifecycle.js'

function fakeCtx(
  url = '/livewire/update',
  method = 'POST',
  status = 200,
  type = 'application/json'
) {
  return {
    request: { url: (full?: boolean) => (full ? `${url}?a=1` : url), method: () => method },
    response: { getStatus: () => status, getHeader: () => type },
  } as any
}

test.group('Devtools profiler', () => {
  test('folds values and IN lists so repeats of a query compare equal', ({ assert }) => {
    assert.equal(
      normalizeSql("select * from `users` where `id` = 12 and name = 'x''y'"),
      'select * from `users` where `id` = ? and name = ?'
    )
    assert.equal(
      normalizeSql('select * from t where id in (?, ?,  ?)'),
      'select * from t where id in (?)'
    )
    assert.equal(
      normalizeSql('select * from users2 where a = $1'),
      'select * from users2 where a = ?'
    )
    const queries = [1, 2, 3].map((id) => ({
      sql: `select * from deals where id = ${id}`,
      duration: 2,
      connection: 'sqlite',
      bindings: 1,
    }))
    assert.deepEqual(repeatedQueries(queries, 3), [
      { sql: 'select * from deals where id = ?', count: 3, duration: 6 },
    ])
    assert.deepEqual(repeatedQueries(queries, 4), [])
  })

  test('collects lifecycle and queries per request and keeps finished ones', ({ assert }) => {
    const profiler = new RequestProfiler({ slow: 5, repeated: 2 })
    const ctx = fakeCtx()
    const seen: any[] = []
    profiler.onComplete((summary) => seen.push(summary))

    profiler.recordLifecycle(ctx, {
      name: 'activities',
      id: 'abc',
      kind: 'update',
      phases: { hydrate: 1.2345, render: 3 },
      total: 4.2345,
    })
    profiler.recordQuery(ctx, {
      sql: 'select 1 where a = ?',
      bindings: ['secret'],
      duration: [0, 2e6],
    })
    profiler.recordQuery(ctx, { sql: 'select 1 where a = ?', bindings: ['x'], duration: [0, 9e6] })
    profiler.recordQuery(null, { sql: 'boot' })
    const id = profiler.for(ctx).id

    assert.isNull(profiler.get(id), 'not kept before the response is sent')
    profiler.complete(ctx, 12.3456)

    const profile = profiler.get(id)!
    assert.equal(profile.kind, 'update')
    assert.equal(profile.url, '/livewire/update?a=1')
    assert.equal(profile.duration, 12.35)
    assert.deepEqual(profile.components[0].phases, { hydrate: 1.23, render: 3 })
    assert.deepEqual(
      profile.queries.map((query) => [query.duration, query.bindings]),
      [
        [2, 1],
        [9, 1],
      ],
      'bindings are hidden by default'
    )
    assert.deepInclude(profile.summary, { queries: 2, queryTime: 11, slow: 1, repeated: 1 })
    assert.equal(profiler.orphanQueries, 1)
    assert.equal(seen[0].id, id)
    assert.deepEqual(
      profiler.list().map((item) => item.id),
      [id]
    )
  })

  test('marks GET pages, keeps bindings when asked, and caps what it keeps', ({ assert }) => {
    const profiler = new RequestProfiler({ bindings: true, keep: 2, maxQueries: 1 })
    const page = fakeCtx('/deals', 'GET', 200, 'text/html; charset=utf-8')
    profiler.recordQuery(page, { sql: 'a', bindings: [1] })
    profiler.recordQuery(page, { sql: 'b', bindings: [2] })
    profiler.complete(page, 1)
    const latest = profiler.latestPage('/deals')!
    assert.equal(latest.kind, 'page')
    assert.deepEqual(latest.queries[0].bindings, [1])
    assert.equal(latest.droppedQueries, 1)
    assert.equal(latest.summary.queries, 2)

    for (const url of ['/a', '/b']) {
      const ctx = fakeCtx(url, 'GET')
      profiler.recordQuery(ctx, { sql: 'x' })
      profiler.complete(ctx, 1)
    }
    assert.lengthOf(profiler.list(), 2)
    assert.isNull(profiler.latestPage('/deals'))
    assert.isNull(profiler.complete(fakeCtx(), 1), 'nothing recorded, nothing kept')
  })

  test('the phase clock books time per phase', async ({ assert }) => {
    const clock = new PhaseClock()
    await new Promise((resolve) => setTimeout(resolve, 5))
    clock.lap('hydrate')
    clock.lap('render')
    clock.lap('render')
    assert.isAbove(clock.phases.hydrate!, 3)
    assert.isBelow(clock.phases.render!, 3)
    assert.approximately(clock.total, clock.phases.hydrate! + clock.phases.render!, 0.01)
  })
})
