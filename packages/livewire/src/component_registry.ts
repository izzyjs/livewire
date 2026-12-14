import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { ApplicationService } from '@adonisjs/core/types'
import type { Config } from './define_config.js'
import type { ComponentConstructor } from './types.js'
import debug from './debug.js'
import { extractComponentParts } from './utils/component.js'
import {
  normalizeComponentSegment,
  normalizeRuntimeComponentName,
} from './codegen/component_name.js'

/**
 * Thrown by ComponentRegistry.resolve() when no component class can be
 * found for the given name — via the manual registry, a class file under
 * the components directory, or a single-file edge component.
 */
export class ComponentNotFoundException extends Error {
  constructor(name: string) {
    super(`Livewire component not found for ${name}`)
    this.name = 'ComponentNotFoundException'
  }
}

/**
 * Resolves Livewire component names to their class constructor.
 *
 * Resolution order (first match wins):
 *   1. Manually registered / previously-cached class (in-memory Map)
 *   2. A `.js`/`.ts`/`.tsx` class file under the components directory
 *   3. A single-file `.edge` component (`<script server>` block extracted
 *      and compiled on the fly)
 *
 * This class only *resolves* the class — it never instantiates a
 * component. Instantiation (with ctx/app/router/id/name) stays the
 * responsibility of the caller (`Livewire.new()`).
 */
export class ComponentRegistry {
  #components = new Map<string, ComponentConstructor>()

  constructor(
    private app: ApplicationService,
    private config: Config
  ) {}

  /**
   * Manually register a component class under the given name. Always
   * overwrites any existing entry (unconditional, unlike the
   * production-only caching done by resolve()).
   */
  register(name: string, Ctor: ComponentConstructor): void {
    const key = normalizeRuntimeComponentName(name)
    debug('ComponentRegistry.register: name=%s (key=%s)', name, key)
    this.#components.set(key, Ctor)
  }

  /**
   * Check whether a component exists — via the cache, a class file, or an
   * edge view — without resolving/importing it. Mirrors resolve()'s
   * candidate-path logic but never triggers an import or a cache write.
   */
  has(name: string): boolean {
    const key = normalizeRuntimeComponentName(name)
    if (this.#components.has(key)) {
      return true
    }

    for (const livewirePath of this.#classFilePaths(key)) {
      if (existsSync(fileURLToPath(livewirePath))) {
        return true
      }
    }

    for (const livewireViewPath of this.#viewPaths(key)) {
      if (existsSync(fileURLToPath(livewireViewPath))) {
        return true
      }
    }

    return false
  }

  /**
   * Resolve a component class by name. Throws ComponentNotFoundException
   * if no match is found via any strategy.
   */
  async resolve(name: string): Promise<ComponentConstructor> {
    const key = normalizeRuntimeComponentName(name)
    if (this.#components.has(key)) {
      debug('ComponentRegistry.resolve: cache hit for %s', key)
      return this.#components.get(key)!
    }

    for (const livewirePath of this.#classFilePaths(key)) {
      if (existsSync(fileURLToPath(livewirePath))) {
        debug('ComponentRegistry.resolve: found class file for %s at %s', name, livewirePath.href)
        const Resolved: ComponentConstructor | undefined = await import(
          livewirePath.href.replace(/\.(ts|tsx)$/, '.js')
        ).then((m) => m.default)

        if (Resolved) {
          if (this.app.inProduction) {
            this.#components.set(key, Resolved)
          }
          return Resolved
        }
      }
    }

    for (const livewireViewPath of this.#viewPaths(key)) {
      if (existsSync(fileURLToPath(livewireViewPath))) {
        debug(
          'ComponentRegistry.resolve: found edge view for %s at %s',
          name,
          livewireViewPath.href
        )
        const Resolved = await this.#buildSingleFileComponent(key, livewireViewPath.href)

        if (Resolved) {
          if (this.app.inProduction) {
            this.#components.set(key, Resolved)
          }
          return Resolved
        }
      }
    }

    throw new ComponentNotFoundException(name)
  }

  /**
   * Build a component class from a single-file `.edge` component: extract
   * the `<script server>` block, write it to a temp `.js` file, import it,
   * and attach the extracted template as the class's render() method.
   */
  async #buildSingleFileComponent(
    name: string,
    livewireViewPath: string
  ): Promise<ComponentConstructor | undefined> {
    const content = await readFile(fileURLToPath(livewireViewPath), 'utf-8')

    const { serverCode, template } = extractComponentParts(content)

    if (!serverCode) {
      return
    }

    const parts = normalizeRuntimeComponentName(name).split('.')
    const path = this.app.tmpPath('/livewire/', ...parts.slice(0, -1))
    const filePath = path + parts[parts.length - 1] + '.js'

    await mkdir(path, {
      recursive: true,
    })

    await writeFile(filePath, serverCode)

    const { default: component } = await import(filePath)
    component.prototype.render = function () {
      return template
    }

    return component
  }

  /** The class file of a component, or its single-file `.edge` view; null when there is none. */
  sourceFile(name: string): string | null {
    const key = normalizeRuntimeComponentName(name)
    for (const url of [...this.#classFilePaths(key), ...this.#viewPaths(key)]) {
      const path = fileURLToPath(url)
      if (existsSync(path)) return path
    }
    return null
  }

  /**
   * Clear all registered/cached components. Used by Livewire.flushState().
   */
  clear(): void {
    debug('ComponentRegistry.clear: clearing all registered components')
    this.#components.clear()
  }

  /**
   * Candidate class-file URLs for a component name, under the configured
   * class_namespace, snake-cased per dot-separated segment.
   */
  #classFilePaths(name: string): URL[] {
    const jsPath = normalizeRuntimeComponentName(name)
      .split('.')
      .map(normalizeComponentSegment)
      .join('/')

    return [
      this.app.makeURL(`./${this.config.class_namespace}/${jsPath}.js`),
      this.app.makeURL(`./${this.config.class_namespace}/${jsPath}/index.js`),
      this.app.makeURL(`./${this.config.class_namespace}/${jsPath}.ts`),
      this.app.makeURL(`./${this.config.class_namespace}/${jsPath}.tsx`),
      this.app.makeURL(`./${this.config.class_namespace}/${jsPath}/index.ts`),
      this.app.makeURL(`./${this.config.class_namespace}/${jsPath}/index.tsx`),
    ]
  }

  /**
   * Candidate single-file edge component view URLs for a component name,
   * under the configured view_namespace, snake-cased per dot-separated segment.
   */
  #viewPaths(name: string): URL[] {
    const viewPath = normalizeRuntimeComponentName(name)
      .split('.')
      .map(normalizeComponentSegment)
      .join('/')

    return [
      this.app.makeURL(`./${this.config.view_namespace}/${viewPath}.edge`),
      this.app.makeURL(`./${this.config.view_namespace}/${viewPath}/index.edge`),
    ]
  }
}
