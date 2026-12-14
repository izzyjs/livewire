/*
 * Recordings of what you did on a page (the Recorder tab): each Livewire update, with the
 * properties it set and the methods it called, and the component's data before and after.
 * The panel replays them in the browser; here they are stored under tmp/ and turned into a
 * Japa test that uses `Livewire.test()`.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

export interface RecordedCall {
  method: string
  params: unknown[]
}

export interface RecordedStep {
  /** Component name, and which of the components with that name on the page (0 = first). */
  component: string
  index: number
  updates: Record<string, unknown>
  calls: RecordedCall[]
  /** The component's data before and after the update. */
  before?: Record<string, unknown>
  after?: Record<string, unknown>
  /** Steps the panel cannot play again, e.g. a file upload. */
  replayable?: boolean
}

export interface Recording {
  id: string
  name: string
  /** Page the recording started on: path and query string. */
  url: string
  createdAt: string
  steps: RecordedStep[]
}

const MAX_STEPS = 200
const MAX_BYTES = 1024 * 1024
const ID = /^[a-z0-9-]{1,80}$/

/** Methods Livewire uses for its own work: they carry no action to play again. */
const INTERNAL_CALLS = new Set(['$set', '$toggle', '$commit', '$sync'])

function slug(text: string) {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/[\s_-]+/g, '-')
      .slice(0, 50) || 'recording'
  )
}

/** A recording as the panel sent it, checked and trimmed; or why it cannot be kept. */
export function cleanRecording(input: any): Omit<Recording, 'id' | 'createdAt'> | string {
  if (!input || typeof input !== 'object') return 'Nothing to save'
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : ''
  if (!name) return 'Give the recording a name'
  const url = typeof input.url === 'string' && input.url.startsWith('/') ? input.url : null
  if (!url) return 'The recording has no page'
  if (!Array.isArray(input.steps) || !input.steps.length) return 'The recording has no steps'
  if (input.steps.length > MAX_STEPS) return `A recording keeps at most ${MAX_STEPS} steps`
  const steps: RecordedStep[] = []
  for (const step of input.steps) {
    if (typeof step?.component !== 'string' || !step.component) return 'A step has no component'
    steps.push({
      component: step.component.slice(0, 200),
      index: Math.max(Math.trunc(Number(step.index) || 0), 0),
      updates: step.updates && typeof step.updates === 'object' ? step.updates : {},
      calls: (Array.isArray(step.calls) ? step.calls : [])
        .filter((call: any) => typeof call?.method === 'string')
        .map((call: any) => ({
          method: call.method.slice(0, 200),
          params: Array.isArray(call.params) ? call.params : [],
        })),
      before: step.before && typeof step.before === 'object' ? step.before : undefined,
      after: step.after && typeof step.after === 'object' ? step.after : undefined,
      replayable: step.replayable !== false,
    })
  }
  const recording = { name, url: url.slice(0, 2000), steps }
  if (JSON.stringify(recording).length > MAX_BYTES) return 'The recording is larger than 1 MB'
  return recording
}

export class RecordingStore {
  constructor(public dir: string) {}

  #file(id: string) {
    if (!ID.test(id)) throw new Error('No such recording')
    return join(this.dir, `${id}.json`)
  }

  async save(input: unknown): Promise<Recording> {
    const clean = cleanRecording(input)
    if (typeof clean === 'string') throw new Error(clean)
    const recording: Recording = {
      id: `${slug(clean.name)}-${randomBytes(3).toString('hex')}`,
      createdAt: new Date().toISOString(),
      ...clean,
    }
    await mkdir(this.dir, { recursive: true })
    await writeFile(this.#file(recording.id), JSON.stringify(recording, null, 2) + '\n')
    return recording
  }

  async list() {
    if (!existsSync(this.dir)) return []
    const files = await readdir(this.dir)
    const recordings = await Promise.all(
      files
        .filter((file) => file.endsWith('.json'))
        .map((file) => this.get(file.slice(0, -5)).catch(() => null))
    )
    return recordings
      .filter((recording): recording is Recording => Boolean(recording))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((recording) => ({
        id: recording.id,
        name: recording.name,
        url: recording.url,
        createdAt: recording.createdAt,
        steps: recording.steps.length,
        components: [...new Set(recording.steps.map((step) => step.component))],
      }))
  }

  async get(id: string): Promise<Recording> {
    try {
      return JSON.parse(await readFile(this.#file(id), 'utf-8'))
    } catch {
      throw new Error('No such recording')
    }
  }

  async delete(id: string) {
    await rm(this.#file(id), { force: true })
  }
}

/** `#app/livewire/x` style import of a file, from the app's package.json `imports`. */
export function importPath(appRoot: string, source: string): string | null {
  let imports: Record<string, unknown> = {}
  try {
    imports = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf-8')).imports ?? {}
  } catch {}
  const file = source.replace(/\\/g, '/').replace(/^\.\//, '')
  for (const [alias, target] of Object.entries(imports)) {
    if (!alias.endsWith('/*')) continue
    const value =
      typeof target === 'string'
        ? target
        : typeof target === 'object' && target
          ? (target as any).default ?? Object.values(target)[0]
          : null
    if (typeof value !== 'string' || !value.endsWith('*.js')) continue
    const dir = value.replace(/^\.\//, '').slice(0, -'*.js'.length)
    if (!file.startsWith(dir)) continue
    const rest = file.slice(dir.length).replace(/\.(ts|js|tsx|mts)$/, '')
    if (rest.includes('*')) continue
    return alias.slice(0, -1) + rest
  }
  return null
}

/** A value as TypeScript source: JSON is valid TypeScript. */
const literal = (value: unknown) => JSON.stringify(value) ?? 'undefined'

const className = (name: string) =>
  name
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('')
    .replace(/^(\d)/, '_$1') || 'Component'

/** Values `assertSet` can compare as they are: no objects Livewire sends in a special form. */
function plain(value: unknown, depth = 0): boolean {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return true
  if (depth > 3) return false
  if (Array.isArray(value))
    return value.length <= 20 && value.every((item) => plain(item, depth + 1))
  return false
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * A Japa test that plays the recording again with `Livewire.test()`, one test per
 * component, ending with `assertSet` for each property the recording changed.
 */
export function recordingTest(
  recording: Recording,
  components: Record<string, { source?: string } | undefined>,
  appRoot: string
): string {
  const byComponent = new Map<string, RecordedStep[]>()
  for (const step of recording.steps) {
    const key = `${step.component}#${step.index}`
    byComponent.set(key, [...(byComponent.get(key) ?? []), step])
  }
  const imports = new Map<string, string>()
  const tests: string[] = []

  for (const [key, steps] of byComponent) {
    const name = steps[0].component
    const source = components[name]?.source
    const Class = className(name.split(/[./]/).pop()!)
    const from = source
      ? importPath(appRoot, source) ?? `../${source.replace(/\.ts$/, '.js')}`
      : null
    if (from) imports.set(Class, from)

    const lines: string[] = []
    const skipped: string[] = []
    for (const step of steps) {
      if (step.replayable === false) {
        skipped.push('a file upload')
        continue
      }
      for (const [prop, value] of Object.entries(step.updates))
        lines.push(`.set(${literal(prop)}, ${literal(value)})`)
      for (const call of step.calls) {
        if (INTERNAL_CALLS.has(call.method)) continue
        if (call.method === '$refresh') lines.push('.refresh()')
        else lines.push(`.call(${[literal(call.method), ...call.params.map(literal)].join(', ')})`)
      }
      if (
        !Object.keys(step.updates).length &&
        !step.calls.some((call) => !INTERNAL_CALLS.has(call.method))
      )
        lines.push('.refresh()')
    }

    const first = steps[0].before ?? {}
    const last = [...steps].reverse().find((item) => item.after)?.after ?? {}
    const asserts = Object.entries(last)
      .filter(([prop, value]) => plain(value) && !same(first[prop], value))
      .slice(0, 20)
      .map(([prop, value]) => `.assertSet(${literal(prop)}, ${literal(value)})`)

    const comments = [
      `// Recorded on ${recording.url}${byComponent.size > 1 ? ` (${key})` : ''}`,
      '// Starts from what mount() gives: add the mount props, and .actingAs(user) if the page needs a signed-in user.',
      ...(skipped.length ? [`// Left out: ${[...new Set(skipped)].join(', ')}.`] : []),
      ...(byComponent.size > 1
        ? ['// Events between components are not played here: each component is tested on its own.']
        : []),
    ]
    const chain = [...lines, ...asserts].map((line) => `    ${line}`).join('\n')
    tests.push(
      `  test(${literal(byComponent.size > 1 ? `${recording.name} · ${name}` : recording.name)}, async () => {\n` +
        comments.map((line) => `    ${line}`).join('\n') +
        `\n    await Livewire.test(${from ? Class : `/* ${name}: class not found */ undefined as any`})` +
        (chain ? `\n${chain}` : '') +
        '\n  })'
    )
  }

  return [
    "import { test } from '@japa/runner'",
    "import Livewire from 'adonisjs-livewire/services/main'",
    ...[...imports].map(([Class, from]) => `import ${Class} from '${from}'`),
    '',
    `test.group(${literal(`Recording: ${recording.name}`)}, () => {`,
    tests.join('\n\n'),
    '})',
    '',
  ].join('\n')
}
