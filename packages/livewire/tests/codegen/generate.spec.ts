import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import ts from 'typescript'
import { generateLivewireContract } from '../../src/codegen/generate.js'
import generateLivewireContractHook from '../../assembler_hooks/generate_livewire_contract.js'

function fixture(path: string) {
  return fileURLToPath(new URL(`./fixtures/${path}`, import.meta.url))
}

async function fixtureApp(fs: {
  baseUrl: URL
  create(path: string, contents: string): Promise<void>
}) {
  await Promise.all([
    fs.create('start/routes.ts', await readFile(fixture('start/routes.ts'), 'utf8')),
    fs.create(
      'app/livewire/counter.ts',
      [
        "import { Component } from 'adonisjs-livewire'",
        '',
        'export default class Counter extends Component {',
        '  count: number = 0',
        '  increment() {}',
        '}',
        '',
      ].join('\n')
    ),
  ])

  return {
    appRoot: fs.baseUrl,
    classNamespace: 'app/livewire',
    viewNamespace: 'resources/views/livewire',
    routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
  }
}

test.group('Livewire contract generation', () => {
  test('writes schema v1 JSON and declarations with root route mapping', async ({ assert, fs }) => {
    const output = await generateLivewireContract(await fixtureApp(fs))
    const manifest = JSON.parse(await readFile(output.manifestPath, 'utf8'))
    const types = await readFile(output.declarationsPath, 'utf8')

    assert.deepEqual(manifest.routes, { 'counter.page': 'counter' })
    assert.equal(manifest.schemaVersion, 1)
    assert.include(types, "'counter.page': 'counter'")
    assert.include(types, 'interface LivewireComponents')

    const repeated = await generateLivewireContract(await fixtureApp(fs))
    assert.equal(
      await readFile(repeated.manifestPath, 'utf8'),
      await readFile(output.manifestPath, 'utf8')
    )
    assert.equal(
      await readFile(repeated.declarationsPath, 'utf8'),
      await readFile(output.declarationsPath, 'utf8')
    )
  }).timeout(60_000)

  test('runs from the real Assembler init hook parent contract', async ({ assert, fs }) => {
    await fixtureApp(fs)

    await generateLivewireContractHook({ cwd: fs.baseUrl })

    assert.equal(
      JSON.parse(
        await readFile(
          fileURLToPath(new URL('.adonisjs/livewire/components.json', fs.baseUrl)),
          'utf8'
        )
      ).routes['counter.page'],
      'counter'
    )
  }).timeout(60_000)

  test('the Assembler hook honors the consumer Livewire namespaces', async ({ assert, fs }) => {
    await Promise.all([
      fs.create(
        'config/livewire.ts',
        [
          'export default {',
          "  class_namespace: 'domain/components',",
          "  view_namespace: 'resources/livewire_views',",
          '}',
          '',
        ].join('\n')
      ),
      fs.create('start/routes.ts', ''),
      fs.create(
        'domain/components/admin_counter.ts',
        'export default class AdminCounter { count = 0 }\n'
      ),
      fs.create(
        'resources/livewire_views/system_status.edge',
        [
          '<script server>',
          'export default class SystemStatus { healthy = true }',
          '</script>',
          '<p>Status</p>',
          '',
        ].join('\n')
      ),
      fs.create(
        'app/livewire/default_counter.ts',
        'export default class DefaultCounter { count = 0 }\n'
      ),
    ])

    await generateLivewireContractHook({ cwd: fs.baseUrl })

    const manifest = JSON.parse(
      await readFile(
        fileURLToPath(new URL('.adonisjs/livewire/components.json', fs.baseUrl)),
        'utf8'
      )
    )
    assert.equal(manifest.components['admin-counter'].source, 'domain/components/admin_counter.ts')
    assert.equal(
      manifest.components['system-status'].source,
      'resources/livewire_views/system_status.edge'
    )
    assert.isFalse(Object.hasOwn(manifest.components, 'default-counter'))
  }).timeout(60_000)

  test('preserves distinct runtime route identities for index fallbacks and explicit names', async ({
    assert,
    fs,
  }) => {
    await Promise.all([
      fs.create(
        'start/routes.ts',
        [
          "import router from '@adonisjs/core/services/router'",
          "router.livewire('/organizations').as('organizations.default')",
          "router.livewire('/organizations-explicit', 'organizations/index').as('organizations.explicit')",
          "router.livewire('/css-scope-test', 'css-scope-test').as('css-scope-test')",
          '',
        ].join('\n')
      ),
      fs.create(
        'app/livewire/organizations/index.ts',
        "export default class OrganizationsIndex { search = '' }\n"
      ),
      fs.create(
        'app/livewire/css_scope_test.ts',
        'export default class CssScopeTest { scoped = true }\n'
      ),
      fs.create(
        'app/livewire/css_scope_test/counter.ts',
        'export default class CssScopeCounter { count = 0 }\n'
      ),
    ])

    const output = await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })
    const manifest = JSON.parse(await readFile(output.manifestPath, 'utf8'))
    const types = await readFile(output.declarationsPath, 'utf8')

    assert.equal(manifest.routes['organizations.default'], 'organizations')
    assert.equal(manifest.routes['organizations.explicit'], 'organizations.index')
    assert.isTrue(Object.hasOwn(manifest.components, manifest.routes['organizations.default']))
    assert.isTrue(Object.hasOwn(manifest.components, manifest.routes['organizations.explicit']))
    assert.equal(manifest.components.organizations.name, 'organizations')
    assert.equal(manifest.components.organizations.source, 'app/livewire/organizations/index.ts')
    assert.equal(manifest.routes['css-scope-test'], 'css-scope-test')
    assert.isTrue(Object.hasOwn(manifest.components, manifest.routes['css-scope-test']))
    assert.isTrue(Object.hasOwn(manifest.components, 'css-scope-test.counter'))
    assert.equal(
      manifest.components['organizations.index'].source,
      'app/livewire/organizations/index.ts'
    )
    assert.include(types, "'organizations.default': 'organizations'")
    assert.include(types, "'organizations': {")
  }).timeout(60_000)

  test('preserves snake-case digit adjacency when deriving public component names', async ({
    assert,
    fs,
  }) => {
    await Promise.all([
      fs.create('start/routes.ts', ''),
      fs.create(
        'app/livewire/oauth2_client.ts',
        'export default class Oauth2Client { connected = false }\n'
      ),
    ])

    const output = await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })
    const manifest = JSON.parse(await readFile(output.manifestPath, 'utf8'))

    assert.equal(manifest.components['oauth2-client'].name, 'oauth2-client')
    assert.equal(manifest.components['oauth2-client'].source, 'app/livewire/oauth2_client.ts')
    assert.isFalse(Object.hasOwn(manifest.components, 'oauth-2-client'))
  }).timeout(60_000)

  test('honors consumer strict nullability and path aliases in portable declarations', async ({
    assert,
    fs,
  }) => {
    await Promise.all([
      fs.create(
        'tsconfig.json',
        JSON.stringify(
          {
            compilerOptions: {
              module: 'NodeNext',
              moduleResolution: 'NodeNext',
              strict: true,
              baseUrl: '.',
              paths: { '#types/*': ['app/types/*.ts'] },
            },
            include: ['app/**/*.ts'],
          },
          null,
          2
        )
      ),
      fs.create('start/routes.ts', ''),
      fs.create(
        'app/types/contracts.ts',
        'export type NullableId = number | null\nexport type Profile = { id: NullableId; name: string }\n'
      ),
      fs.create(
        'app/livewire/profile.ts',
        [
          "import type { NullableId, Profile as ProfileData } from '#types/contracts'",
          'export default class Profile {',
          '  selectedId: NullableId = null',
          '  update(profile: ProfileData) { void profile }',
          '}',
          '',
        ].join('\n')
      ),
    ])

    const output = await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })
    const types = await readFile(output.declarationsPath, 'utf8')

    assert.include(types, 'import("#types/contracts").NullableId')
    assert.include(types, 'import("#types/contracts").Profile')
    assert.notInclude(types, "selectedId': unknown")
  }).timeout(60_000)

  test('recursively resolves generic aliases and namespace imports into portable types', async ({
    assert,
    fs,
  }) => {
    await Promise.all([
      fs.create(
        'tsconfig.json',
        JSON.stringify(
          {
            compilerOptions: {
              module: 'NodeNext',
              moduleResolution: 'NodeNext',
              strict: true,
            },
            include: ['app/**/*.ts'],
          },
          null,
          2
        )
      ),
      fs.create('start/routes.ts', ''),
      fs.create(
        'app/types/profile.ts',
        [
          'export type Profile = { id: number; name: string }',
          'export type Box<T> = { value: T }',
          '',
        ].join('\n')
      ),
      fs.create(
        'app/livewire/profile.ts',
        [
          "import type * as ProfileTypes from '../types/profile.js'",
          'type Maybe<T> = T | null',
          'type Selection<T> = Maybe<T>',
          'type SelectedProfile = Selection<ProfileTypes.Profile>',
          'export default class Profile {',
          '  direct: Maybe<ProfileTypes.Profile> = null',
          '  selected: SelectedProfile = null',
          '  boxed!: ProfileTypes.Box<Selection<ProfileTypes.Profile>>',
          '  update(profile: Selection<ProfileTypes.Profile>) { void profile }',
          '}',
          '',
        ].join('\n')
      ),
      fs.create(
        'browser.d.ts',
        [
          "declare module 'adonisjs-livewire/plugins/japa/browser' {",
          '  interface LivewireComponents {}',
          '  interface LivewireRoutes {}',
          '}',
          '',
        ].join('\n')
      ),
    ])

    const output = await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })
    const types = await readFile(output.declarationsPath, 'utf8')

    assert.include(
      types,
      'import("../../app/types/profile.js").Box<import("../../app/types/profile.js").Profile | null>'
    )
    assert.include(types, 'import("../../app/types/profile.js").Profile | null')
    assert.notInclude(types, 'Maybe<')
    assert.notInclude(types, 'Selection<')
    assert.notInclude(types, 'SelectedProfile')
    assert.notInclude(types, 'ProfileTypes.')
    assert.deepEqual(
      diagnosticsFor(
        [fileURLToPath(new URL('browser.d.ts', fs.baseUrl)), output.declarationsPath],
        {
          module: ts.ModuleKind.NodeNext,
          moduleResolution: ts.ModuleResolutionKind.NodeNext,
          noEmit: true,
          strict: true,
        }
      ),
      []
    )
  }).timeout(60_000)

  test('the generated contract is discovered by the default app tsconfig', async ({
    assert,
    fs,
  }) => {
    const livewireIndex = fileURLToPath(new URL('../../build/index.d.ts', import.meta.url))
    const livewireDecorators = fileURLToPath(
      new URL('../../build/src/decorators/index.d.ts', import.meta.url)
    )

    await Promise.all([
      fs.create(
        'tsconfig.json',
        JSON.stringify(
          {
            extends: '@adonisjs/tsconfig/tsconfig.app.json',
            compilerOptions: {
              rootDir: './',
              outDir: './build',
              paths: {
                'adonisjs-livewire': [livewireIndex],
                'adonisjs-livewire/decorators': [livewireDecorators],
              },
            },
          },
          null,
          2
        )
      ),
      fs.create(
        'package.json',
        JSON.stringify(
          {
            name: 'fixture-app',
            type: 'module',
            imports: {
              '#forms/*': './app/forms/*.js',
            },
          },
          null,
          2
        )
      ),
      fs.create('start/routes.ts', await readFile(fixture('start/routes.ts'), 'utf8')),
      fs.create(
        'app/forms/test_form.ts',
        [
          "import { Form, type HasValidate } from 'adonisjs-livewire'",
          "import { validate } from 'adonisjs-livewire/decorators'",
          "import vine from '@vinejs/vine'",
          '',
          'export class TestForm extends Form {',
          '  @validate(() => vine.string().trim().minLength(2))',
          '  declare name: HasValidate<string>',
          '}',
          '',
        ].join('\n')
      ),
      // Note: `@validate()`-decorated fields *inside* a Form subclass (see
      // test_form.ts above) are never scanned on their own — the component
      // scanner only inspects the default-exported component class's own
      // members, printing a `@form()` property's type nominally as the
      // imported Form class name (see the `TestForm` assertion below). The
      // `HasValidate<string>` marker type only surfaces in the generated
      // declarations when a component property itself is `@validate()`-
      // decorated, so this fixture also carries one directly.
      fs.create(
        'app/livewire/test_form_component.ts',
        [
          "import { Component } from 'adonisjs-livewire'",
          "import type { HasValidate } from 'adonisjs-livewire'",
          "import { form, validate } from 'adonisjs-livewire/decorators'",
          "import vine from '@vinejs/vine'",
          "import { TestForm } from '#forms/test_form'",
          '',
          'export default class TestFormComponent extends Component {',
          '  @form()',
          '  declare form: TestForm',
          '',
          '  @validate(() => vine.string().trim().minLength(2))',
          '  declare name: HasValidate<string>',
          '}',
          '',
        ].join('\n')
      ),
      // Mirrors stubs/types/livewire.stub, which `node ace configure adonisjs-livewire`
      // writes into every consuming app. The default tsconfig's `${configDir}/**/*`
      // include does not descend into dot-directories, so `.adonisjs/livewire/*.d.ts`
      // is only ever discovered through this reference file.
      fs.create(
        'types/livewire.d.ts',
        '/// <reference path="../.adonisjs/livewire/components.d.ts" />\n'
      ),
    ])

    const fixtureRoot = fileURLToPath(fs.baseUrl)
    const output = await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: resolve(fixtureRoot, 'start/routes.ts'),
    })
    const configPath = resolve(fixtureRoot, 'tsconfig.json')
    const config = ts.readConfigFile(configPath, ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fixtureRoot)
    const program = ts.createProgram(parsed.fileNames, parsed.options)
    const declarationsPath = resolve(output.declarationsPath)
    const declarations = await readFile(declarationsPath, 'utf8')

    assert.isDefined(program.getSourceFile(declarationsPath))
    assert.include(declarations, 'import("#forms/test_form").TestForm')
    assert.include(declarations, 'import("adonisjs-livewire").HasValidate<string>')
    assert.deepEqual(
      ts
        .getPreEmitDiagnostics(program)
        .filter((diagnostic) => diagnostic.file?.fileName === declarationsPath)
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
      []
    )

    const referencePath = resolve(fixtureRoot, 'types/livewire.d.ts')
    assert.equal(
      await readFile(referencePath, 'utf8'),
      '/// <reference path="../.adonisjs/livewire/components.d.ts" />\n'
    )
  }).timeout(30_000)

  test('publishes browser contracts without making generated declarations depend on browser packages', async ({
    assert,
    fs,
  }) => {
    const output = await generateLivewireContract(await fixtureApp(fs))
    const types = await readFile(output.declarationsPath, 'utf8')
    const browserTypes = await readFile(
      fileURLToPath(new URL('../../src/plugins/japa/browser/types.ts', import.meta.url)),
      'utf8'
    )
    const packageJson = JSON.parse(
      await readFile(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')
    )

    assert.equal(
      packageJson.exports['./assembler_hooks/generate_livewire_contract'],
      './build/assembler_hooks/generate_livewire_contract.js'
    )
    assert.notInclude(types, '@japa/browser-client')
    assert.notInclude(types, "from 'playwright'")
    assert.include(types, "declare module 'adonisjs-livewire/plugins/japa/browser'")
    assert.include(browserTypes, 'livewire(): Promise<LivewireComponentBrowser<string>>')
    assert.include(browserTypes, 'name: C')

    await fs.create('ordinary.ts', 'export const application = true\n')
    await fs.create(
      '.adonisjs/server/routes.d.ts',
      [
        "import '@adonisjs/core/types/http'",
        '',
        'type ScannedRoutes = {',
        '  GET: {',
        "    'counter.page': { paramsTuple: [number]; params: { id: number } }",
        "    'plain.page': { paramsTuple: [number]; params: { id: number } }",
        '  }',
        '}',
        '',
        "declare module '@adonisjs/core/types/http' {",
        '  export interface RoutesList extends ScannedRoutes {}',
        '}',
        '',
      ].join('\n')
    )
    await fs.create(
      'browser-contract.ts',
      [
        "import '@japa/plugin-adonisjs'",
        "import type { TestContext } from '@japa/runner/core'",
        "import type { Page } from 'playwright'",
        "import type { LivewireComponentBrowser } from 'adonisjs-livewire/plugins/japa/browser'",
        '',
        'type Equal<Left, Right> =',
        '  (<T>() => T extends Left ? 1 : 2) extends',
        '  (<T>() => T extends Right ? 1 : 2) ? true : false',
        'type Expect<Value extends true> = Value',
        '',
        'async function browserContract(test: TestContext, page: Page) {',
        "  const plainUrl = test.route('plain.page', { id: 1 })",
        '  type PlainRouteStaysUnbranded = Expect<Equal<typeof plainUrl, string>>',
        '  const rootComponent = await page.livewire()',
        '  type RootComponentIsBroad = Expect<',
        '    Equal<typeof rootComponent, LivewireComponentBrowser>',
        '  >',
        "  await rootComponent.call('unknown-method', { accepted: true })",
        "  const counter = await page.livewire('counter')",
        '  type NamedComponentIsTyped = Expect<',
        "    Equal<typeof counter, LivewireComponentBrowser<'counter'>>",
        '  >',
        '  void (null as unknown as RootComponentIsBroad)',
        '  void (null as unknown as NamedComponentIsTyped)',
        '  void (null as unknown as PlainRouteStaysUnbranded)',
        '}',
        '',
        'void browserContract',
        '',
      ].join('\n')
    )

    const appRoot = fileURLToPath(fs.baseUrl)
    const browserEntry = fileURLToPath(
      new URL('../../src/plugins/japa/browser.ts', import.meta.url)
    )
    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      noEmit: true,
      skipLibCheck: true,
      strict: true,
      baseUrl: appRoot,
      paths: {
        'adonisjs-livewire/plugins/japa/browser': [browserEntry],
      },
    }
    const ordinaryOptions = { ...options, paths: undefined }

    assert.deepEqual(
      diagnosticsFor(
        [
          `${appRoot}/.adonisjs/livewire/index.d.ts`,
          `${appRoot}/.adonisjs/server/routes.d.ts`,
          `${appRoot}/ordinary.ts`,
        ],
        ordinaryOptions
      ),
      []
    )
    assert.deepEqual(
      diagnosticsFor(
        [
          `${appRoot}/.adonisjs/livewire/index.d.ts`,
          `${appRoot}/.adonisjs/server/routes.d.ts`,
          `${appRoot}/browser-contract.ts`,
        ],
        options
      ),
      []
    )
  }).timeout(60_000)
})

function diagnosticsFor(files: string[], options: ts.CompilerOptions): string[] {
  return ts
    .getPreEmitDiagnostics(ts.createProgram(files, options))
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
}
