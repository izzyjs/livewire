import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'

const initialValuesStore = new WeakMap<object, Record<string, any>>()

const ignoredKeys = new Set(['app', 'ctx', 'bindings', 'viewData', 'viewPath', 'view'])

function normalizeKeys(keys: (string | string[])[]): string[] {
  return keys.flat()
}

function cloneValue(val: any): any {
  if (val === undefined || val === null || typeof val !== 'object') {
    return val
  }
  if (Array.isArray(val)) {
    return val.map((item) => cloneValue(item))
  }
  if (val.constructor?.name === 'Object' || !val.constructor) {
    const copy: Record<string, any> = !val.constructor ? Object.create(null) : {}
    for (const [k, v] of Object.entries(val)) {
      copy[k] = cloneValue(v)
    }
    return copy
  }
  return val
}

function getInitialValues(instance: any): Record<string, any> {
  if (!initialValuesStore.has(instance)) {
    const initial: Record<string, any> = {}

    try {
      const fresh = new (instance.constructor as any)({
        ctx: instance.ctx,
        app: instance.app,
        router: (instance as any).__getRouter ? (instance as any).__getRouter() : undefined,
        id: instance.__id,
        name: instance.__name,
      })

      for (const key of Object.keys(fresh)) {
        if (ignoredKeys.has(key)) continue
        if (key.startsWith('__') || key.startsWith('#')) continue
        if (typeof (fresh as any)[key] === 'function') continue

        initial[key] = cloneValue((fresh as any)[key])
      }
    } catch {
      for (const key of Object.keys(instance)) {
        if (ignoredKeys.has(key)) continue
        if (key.startsWith('__') || key.startsWith('#')) continue
        if (typeof (instance as any)[key] === 'function') continue

        initial[key] = cloneValue((instance as any)[key])
      }
    }

    initialValuesStore.set(instance, initial)
  }
  return initialValuesStore.get(instance)!
}

function getComponentKeys(instance: any, initial?: Record<string, any>): Set<string> {
  const keys = new Set<string>(initial ? Object.keys(initial) : [])
  for (const key of Object.keys(instance)) {
    if (ignoredKeys.has(key)) continue
    if (key.startsWith('__') || key.startsWith('#')) continue
    if (typeof instance[key] === 'function') continue
    keys.add(key)
  }
  return keys
}

export function HandlesState<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    /**
     * Fill component properties with matching keys from data object
     */
    fill(data: Record<string, any>): this {
      getInitialValues(this)
      for (const [key, value] of Object.entries(data)) {
        if (!key.startsWith('__') && !key.startsWith('#') && !ignoredKeys.has(key) && key in this) {
          ;(this as any)[key] = value
        }
      }
      return this
    }

    /**
     * Reset component properties to their initial values
     */
    reset(...properties: (string | string[])[]): this {
      const initial = getInitialValues(this)
      const keysToReset =
        properties.length > 0 ? normalizeKeys(properties) : getComponentKeys(this, initial)

      for (const key of keysToReset) {
        if (key in initial) {
          ;(this as any)[key] = cloneValue(initial[key])
        } else {
          ;(this as any)[key] = undefined
        }
      }
      return this
    }

    /**
     * Reset all component properties except the specified ones
     */
    resetExcept(...properties: (string | string[])[]): this {
      const initial = getInitialValues(this)
      const excluded = new Set(normalizeKeys(properties))
      const allKeys = getComponentKeys(this, initial)

      for (const key of allKeys) {
        if (!excluded.has(key)) {
          if (key in initial) {
            ;(this as any)[key] = cloneValue(initial[key])
          } else {
            ;(this as any)[key] = undefined
          }
        }
      }
      return this
    }

    /**
     * Retrieve the current value of a property and reset it to its initial value
     */
    pull<K extends string = string>(property: K): any {
      const initial = getInitialValues(this)
      const value = (this as any)[property]
      if (property in initial) {
        ;(this as any)[property] = cloneValue(initial[property])
      } else {
        ;(this as any)[property] = undefined
      }
      return value
    }

    /**
     * Return an object containing only the specified component properties
     */
    only(...properties: (string | string[])[]): Record<string, any> {
      const keys = normalizeKeys(properties)
      const data: Record<string, any> = {}
      for (const key of keys) {
        if (key in this) {
          data[key] = (this as any)[key]
        }
      }
      return data
    }

    /**
     * Return an object containing all component properties except the specified ones
     */
    except(...properties: (string | string[])[]): Record<string, any> {
      const excluded = new Set(normalizeKeys(properties))
      const initial = getInitialValues(this)
      const data: Record<string, any> = {}
      const allKeys = getComponentKeys(this, initial)
      for (const key of allKeys) {
        if (!excluded.has(key) && key in this) {
          data[key] = (this as any)[key]
        }
      }
      return data
    }
  }
}
