import type { LivewireManifest } from './types.js'

export function serializeManifest(manifest: LivewireManifest): string {
  return JSON.stringify(manifest, null, 2) + '\n'
}
