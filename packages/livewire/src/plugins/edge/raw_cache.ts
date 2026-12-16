/**
 * Edge caches templates loaded from disk, but compiles `renderRaw()` source
 * from scratch on every call. Livewire components commonly render inline
 * templates (`this.view.renderRaw(`...`)`), so every request paid the full
 * tokenize + parse + Livewire processors + `new Function` cost again.
 *
 * The compiled function depends only on the source and the template path
 * (and the processors, which are fixed once the app boots), so it is safe to
 * reuse. The cache is per Edge compiler and bounded: a component that builds
 * a different source string on every render (interpolating data into the
 * template itself) evicts old entries instead of growing memory.
 */

const PATCHED = Symbol.for('livewire.rawCompileCache')
export const RAW_COMPILE_CACHE_LIMIT = 500

type RawCompiler = {
  compileRaw(contents: string, templatePath?: string): any
  [PATCHED]?: true
}

function cacheCompileRaw(compiler: RawCompiler | undefined) {
  if (!compiler || typeof compiler.compileRaw !== 'function' || compiler[PATCHED]) return

  const original = compiler.compileRaw.bind(compiler)
  const cache = new Map<string, any>()

  compiler.compileRaw = (contents: string, templatePath?: string) => {
    const key = `${templatePath ?? ''}\u0000${contents}`
    const hit = cache.get(key)
    if (hit) {
      // Refresh recency (Map keeps insertion order)
      cache.delete(key)
      cache.set(key, hit)
      return hit
    }

    const compiled = original(contents, templatePath)
    cache.set(key, compiled)
    if (cache.size > RAW_COMPILE_CACHE_LIMIT) {
      cache.delete(cache.keys().next().value!)
    }
    return compiled
  }
  compiler[PATCHED] = true
}

export function enableRawCompileCache(edge: { compiler?: any; asyncCompiler?: any }) {
  cacheCompileRaw(edge.compiler)
  cacheCompileRaw(edge.asyncCompiler)
}
