import { test } from '@japa/runner'
import { fileURLToPath } from 'node:url'
import { scanComponent } from '../../src/codegen/component_scanner.js'
import { serializeManifest } from '../../src/codegen/manifest.js'

function fixture(name: string) {
  return fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
}

test.group('component contract scanner', () => {
  test('scans class props, methods, and @on payloads', async ({ assert }) => {
    const contract = await scanComponent(fixture('counter.ts'), 'counter')

    assert.deepEqual(contract.props.count, { text: 'number', kind: 'known' })
    assert.deepEqual(contract.methods.resetCounter, [{ text: 'number', kind: 'known' }])
    assert.deepEqual(contract.events.selected, { text: '{ id: number }', kind: 'known' })
    assert.notProperty(contract.props, 'secret')
    assert.notProperty(contract.methods, 'mount')
  }).timeout(15_000)

  test('scans an SFC server block and registers pure Edge template safely', async ({ assert }) => {
    const profile = await scanComponent(fixture('profile.edge'), 'profile')
    const pure = await scanComponent(fixture('pure.edge'), 'pure')

    assert.equal(profile.props.name.text, 'string')
    assert.deepEqual(pure.methods, {})
  }).timeout(15_000)

  test('serializes manifests with a trailing newline', ({ assert }) => {
    assert.equal(
      serializeManifest({ schemaVersion: 1, components: {}, routes: {} }),
      '{\n  "schemaVersion": 1,\n  "components": {},\n  "routes": {}\n}\n'
    )
  })
})
