import type { Edge } from 'edge.js'

const INSTALLED = Symbol.for('livewire.listComponentsCache')

/**
 * Edge registers its "super charged components" plugin as recurring when the
 * instance is created without `cache` (the global `edge` export always is;
 * AdonisJS turns caching on later with `configure()`, which does not change
 * that). So every `edge.createRenderer()` (at least one per HTTP request)
 * walks every mounted views directory with a recursive `readdirSync`.
 *
 * When Edge caches compiled templates, templates on disk are assumed not to
 * change, so the listing is kept until a disk is mounted or unmounted, or an
 * in-memory template is registered or removed. With caching off (development)
 * every call still reads the disk, so new components show up as before.
 */
export function enableListComponentsCache(edge: Edge) {
  const loader = edge.loader as Edge['loader'] & { [INSTALLED]?: boolean }
  if (loader[INSTALLED]) return
  loader[INSTALLED] = true

  const listComponents = loader.listComponents.bind(loader)
  let cached: ReturnType<typeof listComponents> | undefined

  loader.listComponents = () => {
    if (!(edge.compiler as any).cacheManager?.enabled) return listComponents()
    cached ??= listComponents()
    return cached
  }

  for (const method of ['mount', 'unmount', 'register', 'remove'] as const) {
    const original = (loader as any)[method]
    if (typeof original !== 'function') continue
    ;(loader as any)[method] = (...args: any[]) => {
      cached = undefined
      return original.apply(loader, args)
    }
  }
}
