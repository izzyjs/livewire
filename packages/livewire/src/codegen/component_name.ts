import string from '@adonisjs/core/helpers/string'

/** Match the snake-case filesystem normalization used by ComponentRegistry. */
export function normalizeComponentSegment(segment: string): string {
  return /^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(segment) ? segment : string.snakeCase(segment)
}

/** Normalize the name exactly as router.livewire does before mounting it. */
export function normalizeRuntimeComponentName(name: string): string {
  return name.replace(/^\/+|\/+$/g, '').replace(/\//g, '.')
}

/** Derive the conventional public name for a component source path. */
export function componentNameFromSource(path: string): string {
  return path
    .split('/')
    .map((segment) => normalizeComponentSegment(segment).replace(/_/g, '-'))
    .join('.')
}

/** Match public kebab/snake names against the snake_case filesystem lookup used at runtime. */
export function componentLookupKey(name: string): string {
  return normalizeRuntimeComponentName(name).split('.').map(normalizeComponentSegment).join('.')
}
