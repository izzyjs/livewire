import { test } from '@japa/runner'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Edge } from 'edge.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { BaseModel } from '@adonisjs/lucid/orm'
import { Component } from '../src/component.js'
import ComponentContext from '../src/component_context.js'
import { Checksum } from '../src/checksum.js'
import { SnapshotManager } from '../src/snapshot_manager.js'
import { ArraySynth } from '../src/synthesizers/array.js'
import { DateSynth } from '../src/synthesizers/date.js'
import { ModelSynth } from '../src/synthesizers/model.js'
import { insertAttributesIntoHtmlRoot, stringifyHtmlAttributes } from '../src/utils/html.js'
import { processLivewireComponents } from '../src/plugins/edge/processor.js'
import { enableRawCompileCache } from '../src/plugins/edge/raw_cache.js'
import { enableListComponentsCache } from '../src/plugins/edge/list_components_cache.js'
import { setupApp } from './helpers.js'

test.group('insertAttributesIntoHtmlRoot', () => {
  test('a tag name inside a leading comment is not mistaken for the root', ({ assert }) => {
    const html = '<!-- the div below -->\n<div class="root">x</div>'
    const result = insertAttributesIntoHtmlRoot(html, { 'wire:id': 'abc' })

    assert.equal(result, '<!-- the div below -->\n<div wire:id="abc" class="root">x</div>')
  })

  test('a comment on the same line as the root is skipped', ({ assert }) => {
    const result = insertAttributesIntoHtmlRoot('<!-- c --><section>x</section>', {
      'wire:id': 'abc',
    })

    assert.equal(result, '<!-- c --><section wire:id="abc">x</section>')
  })

  test('JSON attribute values are fully escaped, "&" included', ({ assert }) => {
    const attributes = stringifyHtmlAttributes({ 'wire:snapshot': { text: 'a &quot; <b>' } })

    assert.equal(
      attributes,
      'wire:snapshot="{&quot;text&quot;:&quot;a &amp;quot; &lt;b&gt;&quot;}"'
    )
  })
})

test.group('processLivewireComponents', () => {
  test('"$" sequences in attributes are kept literally', ({ assert }) => {
    const output = processLivewireComponents(`<livewire:counter title="cost $& $1 $'" />`)

    assert.include(output, `cost $& $1 $'`)
    assert.notInclude(output, '<livewire:')
  })

  test('several components with the same markup are all converted', ({ assert }) => {
    const output = processLivewireComponents(
      '<livewire:a /><livewire:a /><livewire:b>x</livewire:b>'
    )

    assert.equal(output.match(/@!livewire\('a'/g)?.length, 2)
    assert.include(output, "@livewire('b'")
  })
})

class Holder {
  constructor(public value: any) {}
}

test.group('SnapshotManager | dehydrate', () => {
  function manager(app: any, synths: any[]) {
    return new SnapshotManager(app, new Checksum('k'), () => synths)
  }

  test('a Date inside a plain object is synthesized, the object is not mutated', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const snapshots = manager(app, [DateSynth, ArraySynth])
    const context = new ComponentContext({} as any)
    const when = new Date('2026-01-02T03:04:05.000Z')
    const target = { label: 'x', when }

    const dehydrated = await snapshots.dehydrate(target, context, 'meta')

    assert.deepEqual(dehydrated, {
      label: 'x',
      when: ['2026-01-02T03:04:05.000Z', { s: 'date' }],
    })
    assert.strictEqual(target.when, when)

    const hydrated = await snapshots.hydrate(structuredClone(dehydrated), context, 'meta')
    assert.instanceOf(hydrated.when, Date)
    assert.equal(hydrated.when.toISOString(), '2026-01-02T03:04:05.000Z')
  })

  test('ArraySynth does not swap the component items for tuples', async ({ assert }) => {
    const { app } = await setupApp()
    const snapshots = manager(app, [DateSynth, ArraySynth])
    const context = new ComponentContext({} as any)
    const items = [new Date(0), new Date(1000)]

    const [data, meta] = await snapshots.dehydrate(items, context, 'items')

    assert.equal(meta.s, 'arr')
    assert.isArray(data[0])
    assert.instanceOf(items[0], Date)
  })

  test('a class without a synthesizer is sent as JSON, not logged with its contents', async ({
    assert,
  }) => {
    const { app } = await setupApp()
    const snapshots = manager(app, [])
    const context = new ComponentContext({} as any)
    const target = new Holder('secret-value')

    const logged: string[] = []
    const warn = console.warn
    console.warn = (...args: any[]) => logged.push(args.join(' '))
    try {
      assert.deepEqual(
        await snapshots.dehydrate(target, context, 'h'),
        JSON.parse(JSON.stringify(target))
      )
    } finally {
      console.warn = warn
    }

    assert.notInclude(logged.join('\n'), 'secret-value')
  })
})

test.group('Checksum', () => {
  test('rejects a checksum that is {label}')
    .with([
      { label: 'missing', checksum: undefined },
      { label: 'not a string', checksum: 12345 },
      { label: 'shorter', checksum: 'abc' },
    ])
    .run(({ assert }, { checksum }) => {
      const checksums = new Checksum('k')
      assert.throws(() => checksums.verify({ data: {}, memo: {}, checksum }), /corrupt data/)
    })
})

class Gone extends BaseModel {
  static async find(): Promise<any> {
    return null
  }
}

test.group('ModelSynth', () => {
  test('a row deleted between requests is a 404, not a silent null', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())
    ModelSynth.register('Gone', Gone)

    const synth = new ModelSynth(new ComponentContext({} as any), 'gone', app)

    await assert.rejects(() => synth.hydrate(null, { model: 'Gone', key: 1 }), /Row not found/)
  })
})

test.group('renderRaw compile cache', () => {
  test('the same inline template compiles once', async ({ assert }) => {
    const edge = Edge.create()
    let compiled = 0
    edge.processor.process('raw', () => {
      compiled++
    })
    enableRawCompileCache(edge as any)

    const renderer = edge.createRenderer()
    assert.equal(await renderer.renderRaw('<p>{{ n }}</p>', { n: 1 }), '<p>1</p>')
    assert.equal(await renderer.renderRaw('<p>{{ n }}</p>', { n: 2 }), '<p>2</p>')
    assert.equal(compiled, 1)

    assert.equal(await renderer.renderRaw('<p>{{ n }}!</p>', { n: 3 }), '<p>3!</p>')
    assert.equal(compiled, 2)
  })

  test('enabling it twice does not wrap the compiler twice', ({ assert }) => {
    const edge = Edge.create()
    enableRawCompileCache(edge as any)
    const once = (edge as any).asyncCompiler.compileRaw
    enableRawCompileCache(edge as any)

    assert.strictEqual((edge as any).asyncCompiler.compileRaw, once)
  })
})

class Lister extends Component {
  items: string[] = []
  title = 'own'

  async render() {
    return this.view.renderRaw('<ul>{{ title }}:{{ items.join(",") }}</ul>')
  }
}

test.group('component view data', () => {
  test('templates see the values at render time, not when the view was set', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new Lister({ ctx, app, router, id: 'l', name: 'lister' })
    component.view = Edge.create().createRenderer()

    component.items.push('a', 'b')
    assert.equal(await component.render(), '<ul>own:a,b</ul>')
  })

  test('share() overrides the component data, render state overrides share()', async ({
    assert,
    cleanup,
  }) => {
    const { app, router } = await setupApp()
    cleanup(() => app.terminate())
    const ctx = new HttpContextFactory().create()
    const component = new Lister({ ctx, app, router, id: 'l', name: 'lister' })
    component.view = Edge.create().createRenderer()

    component.view.share({ title: 'shared' })
    assert.equal(await component.render(), '<ul>shared:</ul>')
    assert.equal(await component.view.renderRaw('{{ title }}', { title: 'state' }), 'state')
  })
})

test.group('components listing cache', () => {
  function countListings(edge: Edge) {
    let calls = 0
    const original = edge.loader.listComponents.bind(edge.loader)
    edge.loader.listComponents = () => {
      calls++
      return original()
    }
    enableListComponentsCache(edge)
    return () => calls
  }

  test('Edge lists components on every renderer even after configure({ cache: true })', ({
    assert,
  }) => {
    // How AdonisJS builds the global instance: created without cache, then configured
    const edge = Edge.create()
    edge.configure({ cache: true })
    let calls = 0
    const original = edge.loader.listComponents.bind(edge.loader)
    edge.loader.listComponents = () => {
      calls++
      return original()
    }

    edge.createRenderer()
    edge.createRenderer()
    edge.createRenderer()
    assert.equal(calls, 3)
  })

  test('lists components once while Edge caches templates', ({ assert }) => {
    const edge = Edge.create()
    edge.configure({ cache: true })
    const calls = countListings(edge)

    edge.createRenderer()
    edge.createRenderer()
    edge.createRenderer()
    assert.equal(calls(), 1)
  })

  test('registering, removing or mounting templates lists them again', ({ assert }) => {
    const edge = Edge.create()
    edge.configure({ cache: true })
    const calls = countListings(edge)

    edge.createRenderer()
    edge.registerTemplate('components/badge', { template: '<b>{{ $slots.main() }}</b>' })
    edge.createRenderer()
    edge.removeTemplate('components/badge')
    edge.createRenderer()
    edge.mount('extra', new URL('./', import.meta.url))
    edge.createRenderer()
    edge.createRenderer()
    assert.equal(calls(), 4)
  })

  test('without the template cache, components are listed on every renderer', ({ assert }) => {
    const edge = Edge.create()
    const calls = countListings(edge)

    edge.createRenderer()
    edge.createRenderer()
    assert.equal(calls(), 2)
  })

  test('a disk mounted later has its components usable as tags', async ({ assert, cleanup }) => {
    const dir = mkdtempSync(join(tmpdir(), 'lw-components-'))
    cleanup(() => rmSync(dir, { recursive: true, force: true }))
    mkdirSync(join(dir, 'components'))
    writeFileSync(join(dir, 'components', 'badge.edge'), '<b>{{{ await $slots.main() }}}</b>')

    const edge = Edge.create()
    edge.configure({ cache: true })
    enableListComponentsCache(edge)

    assert.equal(await edge.createRenderer().renderRaw('@!badge()'), '@!badge()')
    edge.mount(dir)
    assert.equal(await edge.createRenderer().renderRaw('@!badge()'), '<b></b>')
  })

  test('installing twice wraps the loader once', ({ assert }) => {
    const edge = Edge.create()
    edge.configure({ cache: true })
    enableListComponentsCache(edge)
    const wrapped = edge.loader.listComponents
    enableListComponentsCache(edge)
    assert.strictEqual(edge.loader.listComponents, wrapped)
  })
})
