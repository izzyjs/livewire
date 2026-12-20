import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import ts from 'typescript'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'
import plugin, {
  MANIFEST,
  directiveTarget,
  livewireDirectives,
  livewireElements,
} from '../src/edge_lsp.js'
import { generateLivewireContract } from '../src/codegen/generate.js'

const COUNTER = [
  'export default class Counter {',
  '  count: number = 0',
  '  increment() {}',
  '}',
  '',
].join('\n')

const PROFILE = [
  '<script server>',
  '  export default class Profile {',
  '    name: string = "Ada"',
  '    save(force: boolean) {}',
  '  }',
  '</script>',
  '<h1>{{ name }}</h1>',
  '',
].join('\n')

async function livewireApp(fs: {
  baseUrl: URL
  create(path: string, contents: string): Promise<void>
}) {
  await fs.create('start/routes.ts', '')
  await fs.create('app/livewire/counter.ts', COUNTER)
  await fs.create('app/livewire/orphan.ts', COUNTER.replace('Counter', 'Orphan'))
  await fs.create('resources/views/livewire/counter.edge', '<p>{{ count }}</p>\n')
  await fs.create('resources/views/livewire/profile.edge', PROFILE)
  await generateLivewireContract({
    appRoot: fs.baseUrl,
    classNamespace: 'app/livewire',
    viewNamespace: 'resources/views/livewire',
    routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
  })
  const root = fileURLToPath(fs.baseUrl)
  return { root, outDir: join(root, 'node_modules/.edge-lsp') }
}

test.group('Edge language server plug-in', () => {
  test('stays out of an app without the Livewire contract', async ({ assert, fs }) => {
    await fs.create('package.json', '{}')
    assert.isUndefined(plugin.activate({ root: fileURLToPath(fs.baseUrl), outDir: '/tmp' }))
  })

  test('the codegen records the template each component renders', async ({ assert, fs }) => {
    const { root } = await livewireApp(fs)
    const manifest = JSON.parse(await readFile(join(root, MANIFEST), 'utf8'))

    assert.equal(manifest.components.counter.view, 'resources/views/livewire/counter.edge')
    assert.equal(manifest.components.profile.view, 'resources/views/livewire/profile.edge')
    assert.notProperty(manifest.components.orphan, 'view')
  }).timeout(60_000)

  test('a class component template is typed lazily by its own per-component state module', async ({
    assert,
    fs,
  }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    const files = contribution?.emit?.() ?? []
    const counterState = files.find((f) => f.path === 'livewire/counter.d.ts')

    assert.deepEqual(contribution?.stateFor?.('resources/views/livewire/counter.edge'), {
      type: 'import("../../../node_modules/.edge-lsp/livewire/counter.js").State',
      strict: true,
    })
    assert.exists(counterState)
    assert.include(
      counterState?.content ?? '',
      `export type State = InstanceType<typeof import("../../../app/livewire/counter.js").default>`
    )
    assert.isUndefined(contribution?.stateFor?.('resources/views/pages/home.edge'))
  }).timeout(60_000)

  test('a single-file component is typed by the members the codegen read', async ({
    assert,
    fs,
  }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    const files = contribution?.emit?.() ?? []
    const profileState = files.find((f) => f.path === 'livewire/profile.d.ts')

    assert.equal(
      contribution?.stateFor?.('resources/views/livewire/profile.edge')?.type,
      'import("../../../node_modules/.edge-lsp/livewire/profile.js").State'
    )
    assert.include(
      profileState?.content ?? '',
      'export type State = { "name": string; "save"(arg0: boolean): unknown }'
    )
  }).timeout(60_000)

  test('reads the contract again after the codegen rewrites it', async ({ assert, fs }) => {
    const app = await livewireApp(fs)
    const contribution = plugin.activate(app)
    await fs.create('resources/views/livewire/orphan.edge', '<p>{{ count }}</p>\n')
    await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: join(app.root, 'start/routes.ts'),
    })

    assert.equal(
      contribution?.stateFor?.('resources/views/livewire/orphan.edge')?.type,
      'import("../../../node_modules/.edge-lsp/livewire/orphan.js").State'
    )
    assert.deepEqual(contribution?.watch, [MANIFEST])
  }).timeout(60_000)

  test('<livewire:...> elements and @livewire tags are typed by the mounted component without importing all classes', async ({
    assert,
    fs,
  }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    const [typings] = contribution?.emit?.() ?? []

    assert.deepEqual(contribution?.elements, [livewireElements])
    assert.equal(contribution?.tags?.livewire.call, '__livewire')
    assert.include(typings.content, '"counter": { "count": number }')
    assert.include(typings.content, '"orphan": { "count": number }')
    assert.notInclude(typings.content, 'app/livewire/counter')
    assert.include(typings.content, 'declare function __livewire<K extends keyof LivewireProps>(')
  }).timeout(60_000)

  test('wire:* directives name properties, methods or nothing', ({ assert }) => {
    assert.equal(directiveTarget('model.live'), 'properties')
    assert.equal(directiveTarget('click.prevent'), 'methods')
    assert.equal(directiveTarget('keydown.enter'), 'methods')
    assert.isUndefined(directiveTarget('key'))
    assert.isUndefined(directiveTarget('loading.attr'))
    assert.isTrue(livewireDirectives.isHiddenMethod?.('mount'))
    assert.isFalse(livewireDirectives.isHiddenMethod?.('increment'))
  })

  test('@computed() methods read as their awaited value', async ({ assert, fs }) => {
    await fs.create('start/routes.ts', '')
    await fs.create(
      'app/livewire/banners.ts',
      [
        'const computed = (_?: unknown) => (..._args: unknown[]) => {}',
        'export default class Banners {',
        '  section: string = "main"',
        '  private declare view: { render(template: string, data?: Record<string, any>): Promise<string> }',
        '  @computed()',
        '  async items() {',
        '    return [{ id: 1, title: "a" }]',
        '  }',
        '  @computed("total")',
        '  count() {',
        '    return 1',
        '  }',
        '  async render() {',
        '    return this.view.render("livewire/banners", { extra: 1 })',
        '  }',
        '}',
        '',
      ].join('\n')
    )
    await fs.create('resources/views/livewire/banners.edge', '{{ items.length }}')
    await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })

    const root = fileURLToPath(fs.baseUrl)
    const manifest = JSON.parse(await readFile(join(root, MANIFEST), 'utf8'))
    assert.deepEqual(manifest.components.banners.computed, {
      items: { method: 'items', line: 6, column: 9 },
      total: { method: 'count', line: 10, column: 3 },
    })
    assert.deepEqual(manifest.components.banners.renderLocals, [
      { extra: { text: 'number', kind: 'known', line: 14, column: 51 } },
    ])

    const contribution = plugin.activate({ root, outDir: join(root, 'node_modules/.edge-lsp') })
    const files = contribution?.emit?.() ?? []
    const [typings] = files
    const bannersState = files.find((f) => f.path === 'livewire/banners.d.ts')
    const instance = 'InstanceType<typeof import("../../../app/livewire/banners.js").default>'

    assert.exists(bannersState)
    assert.include(
      bannersState?.content ?? '',
      `export type State = Omit<${instance}, "items" | "total"> & {`
    )
    assert.include(
      bannersState?.content ?? '',
      '      // @source ../../../app/livewire/banners.ts:14:51\n      "extra": number'
    )
    // go-to on a computed name lands on its method (edge-volar follows `// @source`)
    assert.include(
      bannersState?.content ?? '',
      `    // @source ../../../app/livewire/banners.ts:6:9\n    "items": Awaited<ReturnType<${instance}["items"]>>`
    )
    assert.include(
      bannersState?.content ?? '',
      `    // @source ../../../app/livewire/banners.ts:10:3\n    "total": Awaited<ReturnType<${instance}["count"]>>`
    )
    assert.include(typings.content, '"banners": { "section": string }')
  }).timeout(60_000)

  test('render() locals add names; the component keeps its own, and calls form a union', async ({
    assert,
    fs,
  }) => {
    await fs.create('start/routes.ts', '')
    await fs.create(
      'app/livewire/report.ts',
      [
        'const computed = (_?: unknown) => (..._args: unknown[]) => {}',
        'export default class Report {',
        '  status: string = ""',
        '  mode: "a" | "b" = "a"',
        '  section: string = "main"',
        '  private declare view: { render(template: string, data?: Record<string, any>): Promise<string> }',
        '  @computed()',
        '  async options() {',
        '    return ["a"]',
        '  }',
        '  async render() {',
        '    if (this.status === "x") return this.view.render("livewire/report", { screen: "missing" })',
        '    return this.view.render("livewire/report", {',
        '      screen: "ok",',
        '      rows: [1, 2],',
        '      status: this.status,',
        '      mode: "b",',
        '      section: { slug: "a" },',
        '    })',
        '  }',
        '}',
        '',
      ].join('\n')
    )
    await fs.create('resources/views/livewire/report.edge', '{{ status }}')
    await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })

    const root = fileURLToPath(fs.baseUrl)
    const report = JSON.parse(await readFile(join(root, MANIFEST), 'utf8')).components.report
    // `status: this.status` is the component's own: not a local, no conflict
    assert.deepEqual(report.renderLocals, [
      { screen: { text: '"missing"', kind: 'known', line: 12, column: 75 } },
      {
        rows: { text: 'number[]', kind: 'known', line: 15, column: 7 },
        screen: { text: '"ok"', kind: 'known', line: 14, column: 7 },
      },
    ])
    assert.deepEqual(Object.keys(report.localConflicts), ['section'])
    assert.include(report.localConflicts.section, {
      line: 18,
      column: 7,
      memberType: 'string',
    })

    const outDir = join(root, 'node_modules/.edge-lsp')
    const emitted = plugin.activate({ root, outDir })?.emit?.() ?? []
    for (const file of emitted) {
      const fullPath = join(outDir, file.path)
      await mkdir(join(fullPath, '..'), { recursive: true })
      await writeFile(fullPath, file.content)
    }
    const reportState = emitted.find((f) => f.path === 'livewire/report.d.ts')
    assert.include(reportState?.content ?? '', '/** @deprecated render() passes `section`')

    // what a template sees: the component's names keep their types, the union narrows on `screen`
    const check = join(root, 'check.ts')
    await writeFile(
      check,
      [
        '/// <reference path="./node_modules/.edge-lsp/livewire.d.ts" />',
        'export function template(state: import("./node_modules/.edge-lsp/livewire/report.js").State) {',
        '  const { screen, rows, status, section, options } = state',
        '  const s: string = status',
        '  const o: string[] = options',
        '  const c: string = section',
        '  if (screen === "ok") rows.map((n) => n.toFixed())',
        '  return [s, o, c]',
        '}',
        '',
      ].join('\n')
    )
    const program = ts.createProgram([check], {
      strict: true,
      noEmit: true,
      experimentalDecorators: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
    })
    const errors = ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
    assert.deepEqual(errors, [])
  }).timeout(60_000)

  test('attaches documentation references to directives, @livewire tag and <livewire:...> htmlData', async ({
    assert,
    fs,
  }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    assert.isAbove(livewireDirectives.references?.length ?? 0, 0)
    assert.isString(contribution?.tags?.livewire.description)
    assert.isAbove(contribution?.tags?.livewire.references?.length ?? 0, 0)
    const counterTag = contribution?.htmlData?.tags?.find((t) => t.name === 'livewire:counter')
    assert.exists(counterTag)
    assert.include(counterTag?.description ?? '', 'app/livewire/counter.ts')
  }).timeout(60_000)
})
