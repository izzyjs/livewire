import { wrapWithFragmentMarkers, crc32 } from './slot.js'

/**
 * An empty stand-in for a slot whose owning child component's render was
 * skipped (NestingComponents' skip-render optimization) — tells the client
 * "this fragment didn't change, don't touch it" via mode: 'skip' instead of
 * sending the slot's actual content again.
 * PHP parity: PlaceholderSlot
 */
export class PlaceholderSlot {
  constructor(
    public name: string,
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
      mode: 'skip',
    }
    if (this.parentComponentId) {
      metadata.parent = this.parentComponentId
    }

    return wrapWithFragmentMarkers('', metadata)
  }
}
