import { test } from '@japa/runner'
import { ComponentRegistry, ComponentNotFoundException } from '../src/component_registry.js'
import { setupApp } from './helpers.js'
import type { Config } from '../src/define_config.js'
import type { ComponentConstructor } from '../src/types.js'

class FakeComponent {}

test.group('ComponentRegistry - register/resolve/clear', () => {
  test('resolve() returns a class registered via register()', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    registry.register('fake', FakeComponent as unknown as ComponentConstructor)

    const Resolved = await registry.resolve('fake')
    assert.equal(Resolved, FakeComponent)
  })

  test('resolve() throws ComponentNotFoundException for an unregistered name', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    await assert.rejects(async () => {
      await registry.resolve('totally-unknown-component')
    }, /Livewire component not found for totally-unknown-component/)
  })

  test('ComponentNotFoundException has correct name and message', async ({ assert }) => {
    const error = new ComponentNotFoundException('my-component')

    assert.equal(error.name, 'ComponentNotFoundException')
    assert.equal(error.message, 'Livewire component not found for my-component')
    assert.instanceOf(error, Error)
  })

  test('clear() empties the registry so resolve() throws again', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    registry.register('fake', FakeComponent as unknown as ComponentConstructor)
    assert.equal(await registry.resolve('fake'), FakeComponent)

    registry.clear()

    await assert.rejects(async () => {
      await registry.resolve('fake')
    }, ComponentNotFoundException)
  })

  test('register() overwrites an existing entry under the same name', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    class FirstComponent {}
    class SecondComponent {}

    registry.register('overwrite-me', FirstComponent as unknown as ComponentConstructor)
    registry.register('overwrite-me', SecondComponent as unknown as ComponentConstructor)

    const Resolved = await registry.resolve('overwrite-me')
    assert.equal(Resolved, SecondComponent)
    assert.notEqual(Resolved, FirstComponent)
  })
})

test.group('ComponentRegistry - resolve() class file', () => {
  test('resolve() imports and returns a real class file from disk', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/registry_resolve_fixture_one.ts',
      `export default class RegistryResolveFixtureOne {\n  static marker = 'registry-resolve-fixture-one'\n}\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-resolve-fixture-one')) as any

    assert.equal(Resolved.marker, 'registry-resolve-fixture-one')
  })

  test('resolve() falls through to the edge fallback when the class file has no default export', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/registry_no_default_export_fixture.ts',
      `export class RegistryNoDefaultExportFixture {\n  static marker = 'should-not-be-used'\n}\n`
    )
    await fs.create(
      'resources/views/livewire/registry_no_default_export_fixture.edge',
      [
        '<script server>',
        'export default class RegistryNoDefaultExportFixtureEdge {',
        "  static marker = 'registry-no-default-export-fixture-edge'",
        '}',
        '</script>',
        '<div>edge fallback used</div>',
        '',
      ].join('\n')
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-no-default-export-fixture')) as any

    assert.equal(Resolved.marker, 'registry-no-default-export-fixture-edge')
  })

  test('resolve() finds a class file via the /index.ts directory variant', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/registry_resolve_index_fixture/index.ts',
      `export default class RegistryResolveIndexFixture {\n  static marker = 'registry-resolve-index-fixture'\n}\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-resolve-index-fixture')) as any

    assert.equal(Resolved.marker, 'registry-resolve-index-fixture')
  })

  test('resolve() resolves nested directory component via slash, dot, kebab, and snake notations', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/settings/update_profile_information.ts',
      `export default class UpdateProfileInformation {\n  static marker = 'update-profile-information'\n}\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isTrue(registry.has('settings/update_profile_information'))
    assert.isTrue(registry.has('settings.update_profile_information'))
    assert.isTrue(registry.has('settings.update-profile-information'))
    assert.isTrue(registry.has('settings/update-profile-information'))

    const r1 = (await registry.resolve('settings/update_profile_information')) as any
    const r2 = (await registry.resolve('settings.update_profile_information')) as any
    const r3 = (await registry.resolve('settings.update-profile-information')) as any
    const r4 = (await registry.resolve('settings/update-profile-information')) as any

    assert.equal(r1.marker, 'update-profile-information')
    assert.equal(r2.marker, 'update-profile-information')
    assert.equal(r3.marker, 'update-profile-information')
    assert.equal(r4.marker, 'update-profile-information')
  })

  test('resolve() preserves an explicitly snake_case component name', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/browser_e2e_counter.ts',
      `export default class BrowserE2eCounter {\n  static marker = 'browser-e2e-counter'\n}\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('browser_e2e_counter')) as any

    assert.equal(Resolved.marker, 'browser-e2e-counter')
  })
})

test.group('ComponentRegistry - custom class_namespace', () => {
  test('resolve() honors a custom class_namespace instead of the hardcoded app/livewire', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    // Decoy at the old hardcoded default location — proves resolve() isn't
    // just falling back to app/livewire regardless of config.
    await fs.create(
      'app/livewire/registry_custom_namespace_fixture.ts',
      `export default class RegistryCustomNamespaceFixtureDecoy {\n  static marker = 'decoy-should-not-be-used'\n}\n`
    )
    await fs.create(
      'custom/components/registry_custom_namespace_fixture.ts',
      `export default class RegistryCustomNamespaceFixture {\n  static marker = 'registry-custom-namespace-fixture'\n}\n`
    )

    app.config.set('livewire.class_namespace', 'custom/components')
    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-custom-namespace-fixture')) as any

    assert.equal(Resolved.marker, 'registry-custom-namespace-fixture')
  })

  test('has() honors a custom class_namespace instead of the hardcoded app/livewire', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'custom/components/registry_custom_namespace_has_fixture.ts',
      `export default class RegistryCustomNamespaceHasFixture {}\n`
    )

    app.config.set('livewire.class_namespace', 'custom/components')
    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isTrue(registry.has('registry-custom-namespace-has-fixture'))
  })

  test('has() returns false under a custom class_namespace when the file only exists at the old default location', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/registry_custom_namespace_negative_fixture.ts',
      `export default class RegistryCustomNamespaceNegativeFixture {}\n`
    )

    app.config.set('livewire.class_namespace', 'custom/components')
    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isFalse(registry.has('registry-custom-namespace-negative-fixture'))
  })
})

test.group('ComponentRegistry - custom view_namespace', () => {
  test('resolve() honors a custom view_namespace instead of the hardcoded resources/views/livewire', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    // Decoy at the old hardcoded default location — proves resolve() isn't
    // just falling back to resources/views/livewire regardless of config.
    await fs.create(
      'resources/views/livewire/registry_custom_view_namespace_fixture.edge',
      `<script server>\nexport default class {\n  async render() { return this.view.renderRaw('<div>decoy</div>') }\n}\n</script>\n`
    )
    await fs.create(
      'custom/views/livewire/registry_custom_view_namespace_fixture.edge',
      `<script server>\nexport default class {\n  async render() { return this.view.renderRaw('<div>custom-namespace</div>') }\n}\n</script>\n`
    )

    app.config.set('livewire.view_namespace', 'custom/views/livewire')
    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-custom-view-namespace-fixture')) as any

    assert.isFunction(Resolved)
  })

  test('has() honors a custom view_namespace instead of the hardcoded resources/views/livewire', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'custom/views/livewire/registry_custom_view_namespace_has_fixture.edge',
      `<script server>\nexport default class {\n  async render() { return this.view.renderRaw('<div></div>') }\n}\n</script>\n`
    )

    app.config.set('livewire.view_namespace', 'custom/views/livewire')
    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isTrue(registry.has('registry-custom-view-namespace-has-fixture'))
  })

  test('has() returns false under a custom view_namespace when the file only exists at the old default location', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'resources/views/livewire/registry_custom_view_namespace_negative_fixture.edge',
      `<script server>\nexport default class {\n  async render() { return this.view.renderRaw('<div></div>') }\n}\n</script>\n`
    )

    app.config.set('livewire.view_namespace', 'custom/views/livewire')
    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isFalse(registry.has('registry-custom-view-namespace-negative-fixture'))
  })
})

test.group('ComponentRegistry - has()', () => {
  test('has() returns true for a registered component', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    registry.register('registered-fake', FakeComponent as unknown as ComponentConstructor)

    assert.isTrue(registry.has('registered-fake'))
  })

  test('has() returns false for a totally unknown name', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isFalse(registry.has('nothing-matches-this-name'))
  })

  test('has() returns true when a real class file exists on disk (no registration)', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'app/livewire/registry_has_fixture.ts',
      `export default class RegistryHasFixture {}\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isTrue(registry.has('registry-has-fixture'))
  })

  test('has() returns true when a real .edge single-file component exists on disk', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'resources/views/livewire/registry_has_edge_fixture.edge',
      `<script server>\nexport default class RegistryHasEdgeFixture {}\n</script>\n<div></div>\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    assert.isTrue(registry.has('registry-has-edge-fixture'))
  })
})

test.group('ComponentRegistry - resolve() single-file edge component', () => {
  test('resolve() builds and returns a class from a .edge single-file component', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'resources/views/livewire/registry_resolve_edge_fixture.edge',
      [
        '<script server>',
        'export default class RegistryResolveEdgeFixture {',
        "  static marker = 'registry-resolve-edge-fixture'",
        '}',
        '</script>',
        '<div>edge fixture template</div>',
        '',
      ].join('\n')
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-resolve-edge-fixture')) as any

    assert.equal(Resolved.marker, 'registry-resolve-edge-fixture')
    assert.equal(Resolved.prototype.render(), '<div>edge fixture template</div>')
  })

  test('resolve() builds a class from the /index.edge directory variant of a single-file component', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    await fs.create(
      'resources/views/livewire/registry_resolve_index_edge_fixture/index.edge',
      [
        '<script server>',
        'export default class RegistryResolveIndexEdgeFixture {',
        "  static marker = 'registry-resolve-index-edge-fixture'",
        '}',
        '</script>',
        '<div>index edge fixture template</div>',
        '',
      ].join('\n')
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const Resolved = (await registry.resolve('registry-resolve-index-edge-fixture')) as any

    assert.equal(Resolved.marker, 'registry-resolve-index-edge-fixture')
    assert.equal(Resolved.prototype.render(), '<div>index edge fixture template</div>')
  })
})

test.group('ComponentRegistry - resolve() production caching', () => {
  test('resolve() caches the resolved class in production so a later resolve() does not re-read disk', async ({
    assert,
    cleanup,
    fs,
  }) => {
    await fs.create(
      'app/livewire/registry_prod_cache_fixture.ts',
      `export default class RegistryProdCacheFixture {\n  static marker = 'registry-prod-cache-fixture'\n}\n`
    )

    const originalNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    const { app } = await setupApp()
    process.env.NODE_ENV = originalNodeEnv
    cleanup(() => app.terminate())

    assert.isTrue(app.inProduction)

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const first = (await registry.resolve('registry-prod-cache-fixture')) as any
    assert.equal(first.marker, 'registry-prod-cache-fixture')

    // Remove the fixture from disk — if resolve() truly cached the class,
    // a second resolve() must still succeed without touching the filesystem.
    await fs.remove('app/livewire/registry_prod_cache_fixture.ts')

    const second = (await registry.resolve('registry-prod-cache-fixture')) as any
    assert.equal(second, first)
  })

  test('resolve() does not cache outside production, so removing the file makes a later resolve() fail', async ({
    assert,
    cleanup,
    fs,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    assert.isFalse(app.inProduction)

    await fs.create(
      'app/livewire/registry_no_cache_fixture.ts',
      `export default class RegistryNoCacheFixture {\n  static marker = 'registry-no-cache-fixture'\n}\n`
    )

    const config = app.config.get<Config>('livewire')
    const registry = new ComponentRegistry(app, config)

    const first = (await registry.resolve('registry-no-cache-fixture')) as any
    assert.equal(first.marker, 'registry-no-cache-fixture')

    await fs.remove('app/livewire/registry_no_cache_fixture.ts')

    await assert.rejects(async () => {
      await registry.resolve('registry-no-cache-fixture')
    }, ComponentNotFoundException)
  })
})

test.group('ComponentRegistry - package entrypoint exports', () => {
  test('ComponentNotFoundException is exported from the package entrypoint', async ({ assert }) => {
    const { ComponentNotFoundException: FromEntrypoint } = await import('../index.js')

    assert.equal(FromEntrypoint, ComponentNotFoundException)

    const error = new FromEntrypoint('some-component')
    assert.instanceOf(error, Error)
    assert.equal(error.name, 'ComponentNotFoundException')
  })
})
