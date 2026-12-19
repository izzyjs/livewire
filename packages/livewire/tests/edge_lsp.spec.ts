import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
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

  test('a class component template is typed by the class itself', async ({ assert, fs }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    const [typings] = contribution?.emit?.() ?? []

    assert.deepEqual(contribution?.stateFor?.('resources/views/livewire/counter.edge'), {
      type: 'LivewireState["counter"]',
      strict: true,
    })
    assert.include(
      typings.content,
      `"counter": InstanceType<typeof import("../../app/livewire/counter.js").default>`
    )
    assert.isUndefined(contribution?.stateFor?.('resources/views/pages/home.edge'))
  }).timeout(60_000)

  test('a single-file component is typed by the members the codegen read', async ({
    assert,
    fs,
  }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    const [typings] = contribution?.emit?.() ?? []

    assert.equal(
      contribution?.stateFor?.('resources/views/livewire/profile.edge')?.type,
      'LivewireState["profile"]'
    )
    assert.include(typings.content, '"profile": { "name": string; "save"(arg0: boolean): unknown }')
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
      'LivewireState["orphan"]'
    )
    assert.deepEqual(contribution?.watch, [MANIFEST])
  }).timeout(60_000)

  test('<livewire:...> elements and @livewire tags are typed by the mounted component', async ({
    assert,
    fs,
  }) => {
    const contribution = plugin.activate(await livewireApp(fs))
    const [typings] = contribution?.emit?.() ?? []

    assert.deepEqual(contribution?.elements, [livewireElements])
    assert.equal(contribution?.tags?.livewire.call, '__livewire')
    assert.include(typings.content, '"counter": Pick<LivewireState["counter"], "count">')
    assert.include(typings.content, '"orphan": Pick<LivewireState["orphan"], "count">')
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

  test('render() view data merges into the template state and overrides class fields', async ({
    assert,
    fs,
  }) => {
    await fs.create('start/routes.ts', '')
    await fs.create(
      'app/livewire/banners.ts',
      [
        'export default class Banners {',
        '  section: string = "main"',
        '  private declare view: { render(template: string, data?: Record<string, any>): Promise<string> }',
        '  async render() {',
        '    const items: { id: number; title: string }[] = []',
        '    return this.view.render("livewire/banners", {',
        '      section: { slug: this.section, label: "Main" },',
        '      items,',
        '    })',
        '  }',
        '}',
        '',
      ].join('\n')
    )
    await fs.create('resources/views/livewire/banners.edge', '{{ section.slug }}')
    await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })

    const root = fileURLToPath(fs.baseUrl)
    const contribution = plugin.activate({ root, outDir: join(root, 'node_modules/.edge-lsp') })
    const [typings] = contribution?.emit?.() ?? []

    assert.include(
      typings.content,
      '"banners": Omit<InstanceType<typeof import("../../app/livewire/banners.js").default>, "items" | "section"> & {'
    )
    assert.include(typings.content, '"items": { id: number; title: string }[]')
    assert.include(typings.content, '"section": { slug: string; label: string }')
    // go-to on a render() key lands where render() writes it (edge-volar follows `// @source`)
    assert.include(
      typings.content,
      '    // @source ../../app/livewire/banners.ts:7:7\n    "section":'
    )
    assert.include(
      typings.content,
      '    // @source ../../app/livewire/banners.ts:8:7\n    "items":'
    )
    // LivewireProps keeps the class prop type (string), not the render() override
    assert.include(
      typings.content,
      '"banners": Pick<InstanceType<typeof import("../../app/livewire/banners.js").default>, "section">'
    )
  }).timeout(60_000)

  test('render() data comes only from view.render, and a key some branches skip stays present', async ({
    assert,
    fs,
  }) => {
    await fs.create('start/routes.ts', '')
    await fs.create(
      'app/livewire/report.ts',
      [
        'export default class Report {',
        '  filter: string = "all"',
        '  private declare view: { render(template: string, data?: Record<string, any>): Promise<string> }',
        '  private renderer = { render: (_template: string, _data: { filter: number }) => "" }',
        '  async render() {',
        '    this.renderer.render("pdf", { filter: 1 })',
        '    if (this.filter === "all") {',
        '      return this.view.render("livewire/report", { total: 1, rows: [] as string[] })',
        '    }',
        '    return this.view.render("livewire/report", { rows: ["a"] })',
        '  }',
        '}',
        '',
      ].join('\n')
    )
    await fs.create('resources/views/livewire/report.edge', '{{ rows.length }}')
    await generateLivewireContract({
      appRoot: fs.baseUrl,
      classNamespace: 'app/livewire',
      viewNamespace: 'resources/views/livewire',
      routesFile: fileURLToPath(new URL('start/routes.ts', fs.baseUrl)),
    })

    const manifest = JSON.parse(await readFile(join(fileURLToPath(fs.baseUrl), MANIFEST), 'utf8'))
    const renderData = manifest.components.report.renderData

    // the renderer's own render() call is not template data: the class field `filter` keeps its type
    assert.notProperty(renderData, 'filter')
    assert.deepEqual(renderData.rows, { text: 'string[]', kind: 'known' })
    // templates guard such keys with a discriminant; | undefined would flag every guarded use
    assert.deepEqual(renderData.total, { text: 'number', kind: 'known' })
  }).timeout(60_000)
})
