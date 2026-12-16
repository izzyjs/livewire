import { Synth } from './synth.js'

export class ArraySynth extends Synth {
  static key = 'arr'

  static match(target: any) {
    return Array.isArray(target)
  }

  async dehydrate(target: any, dehydrateChild: any) {
    // A copy: dehydrating must not swap the component's own items for
    // `[value, meta]` tuples
    const out = new Array(target.length)
    for (const [index, item] of target.entries()) {
      out[index] = await dehydrateChild(String(index), item)
    }

    return [out, {}]
  }

  async hydrate(value: any, _meta: any, hydrateChild: any) {
    if (!Array.isArray(value)) {
      return value
    }

    for (const key in value) {
      value[key] = await hydrateChild(key, value[key])
    }

    return value
  }
}
