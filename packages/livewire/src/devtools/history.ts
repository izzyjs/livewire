/*
 * Requests kept across restarts of the dev server (the History tab and `search_history`):
 * each request the profiler finished, appended as one JSON line to a file under tmp/.
 * The file is read back when the server starts, and rewritten with the newest `keep`
 * requests when it grows past half as many again.
 */
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  repeatedQueries,
  type ProfilerOptions,
  type RequestProfile,
  type ProfileSummary,
} from './profiler.js'

export interface HistoryOptions {
  /** Absolute path of the JSONL file. */
  file: string
  /** Requests kept. */
  keep: number
  /** Queries kept per request in the file. */
  maxQueries: number
}

export interface HistoryFilter {
  /** Text in the URL, a component name or the SQL of a query. */
  q?: string
  kind?: RequestProfile['kind']
  /** Only answers with status 400 or more. */
  errors?: boolean
  /** Only requests with a slow query. */
  slow?: boolean
  /** Only requests with a query repeated `repeated` times or more (likely N+1). */
  repeated?: boolean
  /** Only requests that rendered or updated this component. */
  component?: string
  /** Requests older than this id, to page through. */
  before?: string
  limit?: number
}

export interface HistoryEntry extends RequestProfile {
  summary: ProfileSummary
}

export class RequestHistory {
  #entries: HistoryEntry[] = []
  #lines = 0
  #queue: Promise<unknown> = Promise.resolve()

  constructor(
    public options: HistoryOptions,
    protected thresholds: Pick<ProfilerOptions, 'slow' | 'repeated'>
  ) {}

  /** Reads the requests a previous run of the server kept. */
  load() {
    if (!existsSync(this.options.file)) return this
    const entries: HistoryEntry[] = []
    for (const line of readFileSync(this.options.file, 'utf-8').split('\n')) {
      if (!line.trim()) continue
      try {
        const entry = JSON.parse(line)
        if (entry?.id && entry?.summary) entries.push(entry)
      } catch {
        // A line cut short when the server stopped mid-write
      }
    }
    this.#lines = entries.length
    this.#entries = entries.reverse().slice(0, this.options.keep)
    return this
  }

  get size() {
    return this.#entries.length
  }

  /** Keeps a finished request and appends it to the file. */
  add(profile: RequestProfile, summary: ProfileSummary) {
    const entry: HistoryEntry = {
      ...profile,
      queries: profile.queries.slice(0, this.options.maxQueries),
      droppedQueries:
        profile.droppedQueries + Math.max(profile.queries.length - this.options.maxQueries, 0),
      summary,
    }
    this.#entries.unshift(entry)
    this.#entries.length = Math.min(this.#entries.length, this.options.keep)
    this.#lines++
    const compact = this.#lines > this.options.keep * 1.5
    if (compact) this.#lines = this.#entries.length
    this.#write(() =>
      compact
        ? writeFile(this.options.file, this.#serialize(this.#entries))
        : appendFile(this.options.file, JSON.stringify(entry) + '\n')
    )
    return entry
  }

  get(id: string) {
    const entry = this.#entries.find((item) => item.id === id)
    if (!entry) return null
    return {
      ...entry,
      repeated: repeatedQueries(entry.queries, this.thresholds.repeated),
      thresholds: { ...this.thresholds },
      fromHistory: true,
    }
  }

  search(filter: HistoryFilter = {}) {
    const q = filter.q?.trim().toLowerCase()
    let start = 0
    if (filter.before) {
      const at = this.#entries.findIndex((entry) => entry.id === filter.before)
      start = at === -1 ? this.#entries.length : at + 1
    }
    const limit = Math.min(Math.max(Number(filter.limit) || 50, 1), 200)
    const found: ProfileSummary[] = []
    let total = 0
    for (let index = start; index < this.#entries.length; index++) {
      const entry = this.#entries[index]
      const summary = entry.summary
      if (filter.kind && entry.kind !== filter.kind) continue
      if (filter.errors && !((entry.status ?? 0) >= 400)) continue
      if (filter.slow && !summary.slow) continue
      if (filter.repeated && !summary.repeated) continue
      if (filter.component && !entry.components.some((c) => c.name === filter.component)) continue
      if (
        q &&
        !entry.url.toLowerCase().includes(q) &&
        !entry.components.some((c) => c.name.toLowerCase().includes(q)) &&
        !entry.queries.some((query) => query.sql.toLowerCase().includes(q))
      )
        continue
      total++
      if (found.length < limit) found.push(summary)
    }
    return {
      requests: found,
      total,
      kept: this.#entries.length,
      keep: this.options.keep,
      next: found.length === limit && total > limit ? found[found.length - 1].id : null,
    }
  }

  clear() {
    this.#entries = []
    this.#lines = 0
    this.#write(() => writeFile(this.options.file, ''))
  }

  /** Resolves once everything is on disk (tests, and before the process exits). */
  flush() {
    return this.#queue
  }

  #serialize(entries: HistoryEntry[]) {
    return entries
      .slice()
      .reverse()
      .map((entry) => JSON.stringify(entry) + '\n')
      .join('')
  }

  #write(task: () => Promise<unknown>) {
    this.#queue = this.#queue
      .then(async () => {
        await mkdir(dirname(this.options.file), { recursive: true })
        await task()
      })
      .catch(() => {})
  }
}
