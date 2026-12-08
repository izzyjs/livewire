import { randomUUID } from 'node:crypto'

/**
 * Encodes the original client filename into a random, filesystem-safe tmp
 * filename, so the dehydrate/hydrate round-trip needs zero extra snapshot
 * state to recover it later (same trick PHP's TemporaryUploadedFile uses,
 * embedding metadata in the filename rather than a sidecar).
 * PHP parity: TemporaryUploadedFile's temp-name generation
 */
export function encodeTmpFilename(originalClientName: string): string {
  const lastDot = originalClientName.lastIndexOf('.')
  const rawExtension = lastDot === -1 ? '' : originalClientName.slice(lastDot + 1)
  // Sanitize down to what assertValidTmpFilename's regex accepts, so anything this
  // function produces is guaranteed to pass the guard by construction — client
  // filenames may carry extensions with arbitrary bytes (`notes.md~`, `file.c++`,
  // trailing spaces, non-ASCII, ...) that must not leak into the tmp filename.
  const extension = rawExtension.replace(/[^a-zA-Z0-9]/g, '')
  const nameB64Url = Buffer.from(originalClientName, 'utf-8')
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

  const random = randomUUID().replace(/-/g, '')

  return extension ? `${random}-meta${nameB64Url}.${extension}` : `${random}-meta${nameB64Url}`
}

const VALID_TMP_FILENAME_REGEX = /^([a-f0-9]{32})-meta([A-Za-z0-9_-]+)(?:\.([a-zA-Z0-9]+))?$/

/**
 * Defense-in-depth guard: throws if the given tmp filename is malformed or contains
 * potential path-traversal sequence.
 */
export function assertValidTmpFilename(name: string): void {
  if (typeof name !== 'string' || !VALID_TMP_FILENAME_REGEX.test(name)) {
    throw new Error(`Invalid tmp filename format: "${name}"`)
  }
}

/**
 * Inverse of encodeTmpFilename — recovers the original client filename and
 * extension from a generated tmp filename.
 */
export function decodeTmpFilename(tmpFilename: string): {
  originalClientName: string
  extension: string
} {
  const match = tmpFilename.match(VALID_TMP_FILENAME_REGEX)

  if (!match) {
    throw new Error(`Cannot decode tmp filename: "${tmpFilename}" is not a recognized format`)
  }

  const [, , nameB64Url, extension = ''] = match
  const nameB64 = nameB64Url.replaceAll('-', '+').replaceAll('_', '/')
  const originalClientName = Buffer.from(nameB64, 'base64').toString('utf-8')

  return { originalClientName, extension }
}
