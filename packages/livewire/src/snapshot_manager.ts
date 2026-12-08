import { type ApplicationService } from '@adonisjs/core/types'
import { type Component } from './component.js'
import ComponentContext from './component_context.js'
import { store } from './store.js'
import { type Checksum } from './checksum.js'
import { type Synth } from '../index.js'
import debug from './debug.js'
import type { ComponentSnapshot } from './types.js'
import { isSyntheticTuple } from './utils/synthetic.js'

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

  async dehydrate(target: any, context: ComponentContext, path: string) {
    debug('dehydrating property at path %s', path)
    const isPrimitive = (v: any) =>
      v === null ||
      ['string', 'number', 'boolean', 'undefined'].includes(typeof v) ||
      (typeof target === 'object' && target.constructor.name === 'Object')

    if (isPrimitive(target)) {
      return target
    }

    if (Array.isArray(target) && target.every(isPrimitive)) {
      return target
    }

    try {
      const synth = this.propertySynth(target, context, path)

      const [data, meta] = await synth.dehydrate(target, async (name: string, child: any) => {
        return await this.dehydrate(child, context, `${path}.${name}`)
      })

      //@ts-ignore
      meta['s'] = synth.getKey()

      return [data, meta]
    } catch (error) {
      console.error(error)
      return target
    }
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

    for (let key in data) {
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
    debug('hydrating property at path %s', path)
    if (!isSyntheticTuple(data)) {
      return data
    }

    const [value, meta] = data

    // Nested properties get set as `__rm__` when they are removed. We don't want to hydrate these.
    if (value === '__rm__' && path.includes('.')) {
      return value
    }

    const synth = this.propertySynth(meta['s'], context, path)

    return await synth.hydrate(value, meta, async (name: string, child: any) => {
      return await this.hydrate(child, context, `${path}.${name}`)
    })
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
        locale: 'en',
        ...context.memo,
      },
    }

    const finalSnapshot = snapshot as ComponentSnapshot
    finalSnapshot.checksum = this.checksum.generate(snapshot)

    return finalSnapshot
  }
}
