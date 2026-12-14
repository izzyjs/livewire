import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { middlewareInfo, routeInfo } from '@adonisjs/http-server/helpers'

/** Whether a URL matches a `doctor.skip` / `doctor.visit` pattern (`*` is a wildcard). */
export function matchesPattern(url: string, pattern: string) {
  if (!pattern.includes('*'))
    return url === pattern || url.startsWith(pattern.endsWith('/') ? pattern : pattern + '/')
  const regex = new RegExp(
    '^' +
      pattern
        .split('*')
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      '$'
  )
  return regex.test(url)
}

/** Routes the package and the panel add: never part of the app's own list. */
export function isInternalRoute(pattern: string) {
  return pattern.startsWith('/livewire') || pattern.startsWith('/__')
}

/**
 * Whether `livewire:doctor` visits a route, and why not: it renders GET
 * routes without parameters that are not files nor in `doctor.skip`.
 */
export function doctorCoverage(
  route: { pattern: string; methods: string[] },
  doctor: { skip: string[]; visit: string[] }
): { visited: boolean; reason: string } {
  if (isInternalRoute(route.pattern)) return { visited: false, reason: 'internal' }
  if (!route.methods.includes('GET')) return { visited: false, reason: 'not GET' }
  if (/\.[a-z0-9]+$/i.test(route.pattern)) return { visited: false, reason: 'file' }
  if (/[:*]/.test(route.pattern)) {
    const listed = doctor.visit.some((url) => patternRegex(route.pattern).test(url))
    return listed
      ? { visited: true, reason: 'listed in doctor.visit' }
      : { visited: false, reason: 'has parameters' }
  }
  if (doctor.skip.some((pattern) => matchesPattern(route.pattern, pattern)))
    return { visited: false, reason: 'in doctor.skip' }
  return { visited: true, reason: '' }
}

/** The URLs `livewire:doctor` renders. */
export function doctorUrls(
  routes: Array<{ pattern: string; methods: string[] }>,
  doctor: { skip: string[]; visit: string[] }
): string[] {
  const urls = routes
    .filter((route) => !/[:*]/.test(route.pattern))
    .filter((route) => doctorCoverage(route, { ...doctor, skip: [] }).visited)
    .map((route) => route.pattern)
  const all = [...new Set([...urls, ...doctor.visit])]
  return all.filter((url) => !doctor.skip.some((pattern) => matchesPattern(url, pattern)))
}

function patternRegex(pattern: string) {
  const source = pattern
    .split('/')
    .map((part) =>
      part === '*'
        ? '.*'
        : part.startsWith(':')
          ? part.endsWith('?')
            ? '[^/]*'
            : '[^/]+'
          : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    )
    .join('/')
  return new RegExp(`^${source}$`)
}

export interface RouteRow {
  methods: string[]
  pattern: string
  name: string
  domain: string
  handler: string
  /** Source file of a controller, relative to the app root, when found. */
  file: string | null
  middleware: string[]
  internal: boolean
  doctor: { visited: boolean; reason: string }
}

/**
 * Turns an import alias such as `#controllers/users_controller` into the
 * TypeScript file it points at, using the app's package.json `imports`.
 */
export function resolveAlias(appRoot: string, specifier: string): string | null {
  if (!specifier.startsWith('#')) return null
  let imports: Record<string, string> = {}
  try {
    imports = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf-8')).imports ?? {}
  } catch {
    return null
  }
  for (const [key, target] of Object.entries(imports)) {
    if (typeof target !== 'string') continue
    let path: string | null = null
    if (key.endsWith('/*') && specifier.startsWith(key.slice(0, -1)))
      path = target.replace('*', specifier.slice(key.length - 1))
    else if (key === specifier) path = target
    if (!path) continue
    const relative = path.replace(/^\.\//, '')
    for (const candidate of [relative.replace(/\.js$/, '.ts'), relative]) {
      if (existsSync(join(appRoot, candidate))) return candidate
    }
  }
  return null
}

/** Every route of the router, the way the Routes tab shows them. */
export async function listRoutes(
  router: { toJSON(): Record<string, any[]> },
  options: { appRoot: string; doctor: { skip: string[]; visit: string[] } }
): Promise<RouteRow[]> {
  const rows: RouteRow[] = []
  for (const [domain, routes] of Object.entries(router.toJSON())) {
    for (const route of routes) {
      const methods = (route.methods as string[]).filter((method) => method !== 'HEAD')
      let handler = 'closure'
      let file: string | null = null
      try {
        const info: any = await routeInfo(route)
        if (info.type === 'controller') {
          const module = String(info.moduleNameOrPath ?? '')
          handler = `${module.replace(/^#controllers\//, '')}.${info.method ?? 'handle'}`
          file = resolveAlias(options.appRoot, module)
        } else if (info.name && info.name !== 'closure') {
          handler = info.name
        }
      } catch {}
      const middleware: string[] = []
      try {
        for (const one of route.middleware?.all?.() ?? []) {
          const info: any = await middlewareInfo(one)
          if (info.type === 'global') continue
          middleware.push(info.name ?? info.type)
        }
      } catch {}
      rows.push({
        methods,
        pattern: route.pattern,
        name: route.name ?? '',
        domain,
        handler,
        file,
        middleware,
        internal: isInternalRoute(route.pattern),
        doctor: doctorCoverage({ pattern: route.pattern, methods }, options.doctor),
      })
    }
  }
  return rows
}
