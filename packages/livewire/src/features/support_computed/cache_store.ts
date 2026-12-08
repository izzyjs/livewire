export interface CacheStore {
  get(key: string): Promise<unknown | undefined>
  set(key: string, value: unknown, seconds?: number): Promise<void>
  delete(key: string): Promise<void>
  clear(): Promise<void>
}

interface CacheEntry {
  value: unknown
  expiresAt?: number
}

export class MemoryCacheStore implements CacheStore {
  private store = new Map<string, CacheEntry>()

  async get(key: string): Promise<unknown | undefined> {
    const entry = this.store.get(key)
    if (!entry) return undefined

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return undefined
    }

    return entry.value
  }

  async set(key: string, value: unknown, seconds?: number): Promise<void> {
    const expiresAt = seconds ? Date.now() + seconds * 1000 : undefined
    this.store.set(key, { value, expiresAt })
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key)
  }

  async clear(): Promise<void> {
    this.store.clear()
  }
}

export const defaultCacheStore = new MemoryCacheStore()
