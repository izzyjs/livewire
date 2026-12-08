import { test } from '@japa/runner'
import { defineConfig, resolveCspNonce } from '../../../src/define_config.js'

test.group('CSP nonce config', () => {
  test('resolveCspNonce returns undefined when no nonce configured', ({ assert }) => {
    const config = defineConfig({})
    assert.isUndefined(resolveCspNonce(config))
  })

  test('resolveCspNonce returns static nonce string', ({ assert }) => {
    const config = defineConfig({
      csp: { nonce: 'test-nonce-123' },
    })
    assert.equal(resolveCspNonce(config), 'test-nonce-123')
  })

  test('resolveCspNonce calls nonce function', ({ assert }) => {
    const config = defineConfig({
      csp: { nonce: () => 'dynamic-nonce-456' },
    })
    assert.equal(resolveCspNonce(config), 'dynamic-nonce-456')
  })

  test('defineConfig merges csp config with defaults', ({ assert }) => {
    const config = defineConfig({
      csp: { nonce: 'my-nonce' },
    })
    assert.equal(config.csp.nonce, 'my-nonce')
    // Other defaults should still be present
    assert.equal(config.class_namespace, 'app/livewire')
    assert.equal(config.injectAssets, true)
  })

  test('defineConfig preserves defaults when csp not provided', ({ assert }) => {
    const config = defineConfig({})
    assert.isUndefined(config.csp.nonce)
  })
})
