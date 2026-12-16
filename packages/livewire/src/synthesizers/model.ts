import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import string from '@poppinss/utils/string'
import { Synth } from './synth.js'
import { type Config, defaultConfig } from '../define_config.js'

/**
 * Lucid is optional. Without it, ModelSynth never matches (there is no
 * BaseModel to be an instance of) and apps use `@entity()` or plain data.
 */
const lucidOrm = await import('@adonisjs/lucid/orm').catch(() => null)
const lucid = lucidOrm ? await import('@adonisjs/lucid').catch(() => null) : null
const BaseModel: (abstract new (...args: any[]) => any) | null = lucidOrm?.BaseModel ?? null

export function isLucidAvailable(): boolean {
  return BaseModel !== null
}

export class ModelSynth extends Synth {
  static key = 'mdl'
  static #registered = new Map<string, any>()

  static register(name: string, Ctor: any): void {
    ModelSynth.#registered.set(name, Ctor)
  }

  static match(target: any) {
    return BaseModel !== null && target instanceof BaseModel
  }

  get(_target?: any, _key?: string): never {
    throw new Error("Can't access model properties directly")
  }

  set(_target?: any, _key?: string, _value?: any): never {
    throw new Error("Can't set model properties directly")
  }

  call(..._args: any[]): never {
    throw new Error("Can't call model methods directly")
  }

  async dehydrate(target: any) {
    const meta: { model: string; key?: string | number } = {
      model: target.constructor.name,
    }

    if (target.$isPersisted) {
      meta.key = target.$primaryKeyValue
    }

    return [null, meta]
  }

  async hydrate(_data: any, meta: { model: string; key?: string | number }) {
    const Model = await this.#resolveModel(meta.model)

    if (!('key' in meta)) {
      return new Model()
    }

    // A row that disappeared between requests is a 404 (E_ROW_NOT_FOUND),
    // not a silent `null` the component trips over later.
    // PHP parity: firstOrFail.
    const model = await Model.find(meta.key)
    if (!model) {
      throw new lucid!.errors.E_ROW_NOT_FOUND(Model)
    }
    return model
  }

  async #resolveModel(name: string): Promise<any> {
    if (ModelSynth.#registered.has(name)) {
      return ModelSynth.#registered.get(name)!
    }

    const config = this.app.config.get<Config>('livewire', defaultConfig)
    const modelFile = string.snakeCase(name)
    const candidates = [
      this.app.makeURL(`./${config.models_namespace}/${modelFile}.js`),
      this.app.makeURL(`./${config.models_namespace}/${modelFile}/index.js`),
      this.app.makeURL(`./${config.models_namespace}/${modelFile}.ts`),
      this.app.makeURL(`./${config.models_namespace}/${modelFile}.tsx`),
      this.app.makeURL(`./${config.models_namespace}/${modelFile}/index.ts`),
      this.app.makeURL(`./${config.models_namespace}/${modelFile}/index.tsx`),
    ]

    for (const candidate of candidates) {
      if (existsSync(fileURLToPath(candidate))) {
        const { default: Model } = await import(candidate.href.replace(/\.(ts|tsx)$/, '.js'))
        return Model
      }
    }

    throw new Error(`Livewire: could not resolve model class "${name}"`)
  }
}
