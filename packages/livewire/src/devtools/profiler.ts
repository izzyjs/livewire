/*
 * What each request did on the server, for the devtools Timeline: the lifecycle of each
 * Livewire component and the Lucid queries. Requests are told apart by their HttpContext,
 * which reaches query listeners through AsyncLocalStorage.
 */
import { randomBytes } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import type { LifecycleRecord } from './lifecycle.js'

export interface QueryRecord {
  sql: string
  /** Milliseconds */
  duration: number
  connection: string
  model?: string
  method?: string
  /** The values, when `devtools.queries.bindings` is on; otherwise how many there were. */
  bindings: unknown[] | number
  error?: string
  inTransaction?: boolean
}

export interface RepeatedQuery {
  sql: string
  count: number
  duration: number
}

export interface RequestProfile {
  id: string
  method: string
  url: string
  /** `page`: a GET that rendered HTML; `update`: POST /livewire/update. */
  kind: 'page' | 'update' | 'other'
  startedAt: string
  duration: number | null
  status: number | null
  components: LifecycleRecord[]
  queries: QueryRecord[]
  /** Queries left out once a request has more than `maxQueries`. */
  droppedQueries: number
}

export interface ProfileSummary {
  id: string
  method: string
  url: string
  kind: RequestProfile['kind']
  startedAt: string
  duration: number | null
  status: number | null
  components: number
  queries: number
  queryTime: number
  slow: number
  repeated: number
}

export interface ProfilerOptions {
  /** A query slower than this many milliseconds is flagged. */
  slow: number
  /** The same query run this many times in one request is flagged as N+1. */
  repeated: number
  /** Keep binding values (they can hold personal data). */
  bindings: boolean
  /** Requests kept in memory. */
  keep: number
  /** Queries kept per request. */
  maxQueries: number
}

export const defaultProfilerOptions: ProfilerOptions = {
  slow: 100,
  repeated: 5,
  bindings: false,
  keep: 100,
  maxQueries: 500,
}

/** The SQL with its values and `IN` lists folded, so repeats of one query compare equal. */
export function normalizeSql(sql: string) {
  return sql
    .replace(/\s+/g, ' ')
    .replace(/'(?:[^']|'')*'/g, '?')
    .replace(/\$\d+/g, '?')
    .replace(/\b\d+(\.\d+)?\b/g, '?')
    .replace(/\(\s*\?(\s*,\s*\?)*\s*\)/g, '(?)')
    .trim()
}

/** Queries run `threshold` times or more, most first. */
export function repeatedQueries(queries: QueryRecord[], threshold: number): RepeatedQuery[] {
  const groups = new Map<string, RepeatedQuery>()
  for (const query of queries) {
    const key = normalizeSql(query.sql)
    const group = groups.get(key) ?? { sql: key, count: 0, duration: 0 }
    group.count++
    group.duration += query.duration
    groups.set(key, group)
  }
  return [...groups.values()]
    .filter((group) => group.count >= threshold)
    .sort((a, b) => b.count - a.count)
}

const ms = (value: number) => Math.round(value * 100) / 100

/** Lucid's `db:query` event, as far as the profiler reads it. */
export interface DbQueryEvent {
  sql: string
  bindings?: unknown[]
  duration?: [number, number] | number
  connection?: string
  model?: string
  method?: string
  error?: Error
  inTransaction?: boolean
}

export class RequestProfiler {
  readonly options: ProfilerOptions
  #open = new WeakMap<HttpContext, RequestProfile>()
  #done: RequestProfile[] = []
  #listeners = new Set<(summary: ProfileSummary, profile: RequestProfile) => void>()
  /** Queries seen outside any request (jobs, the REPL, boot). */
  orphanQueries = 0

  constructor(options: Partial<ProfilerOptions> = {}) {
    this.options = { ...defaultProfilerOptions, ...options }
  }

  /** The profile of a request in progress, created on first use. */
  for(ctx: HttpContext): RequestProfile {
    let profile = this.#open.get(ctx)
    if (!profile) {
      const url = ctx.request.url(true)
      profile = {
        id: randomBytes(6).toString('hex'),
        method: ctx.request.method(),
        url,
        kind: ctx.request.url() === '/livewire/update' ? 'update' : 'other',
        startedAt: new Date().toISOString(),
        duration: null,
        status: null,
        components: [],
        queries: [],
        droppedQueries: 0,
      }
      this.#open.set(ctx, profile)
    }
    return profile
  }

  recordLifecycle(ctx: HttpContext, record: LifecycleRecord) {
    this.for(ctx).components.push({
      ...record,
      total: ms(record.total),
      phases: Object.fromEntries(
        Object.entries(record.phases).map(([phase, value]) => [phase, ms(value!)])
      ),
    })
  }

  recordQuery(ctx: HttpContext | undefined | null, event: DbQueryEvent) {
    if (!ctx) {
      this.orphanQueries++
      return
    }
    const profile = this.for(ctx)
    if (profile.queries.length >= this.options.maxQueries) {
      profile.droppedQueries++
      return
    }
    const duration = Array.isArray(event.duration)
      ? event.duration[0] * 1e3 + event.duration[1] / 1e6
      : Number(event.duration ?? 0)
    profile.queries.push({
      sql: event.sql,
      duration: ms(duration),
      connection: event.connection ?? '',
      model: event.model,
      method: event.method,
      bindings: this.options.bindings ? event.bindings ?? [] : event.bindings?.length ?? 0,
      error: event.error?.message,
      inTransaction: event.inTransaction,
    })
  }

  /** Called once the response is sent. Keeps the profile if anything was recorded. */
  complete(ctx: HttpContext, duration: number) {
    const profile = this.#open.get(ctx)
    if (!profile) return null
    this.#open.delete(ctx)
    profile.duration = ms(duration)
    profile.status = ctx.response.getStatus()
    if (profile.kind === 'other' && profile.method === 'GET') {
      const type = String(ctx.response.getHeader('content-type') ?? '')
      if (!type || type.includes('html')) profile.kind = 'page'
    }
    this.#done.unshift(profile)
    this.#done.length = Math.min(this.#done.length, this.options.keep)
    const summary = this.summary(profile)
    for (const listener of this.#listeners) listener(summary, profile)
    return profile
  }

  get(id: string) {
    const profile = this.#done.find((item) => item.id === id)
    if (!profile) return null
    return {
      ...profile,
      summary: this.summary(profile),
      repeated: repeatedQueries(profile.queries, this.options.repeated),
      thresholds: { slow: this.options.slow, repeated: this.options.repeated },
      bindings: this.options.bindings,
    }
  }

  /** The latest page request for a path, e.g. for the Overview of the open page. */
  latestPage(path: string) {
    const profile = this.#done.find(
      (item) => item.kind === 'page' && item.url.split('?')[0] === path
    )
    return profile ? this.get(profile.id) : null
  }

  list(): ProfileSummary[] {
    return this.#done.map((profile) => this.summary(profile))
  }

  clear() {
    this.#done = []
  }

  onComplete(listener: (summary: ProfileSummary, profile: RequestProfile) => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  summary(profile: RequestProfile): ProfileSummary {
    return {
      id: profile.id,
      method: profile.method,
      url: profile.url,
      kind: profile.kind,
      startedAt: profile.startedAt,
      duration: profile.duration,
      status: profile.status,
      components: profile.components.length,
      queries: profile.queries.length + profile.droppedQueries,
      queryTime: ms(profile.queries.reduce((total, query) => total + query.duration, 0)),
      slow: profile.queries.filter((query) => query.duration >= this.options.slow).length,
      repeated: repeatedQueries(profile.queries, this.options.repeated).length,
    }
  }
}
