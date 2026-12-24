import type { PluginFn } from 'edge.js/types'
import { installHttpErrorPassthrough } from './keep_http_errors.js'
import type { ApplicationService } from '@adonisjs/core/types'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  livewireTag,
  livewireStylesTag,
  livewireScriptsTag,
  scriptTag,
  assetsTag,
  islandTag,
  placeholderTag,
  persistTag,
  teleportTag,
} from './tags.js'
import { processLivewireComponents } from './processor.js'
import { processMorphMarkers } from './morph_markers.js'
import { processComponentTags } from '@izzyjs/edge-tags'
import type Livewire from '../../livewire.js'
import debug from '../../debug.js'
import { getLivewireContext } from '../../store.js'
import Computed from '../../features/support_computed/computed.js'
import { enableRawCompileCache } from './raw_cache.js'
import { enableListComponentsCache } from './list_components_cache.js'

// Resolves to `build/src/plugins/edge` at runtime (this file compiles
// there) — `../../../resources/views` walks back up to `build/resources/views`,
// where `copyfiles` (package.json) puts the bundled pagination partials.
// Mirrors the same package-relative-path pattern livewire_provider.ts
// already uses for `assets/livewire.js`.
const currentDirname = dirname(fileURLToPath(import.meta.url))
const bundledViewsPath = join(currentDirname, '../../../resources/views')

type LivewireInstance = InstanceType<typeof Livewire>

/**
 * Edge.js plugin that registers Livewire tags and global functions
 *
 * This plugin adds the @livewire, @livewireStyles, @livewireScripts, @script, and @assets tags
 * to Edge templates, along with global helper functions for rendering components.
 *
 * @param app - The AdonisJS application service
 * @param livewire - The Livewire instance
 * @param version - Package version for asset URLs
 * @returns Edge plugin function that registers Livewire functionality
 *
 * @example
 * ```js
 * // Configure in providers/livewire_provider.ts
 * import { edgePluginLivewire } from '@adonisjs/livewire/plugins/edge'
 *
 * edge.use(edgePluginLivewire(app, livewire, packageJson.version))
 * ```
 *
 * @example
 * ```edge
 * {{-- Use in Edge templates --}}
 * <!DOCTYPE html>
 * <html>
 * <head>
 *   @livewireStyles()
 * </head>
 * <body>
 *   @!livewire('counter', { count: 0 })
 *   @livewireScripts()
 * </body>
 * </html>
 * ```
 */
export const edgePluginLivewire = (
  app: ApplicationService,
  livewire: LivewireInstance,
  version: string
): PluginFn<undefined> => {
  return (edge) => {
    debug('registering Livewire Edge.js plugin with version %s', version)

    /**
     * Disk for this package's own bundled views (currently just the
     * default pagination partials a paginator's `.links()` renders,
     * `livewire::pagination/tailwind` / `livewire::pagination/bootstrap`)
     * — kept separate from the consuming app's own `resources/views`.
     */
    edge.mount('livewire', bundledViewsPath)

    // Inline component templates (`renderRaw`) compile once, not per render
    enableRawCompileCache(edge as any)

    // Components directory listed once while Edge caches templates, not per renderer
    enableListComponentsCache(edge)

    /**
     * Register the `livewire` global used by the `@livewire` tag
     * This function renders a Livewire component
     *
     * The ctx is always available from livewireContext when rendering Edge templates
     * during a Livewire request.
     */
    edge.global('livewire', {
      mount: async (
        name: string,
        params?: Record<string, any>,
        options?: any,
        slots?: Record<string, string>,
        state?: any
      ) => {
        const context = getLivewireContext()
        const ctx = context?.ctx || state?.request?.ctx

        if (!ctx) {
          throw new Error(
            'Cannot render Livewire component outside an HTTP request. Make sure "request" is available in Edge state.'
          )
        }

        return await livewire.mount(ctx, name, params || {}, options || {}, slots || {})
      },
    })

    /**
     * Register tags
     */
    edge.registerTag(livewireTag)
    edge.registerTag(livewireStylesTag(version))
    edge.registerTag(livewireScriptsTag(version))
    edge.registerTag(scriptTag)
    edge.registerTag(assetsTag)
    edge.registerTag(islandTag)
    edge.registerTag(placeholderTag)
    edge.registerTag(persistTag)
    edge.registerTag(teleportTag)

    /**
     * Register processor for <ui::...>, <x-...>, and <livewire:.../> syntax
     *
     * Component tags must be converted to Edge syntax BEFORE morph markers
     * are injected — otherwise the markers land inside raw HTML component
     * tags and break Edge slot boundaries.
     */
    edge.processor.process('raw', (value) => {
      // 1. Convert <ui::...>, <x-...>, and <x-slot:...> component tags
      let processed = processComponentTags(value.raw, edge)

      // 2. Convert <livewire:.../> components
      processed = processLivewireComponents(processed)

      // 3. Inject morph comment markers on clean Edge syntax — but only on
      //    Livewire component templates: components with inline views render
      //    through `renderRaw` (compiled under the `eval.edge` path), while
      //    class files and single-file `.edge` components live under the
      //    configured `class_namespace` / `view_namespace` roots. Everything
      //    else (site pages, edge-markdown's recursive AST templates such as
      //    `markdown_contents`) must stay untouched: marker comments there
      //    nest across recursive renders and their separating newlines leak
      //    into whitespace-sensitive output (every Shiki span inside a <pre>
      //    would break onto its own line).
      const livewireConfig = (livewire as any)?.config
      const classRoot = app.makePath(livewireConfig?.class_namespace ?? 'app/livewire')
      const viewRoot = app.makePath(livewireConfig?.view_namespace ?? 'resources/views/livewire')
      const isLivewireTemplate =
        value.path === 'eval.edge' ||
        value.path.startsWith(`${classRoot}/`) ||
        value.path.startsWith(`${viewRoot}/`)
      if (livewireConfig?.injectMorphMarkers !== false && isLivewireTemplate) {
        processed = processMorphMarkers(processed, {
          isBlockTag: (name) =>
            Boolean((edge.tags as Record<string, { block?: boolean }>)[name]?.block),
        })
      }

      value.raw = processed
    })

    /**
     * A @computed() value is shared with the template as a lazy thenable. Every read of it in the compiled
     * template (`state.name`, in a mustache, any tag or a component's props) awaits it, so it only runs when read.
     */
    edge.processor.process('compiled', (value) => {
      const component = getLivewireContext()?.context?.component
      const names =
        component && typeof component.getDecorators === 'function'
          ? component
              .getDecorators()
              .filter((decorator) => decorator instanceof Computed)
              .map((decorator) => (decorator as Computed).name)
          : []
      return names.length > 0 ? awaitComputedReads(value.compiled, names) : value.compiled
    })
    installHttpErrorPassthrough()
    debug('Livewire Edge.js plugin registered successfully')
  }
}

/**
 * `state.total` -> `(await state.total)` in compiled template code, for the given names. String literals (the
 * template's text) and assignments are left alone.
 */
export function awaitComputedReads(compiled: string, names: string[]): string {
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const reads = new RegExp(
    String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\bstate\.(${escaped})\b(?!\s*=(?!=))`,
    'g'
  )
  return compiled.replace(reads, (match, name?: string) => (name ? `(await state.${name})` : match))
}
