import { type ApplicationService } from '@adonisjs/core/types'
import { type Component } from './component.js'
import ComponentContext from './component_context.js'
import { store } from './store.js'
import { type Checksum } from './checksum.js'
import { type Synth } from '../index.js'
import debug from './debug.js'
import type { ComponentSnapshot } from './types.js'
import { isSyntheticTuple } from './utils/synthetic.js'
import { EntitySynth } from './synthesizers/entity.js'
import { entityFor } from './features/support_entities/entity.js'
import { sensitiveRowFields, warnSensitiveRowOnce } from './utils/leak_guard.js'

function isScalar(value: any): boolean {
  return (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
}

function isPlainObject(value: any): value is Record<string, any> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const warnedUnsupported = new Set<string>()

function warnUnsupportedOnce(target: any) {
  const name = target?.constructor?.name ?? typeof target
  if (warnedUnsupported.has(name)) return
  warnedUnsupported.add(name)
  console.warn(
    `Livewire: no synthesizer for property type [${name}]; it is sent as plain JSON and comes back as a plain object.`
  )
}

/**
 * Owns synthesizer lookup, the dehydrate/hydrate value pipeline, and
 * snapshot assembly for `Livewire`. Extracted from the `Livewire` god
 * object to give this cluster of responsibilities its own file and direct
 * test coverage — see the design doc for the full rationale.
 */
export class SnapshotManager {
  constructor(
    private app: ApplicationService,
    private checksum: Checksum,
    private getSynthesizers: () => Array<typeof Synth>
  ) {}

  getSynthesizerByKey(key: string, context: ComponentContext, path: string): Synth {
    for (let synth of this.getSynthesizers()) {
      if (synth.getKey() === key) {
        // @ts-ignore
        return new synth(context, path, this.app)
      }
    }

    // Built in: `@entity()` properties work without registering anything
    if (key === EntitySynth.key) {
      return new EntitySynth(context, path, this.app)
    }

    throw new Error('No synthesizer found for key: "' + key + '"')
  }

  getSynthesizerByTarget(target: any, context: ComponentContext, path: string): Synth {
    for (let synth of this.getSynthesizers()) {
      if (synth.match(target)) {
        // @ts-ignore
        return new synth(context, path, this.app)
      }
    }

    throw new Error(
      'Property type not supported in Livewire for property: [' + JSON.stringify(target) + ']'
    )
  }

  propertySynth(keyOrTarget: any, context: ComponentContext, path: string): Synth {
    return typeof keyOrTarget === 'string'
      ? this.getSynthesizerByKey(keyOrTarget, context, path)
      : this.getSynthesizerByTarget(keyOrTarget, context, path)
  }

  /**
   * Try to get a synthesizer for the target, return null if not found
   * PHP parity: propertySynth (but doesn't throw)
   */
  tryGetSynthesizerByTarget(target: any, context: ComponentContext, path: string): Synth | null {
    for (let synth of this.getSynthesizers()) {
      if (synth.match(target)) {
        // @ts-ignore
        return new synth(context, path, this.app)
      }
    }
    return null
  }

  async dehydrate(target: any, context: ComponentContext, path: string): Promise<any> {
    if (isScalar(target)) {
      return target
    }

    // `@entity()` properties: the declaration picks the synthesizer, since a
    // Kysely or Drizzle row is a plain object with nothing to match on.
    if (!path.includes('.') && entityFor(context.component, path)) {
      const synth = new EntitySynth(context, path, this.app)
      const [data, meta] = await synth.dehydrate(target)
      return [data, { ...meta, s: EntitySynth.key }]
    }

    if (Array.isArray(target) && target.every(isScalar)) {
      return target
    }

    // Plain objects travel as they are, but their children still go
    // through the synthesizers: a Date or a model inside `{ ... }` must not
    // be sent raw. Copy-on-write, so the component's own object is never
    // touched and the common all-plain case allocates nothing.
    if (isPlainObject(target)) {
      // An object literal with `toJSON` decides what is sent, as in JSON.stringify
      if (typeof target.toJSON === 'function') {
        const json = target.toJSON()
        // `{ ...this }` copies `toJSON` along: drop it so it is not called again
        return this.dehydrate(
          isPlainObject(json) ? { ...json, toJSON: undefined } : json,
          context,
          path
        )
      }

      let out: Record<string, any> | null = null
      for (const key of Object.keys(target)) {
        const child = target[key]
        if (isScalar(child)) continue
        const value = await this.dehydrate(child, context, `${path}.${key}`)
        if (value !== child) {
          out ??= { ...target }
          out[key] = value
        }
      }
      return out ?? target
    }

    const synth = this.tryGetSynthesizerByTarget(target, context, path)

    if (!synth) {
      // A class instance no synthesizer knows. Kept for compatibility (it
      // is sent as its JSON form), but never logged with its contents.
      warnUnsupportedOnce(target)
      if (Array.isArray(target)) return target

      // Its children are escaped like any others: a tuple inside must not
      // reach the snapshot as one
      const json = JSON.stringify(target)
      return json === undefined ? undefined : this.dehydrate(JSON.parse(json), context, path)
    }

    debug('dehydrating property at path %s with %s', path, synth.getKey())

    // A synthesizer that fails must fail the request: falling back to the
    // raw target would put the whole object (every model column, every
    // private field) into the HTML.
    const [data, meta] = await synth.dehydrate(target, async (name: string, child: any) => {
      return await this.dehydrate(child, context, `${path}.${name}`)
    })

    //@ts-ignore
    meta['s'] = synth.getKey()

    return [data, meta]
  }

  async dehydrateProperties(component: Component, context: ComponentContext) {
    const data = {}
    for (let key in component) {
      // Properties starting with # are automatically excluded by runtime
      // Only exclude methods that start with __ (like __dispatch, __lazyLoad)
      if (key.startsWith('__') && typeof component[key] === 'function') {
        continue
      }

      if (['ctx', 'app', 'router'].includes(key)) {
        continue
      }

      if (typeof component[key] === 'function') {
        continue
      }

      data[key] = component[key]
    }

    const checkLeaks = !this.app.inProduction

    for (let key in data) {
      if (checkLeaks && !entityFor(component, key)) {
        const fields = sensitiveRowFields(data[key])
        if (fields.length > 0) warnSensitiveRowOnce(component.getName(), key, fields)
      }
      data[key] = await this.dehydrate(data[key], context, key)
    }

    return data

    // return JSON.parse(
    //   JSON.stringify(component, (key, value) => {
    //     if (key.startsWith('__')) return undefined

    //     return value
    //   })
    // )
  }

  async hydrate(data: any, context: ComponentContext, path: string) {
    if (!isSyntheticTuple(data)) {
      // Synthesized values nested in a plain object (see dehydrate)
      if (isPlainObject(data)) {
        for (const key of Object.keys(data)) {
          if (key === '__proto__' || isScalar(data[key])) continue
          data[key] = await this.hydrate(data[key], context, `${path}.${key}`)
        }
      }
      return data
    }

    const [value, meta] = data

    // Nested properties get set as `__rm__` when they are removed. We don't want to hydrate these.
    if (value === '__rm__' && path.includes('.')) {
      return value
    }

    context.hydratedPaths.add(path)
    const synth = this.propertySynth(meta['s'], context, path)

    return await synth.hydrate(value, meta, async (name: string, child: any) => {
      // A synth may name a child differently from its key in the snapshot,
      // and updates address the key
      let key = name
      if (typeof child === 'object' && value?.[name] !== child) {
        key = Object.keys(value ?? {}).find((k) => value[k] === child) ?? name
      }
      return await this.hydrate(child, context, `${path}.${key}`)
    })
  }

  /**
   * The synthesizer metadata the *signed* snapshot holds for `segments`, or
   * null when that path is plain data. PHP parity: getMetaForPath.
   */
  metaForPath(data: Record<string, any>, segments: string[]): Record<string, any> | null {
    if (!Object.prototype.hasOwnProperty.call(data, segments[0])) return null

    let node = data[segments[0]]
    for (let i = 1; i < segments.length; i++) {
      if (isSyntheticTuple(node)) node = node[0]
      if (node === null || typeof node !== 'object') return null
      if (!Object.prototype.hasOwnProperty.call(node, segments[i])) return null
      node = node[segments[i]]
    }

    return isSyntheticTuple(node) ? node[1] : null
  }

  /**
   * Turns a value the browser sent in `updates` into a server value.
   *
   * Which synthesizer runs, and with what metadata (model class, primary
   * key, form class...), comes only from the checksummed snapshot. A
   * `[value, { s: ... }]` tuple *inside* the client value is treated as
   * plain data: honouring it would let a request pick any synthesizer and
   * any model row (`{ s: 'mdl', model: 'User', key: 1 }`).
   */
  async hydrateForUpdate(
    data: Record<string, any>,
    segments: string[],
    value: any,
    context: ComponentContext
  ) {
    const path = segments.join('.')
    // A tuple that was never hydrated (a synth that keeps its children raw)
    // may have been written by the client: it is data, not metadata
    const meta = context.hydratedPaths.has(path) ? this.metaForPath(data, segments) : null
    if (!meta) return value

    const synth = this.propertySynth(meta['s'], context, path)
    return await synth.hydrate(value, meta, async (_name: string, child: any) => child)
  }

  async hydrateProperties(
    component: Component,
    data: Record<string, any>,
    context: ComponentContext
  ) {
    for (let key in data) {
      if (['view'].includes(key)) {
        continue
      }

      const child = await this.hydrate(data[key], context, key)
      if (typeof component[key] !== 'function') {
        component[key] = child
      }
    }
  }

  async snapshot(
    component: Component,
    context: ComponentContext | null = null
  ): Promise<ComponentSnapshot> {
    debug('creating snapshot for component %s', component.getName())
    context = context ?? new ComponentContext(component)

    let data = await this.dehydrateProperties(component, context)

    const s = store(component)

    // if (context.mounting) {
    //     if (component.listeners && Object.keys(component.listeners).length > 0) {
    //         context.addEffect('listeners', component.listeners);
    //     }
    // }

    if (s.has('dispatched')) {
      context.addEffect('dispatches', s.get('dispatched'))
    }

    let snapshot: Omit<ComponentSnapshot, 'checksum'> = {
      data: data,
      memo: {
        id: component.getId(),
        name: component.getName(),
        path: component.getName().toLowerCase(),
        method: 'GET',
        scripts: [],
        assets: [],
        errors: {} as Record<string, string[]>,
        locale: (component.ctx as any)?.i18n?.locale ?? 'en',
        ...context.memo,
      },
    }

    const finalSnapshot = snapshot as ComponentSnapshot
    finalSnapshot.checksum = this.checksum.generate(snapshot)

    return finalSnapshot
  }
}
