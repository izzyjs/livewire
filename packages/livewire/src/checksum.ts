import { createHmac, timingSafeEqual } from 'node:crypto'
import debug from './debug.js'

class CorruptComponentPayloadException extends Error {
  constructor() {
    super(`Livewire encountered corrupt data when trying to hydrate a component.
Ensure that the [name, id, data] of the Livewire component wasn't tampered with between requests.`)
    this.name = 'CorruptComponentPayloadException'
  }
}

export class Checksum {
  constructor(private key: string) {
    // Never log the key, not even a prefix of it
    debug('Checksum initialized')
  }

  verify(snapshot: any) {
    const checksum = snapshot['checksum']

    delete snapshot['checksum']

    const generated = this.generate(snapshot)
    const checksumBuf = typeof checksum === 'string' ? Buffer.from(checksum) : null
    const generatedBuf = Buffer.from(generated)
    const matches =
      checksumBuf !== null &&
      checksumBuf.length === generatedBuf.length &&
      timingSafeEqual(checksumBuf, generatedBuf)

    debug('Checksum verify: match=%s', matches)

    if (!matches) {
      throw new CorruptComponentPayloadException()
    }
  }

  generate(snapshot: any) {
    // memo.children is left out, as in Livewire: the client rewrites it from
    // the DOM before every request (getEncodedSnapshotWithLatestChildrenMergedIn)
    // and it is only used to stub children that are still on the page.
    const memo = snapshot?.memo
    if (memo && typeof memo === 'object' && 'children' in memo) {
      const rest = { ...memo }
      delete rest.children
      snapshot = { ...snapshot, memo: rest }
    }
    const json = JSON.stringify(snapshot)
    return createHmac('sha256', this.key).update(json).digest('hex')
  }
}
