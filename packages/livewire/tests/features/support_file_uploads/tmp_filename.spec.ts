import { test } from '@japa/runner'
import {
  encodeTmpFilename,
  decodeTmpFilename,
  assertValidTmpFilename,
} from '../../../src/features/support_file_uploads/tmp_filename.js'

test.group('tmp filename codec', () => {
  test('round-trips the original client name and extension', ({ assert }) => {
    const tmpName = encodeTmpFilename('My Résumé (draft).pdf')
    const { originalClientName, extension } = decodeTmpFilename(tmpName)

    assert.equal(originalClientName, 'My Résumé (draft).pdf')
    assert.equal(extension, 'pdf')
  })

  test('generated filename is filesystem-safe and ends with the real extension', ({ assert }) => {
    const tmpName = encodeTmpFilename('weird name/with:chars*.png')

    assert.match(tmpName, /^[a-zA-Z0-9._-]+\.png$/)
  })

  test('two calls for the same original name produce different filenames', ({ assert }) => {
    const a = encodeTmpFilename('same.txt')
    const b = encodeTmpFilename('same.txt')

    assert.notEqual(a, b)
  })

  test('handles a filename with no extension', ({ assert }) => {
    const tmpName = encodeTmpFilename('README')
    const { originalClientName, extension } = decodeTmpFilename(tmpName)

    assert.equal(originalClientName, 'README')
    assert.equal(extension, '')
  })

  test('sanitizes weird-character extensions so the result always passes assertValidTmpFilename', ({
    assert,
  }) => {
    const weirdNames = [
      'notes.md~',
      'file.c++',
      'Report.PDF ',
      'photo.pñg', // non-ASCII byte in the extension
    ]

    for (const original of weirdNames) {
      const tmpName = encodeTmpFilename(original)
      assert.doesNotThrow(() => assertValidTmpFilename(tmpName))
    }
  })

  test('sanitized extension only keeps [a-zA-Z0-9] characters', ({ assert }) => {
    const tmpName = encodeTmpFilename('file.c++')
    const { extension } = decodeTmpFilename(tmpName)

    assert.equal(extension, 'c')
  })

  test('an extension that sanitizes to nothing is treated as no extension', ({ assert }) => {
    const tmpName = encodeTmpFilename('archive.~~~')
    const { originalClientName, extension } = decodeTmpFilename(tmpName)

    assert.equal(originalClientName, 'archive.~~~')
    assert.equal(extension, '')
    assert.doesNotThrow(() => assertValidTmpFilename(tmpName))
  })
})
