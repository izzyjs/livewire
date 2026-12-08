import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { processComponentTags, edgeTags } from '../src/processor.js'

function createTestEdge() {
  const edge = Edge.create()
  edge.processor.process('raw', (data) => {
    data.raw = processComponentTags(data.raw, edge)
  })
  return edge
}

/**
 * The loader only lists components for disks that were mounted, so the
 * fallback-resolution tests need a mounted `default` disk (the directory
 * itself may be empty — in-memory templates registered via
 * `registerTemplate` are reported under `default`).
 */
function createMountedTestEdge() {
  const edge = createTestEdge()
  edge.mount('default', new URL('../fixtures', import.meta.url).pathname)
  return edge
}

test.group('processComponentTags — Edge integration', () => {
  test('renders self-closing and block tags via real Edge engine end-to-end', async ({
    assert,
  }) => {
    const edge = createTestEdge()

    edge.registerTemplate('test::spacer', {
      template: '<div class="spacer-component"></div>',
    })
    edge.registerTemplate('test::button', {
      template: '<button type="button" class="btn">{{{ await $slots.main() }}}</button>',
    })
    edge.registerTemplate('test::menu/item', {
      template: '<a href="#" class="menu-item">{{{ await $slots.main() }}}</a>',
    })

    const html1 = await edge.renderRaw('<test::spacer />')
    assert.equal(html1.trim(), '<div class="spacer-component"></div>')

    const html2 = await edge.renderRaw('<test::button>Click me</test::button>')
    assert.equal(html2.trim(), '<button type="button" class="btn">Click me</button>')

    const html3 = await edge.renderRaw('<test::menu.item icon="plus">New item</test::menu.item>')
    assert.equal(html3.trim(), '<a href="#" class="menu-item">New item</a>')
  })

  test('renders <x-name> and <x-slot:name> forms end-to-end', async ({ assert }) => {
    const edge = createTestEdge()

    edge.registerTemplate('card', {
      template:
        '<div class="card"><header>{{{ await $slots.header() }}}</header><main>{{{ await $slots.main() }}}</main></div>',
    })
    edge.registerTemplate('button', {
      template: '<button class="btn">{{{ await $slots.main() }}}</button>',
    })

    const template = `
      <x-card>
        <x-slot:header>
          Card Title
        </x-slot:header>
        <x-button>Action</x-button>
      </x-card>
    `

    const html = await edge.renderRaw(template)
    assert.include(html, '<div class="card">')
    assert.include(html, '<header>\n          Card Title\n        </header>')
    assert.include(html, '<button class="btn">Action</button>')
  })

  test('renders <x-diskName::name> and attribute-style <x-slot name="..."> forms end-to-end', async ({
    assert,
  }) => {
    const edge = createTestEdge()

    edge.registerTemplate('shop::card', {
      template:
        '<div class="card"><footer>{{{ await $slots.footer() }}}</footer><main>{{{ await $slots.main() }}}</main></div>',
    })

    const template = `
      <x-shop::card>
        <x-slot name="footer">Footer text</x-slot>
        Body text
      </x-shop::card>
    `

    const html = await edge.renderRaw(template)
    assert.include(html, '<div class="card">')
    assert.include(html, '<footer>Footer text</footer>')
    assert.include(html, 'Body text')
  })

  test('renders a real disk-mounted component via bare <mount::name>', async ({ assert }) => {
    const edge = createTestEdge()

    edge.mount('ui', new URL('../fixtures', import.meta.url).pathname)
    edge.registerTemplate('ui::button', {
      template: '<button class="btn">{{{ await $slots.main() }}}</button>',
    })

    const html = await edge.renderRaw('<ui::button>Hello</ui::button>')
    assert.include(html, '<button')
    assert.include(html, 'Hello')
  })
})

test.group('processComponentTags — loader-aware component path fallback', () => {
  test('<x-button> resolves a component registered at components/button', async ({ assert }) => {
    const edge = createMountedTestEdge()

    edge.registerTemplate('components/button', {
      template: '<button class="btn">{{{ await $slots.main() }}}</button>',
    })

    const registered = edge.loader
      .listComponents()
      .flatMap((disk) => disk.components.map((component) => component.componentName))
    assert.include(registered, 'components/button')
    assert.notInclude(registered, 'button')

    const html = await edge.renderRaw('<x-button>Hello</x-button>')
    assert.include(html, '<button class="btn">Hello</button>')
  })

  test('<x-card> resolves a component registered at card/index', async ({ assert }) => {
    const edge = createMountedTestEdge()

    edge.registerTemplate('card/index', {
      template: '<div class="card">{{{ await $slots.main() }}}</div>',
    })

    const html = await edge.renderRaw('<x-card>Body</x-card>')
    assert.include(html, '<div class="card">Body</div>')
  })

  test('<x-panel> resolves a component registered at components/panel/index', async ({
    assert,
  }) => {
    const edge = createMountedTestEdge()

    edge.registerTemplate('components/panel/index', {
      template: '<section class="panel">{{{ await $slots.main() }}}</section>',
    })

    const html = await edge.renderRaw('<x-panel>Body</x-panel>')
    assert.include(html, '<section class="panel">Body</section>')
  })

  test('a dotted <x-menu.item> resolves under components/ too', async ({ assert }) => {
    const edge = createMountedTestEdge()

    edge.registerTemplate('components/menu/item', {
      template: '<a class="menu-item">{{{ await $slots.main() }}}</a>',
    })

    const html = await edge.renderRaw('<x-menu.item>New</x-menu.item>')
    assert.include(html, '<a class="menu-item">New</a>')
  })

  test('the bare name still wins over the components/ fallback when both exist', async ({
    assert,
  }) => {
    const edge = createMountedTestEdge()

    edge.registerTemplate('button', { template: '<button class="root">root</button>' })
    edge.registerTemplate('components/button', {
      template: '<button class="nested">nested</button>',
    })

    const html = await edge.renderRaw('<x-button />')
    assert.include(html, 'class="root"')
    assert.notInclude(html, 'class="nested"')
  })

  test('a disk-qualified <shop::button> resolves against its own disk components list', async ({
    assert,
  }) => {
    const edge = createMountedTestEdge()

    // A *real* file on disk, under its own dedicated mount root — unlike
    // `registerTemplate`, which always registers in-memory templates against
    // the `default` disk regardless of the key's `disk::` prefix (see the
    // note above `createMountedTestEdge`). Only a real file backs a non-default
    // disk's `listComponents()` entry, so this is the only way to genuinely
    // exercise the per-disk lookup branch of `resolveComponentPath` for a
    // disk-qualified tag: the file lives at `components/button.edge`, so the
    // plain `shop::button` fallback candidate does NOT exist — only the
    // `shop::components/button` candidate the per-disk loader lookup finds.
    edge.mount('shop', new URL('../fixtures/shop', import.meta.url).pathname)

    const registered = edge.loader
      .listComponents()
      .find((disk) => disk.diskName === 'shop')
      ?.components.map((component) => component.componentName)
    assert.deepEqual(registered, ['shop::components/button'])

    const html = await edge.renderRaw('<shop::button>Buy</shop::button>')
    assert.include(html, '<button class="shop-btn">Buy</button>')
  })

  test('without an edge instance the resolution stays a plain dot-to-slash transform', ({
    assert,
  }) => {
    const edge = createMountedTestEdge()
    edge.registerTemplate('components/button', { template: '<button></button>' })

    assert.equal(processComponentTags('<x-button />'), `@!component('button', {})`)
    assert.equal(processComponentTags('<x-button />', edge), `@!component('components/button', {})`)
  })
})

test.group('edgeTags — drop-in Edge plugin', () => {
  test('edge.use(edgeTags) alone is sufficient to render a self-closing tag end-to-end', async ({
    assert,
  }) => {
    const edge = Edge.create()
    edge.use(edgeTags)

    edge.registerTemplate('spacer', {
      template: '<div class="spacer-component"></div>',
    })

    const html = await edge.renderRaw('<x-spacer />')
    assert.equal(html.trim(), '<div class="spacer-component"></div>')
  })
})

test.group('processComponentTags — whitespace-exact rendering', () => {
  test('a self-closing tag inline with text renders without synthetic newlines', async ({
    assert,
  }) => {
    const edge = createTestEdge()
    edge.registerTemplate('badge', { template: '<span class="badge"></span>' })

    const html = await edge.renderRaw('<p>Hello <x-badge /> world</p>')
    assert.equal(html, '<p>Hello <span class="badge"></span> world</p>')
  })

  test('a block tag inline with text renders without synthetic newlines', async ({ assert }) => {
    const edge = createTestEdge()
    edge.registerTemplate('badge', {
      template: '<span class="badge">{{{ await $slots.main() }}}</span>',
    })

    const html = await edge.renderRaw('<p>Hello <x-badge>New</x-badge> world</p>')
    assert.equal(html, '<p>Hello <span class="badge">New</span> world</p>')
  })

  test('a multi-line block body keeps its authored newlines and indentation verbatim', async ({
    assert,
  }) => {
    const edge = createTestEdge()
    edge.registerTemplate('pre', {
      template: '<pre>{{{ await $slots.main() }}}</pre>',
    })

    const html = await edge.renderRaw(
      ['<div>', '  <x-pre>', '    line one', '      line two', '  </x-pre>', '</div>'].join('\n')
    )
    // Slot bodies keep their authored formatting verbatim — only the
    // newlines separating the body from the tag lines are normalized away
    // (Edge eats the newline preceding a tag line natively, exactly as it
    // would for a hand-written @component).
    assert.equal(html, '<div>\n  <pre>    line one\n      line two\n  </pre>\n</div>')
  })

  test('authored newlines around a standalone tag are preserved, not doubled', async ({
    assert,
  }) => {
    const edge = createTestEdge()
    edge.registerTemplate('hr', { template: '<hr />' })

    const html = await edge.renderRaw('<div>\n<x-hr />\n</div>')
    assert.equal(html, '<div><hr />\n</div>')
  })
})
