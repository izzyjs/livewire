/**
 * A single named slot's captured content, ready to be output into a
 * template — wrapped in HTML comment fragment markers the client
 * (assets/livewire.js) already knows how to morph.
 * PHP parity: Slot
 */
export class Slot {
  constructor(
    public name: string,
    public content: string,
    public componentId: string,
    public parentComponentId: string | null = null
  ) {}

  getName(): string {
    return this.name
  }

  getComponentId(): string {
    return this.componentId
  }

  getParentId(): string | null {
    return this.parentComponentId
  }

  toHtml(): string {
    const metadata: Record<string, string> = {
      name: this.name,
      type: 'slot',
      id: this.componentId,
      token: String(crc32(this.name + this.componentId + (this.parentComponentId ?? ''))),
      mode: 'morph',
    }
    if (this.parentComponentId) {
      metadata.parent = this.parentComponentId
    }

    return wrapWithFragmentMarkers(this.content, metadata)
  }

  toString(): string {
    return this.toHtml()
  }
}

/**
 * Encodes fragment metadata exactly like PHP's crc32()-based token and
 * `key=value|key2=value2` format — the client's parser
 * (assets/livewire.js:6653,6660) expects this exact shape.
 * PHP parity: Slot::wrapWithFragmentMarkers / encodeFragmentMetadata
 */
export function wrapWithFragmentMarkers(output: string, metadata: Record<string, string>): string {
  const encoded = Object.entries(metadata)
    .map(([key, value]) => `${key}=${value}`)
    .join('|')

  return `<!--[if FRAGMENT:${encoded}]><![endif]-->${output}<!--[if ENDFRAGMENT:${encoded}]><![endif]-->`
}

/**
 * Minimal crc32 implementation matching PHP's crc32() output for the
 * exact same input string — the client only needs matching opening/closing
 * tokens, not a specific hash algorithm, but this mirrors PHP for parity.
 * PHP parity: crc32()
 */
export function crc32(str: string): number {
  let crc = 0xffffffff
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i)
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}
