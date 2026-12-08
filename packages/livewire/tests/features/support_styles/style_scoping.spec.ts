import { test } from '@japa/runner'
import { markScopedElements } from '../../../src/features/support_styles/element_marker.js'
import { scopeCss } from '../../../src/features/support_styles/style_scoper.js'
import { SupportStyles } from '../../../src/features/support_styles/support_styles.js'
import { BaseComponent } from '../../../src/base_component.js'
import { type Component } from '../../../src/component.js'
import ComponentContext from '../../../src/component_context.js'
import { livewireContext, DataStore } from '../../../src/store.js'

const SCOPE = '[data-lw-abc123]'

class StyledTestComponent extends BaseComponent {
  app = {} as any
  ctx = {} as any

  constructor(id: string, name: string = 'styled-test') {
    super()
    this.setId(id)
    this.setName(name)
  }

  __getRouter() {
    return { commited: true } as any
  }

  async render() {
    return '<div>Styled Test</div>'
  }
}

function dehydrateWithHtml(component: StyledTestComponent, html: string, reqId: string) {
  const dataStore = new DataStore('test')
  const context = new ComponentContext(component as unknown as Component)
  context.addEffect('html', html)

  return livewireContext.run(
    {
      dataStore,
      context,
      features: [],
      ctx: { request: { id: () => reqId } } as any,
    },
    async () => {
      const hook = new SupportStyles(component as unknown as Component, {} as any)
      await hook.dehydrate(context)
      return context
    }
  )
}

test.group('SupportStyles.dehydrate', (group) => {
  group.each.setup(() => SupportStyles.flushState())

  test('a component without <style> tag renders clean HTML without data-lw-<id> attributes', async ({
    assert,
  }) => {
    const component = new StyledTestComponent('comp-clean', 'clean-comp')
    const context = await dehydrateWithHtml(
      component,
      '<div class="box"><p>Hello Clean</p></div>',
      'req-clean'
    )

    assert.equal(context.effects.html, '<div class="box"><p>Hello Clean</p></div>')
    assert.notInclude(context.effects.html, 'data-lw-')
  })

  test('emits styles scoped to the component instance marker', async ({ assert }) => {
    const component = new StyledTestComponent('comp-1', 'styled-test')
    const context = await dehydrateWithHtml(
      component,
      '<style>.btn { color: red; }</style><div>hi</div>',
      'req-a'
    )

    assert.include(context.effects.styles?.['comp-1'], '.btn[data-lw-comp-1]')
    assert.notInclude(context.effects.html, '<style>')
  })

  test('does not let parent scoped CSS select nested child component markup', async ({
    assert,
  }) => {
    const html = [
      '<section wire:id="parent"><style>.box { color: red; }</style>',
      '<div class="box">parent</div>',
      '<article wire:id="child"><div class="box">child</div></article>',
      '<div class="box">parent-after-child</div>',
      '</section>',
    ].join('')

    const context = await dehydrateWithHtml(new StyledTestComponent('parent'), html, 'nested')

    assert.include(context.effects.html, 'data-lw-parent')
    assert.include(
      context.effects.html,
      '<article wire:id="child" data-lw-parent><div class="box">child</div></article>'
    )
    assert.match(context.effects.html, /<div class="box" data-lw-parent>parent-after-child<\/div>/)
    assert.include(context.effects.styles?.parent, '.box[data-lw-parent]')
    assert.notInclude(context.effects.styles?.parent, '[wire\\:id="parent"] .box')
  })

  test('nested component: parent with styles stamps parent scope on child root tag, child inner elements remain clean', async ({
    assert,
  }) => {
    const parentHtml = [
      '<section wire:id="parent"><style>.box { color: red; }</style>',
      '<div class="box">parent</div>',
      '<article wire:id="child"><div class="box">child</div></article>',
      '</section>',
    ].join('')

    const context = await dehydrateWithHtml(
      new StyledTestComponent('parent', 'parent-comp'),
      parentHtml,
      'req-nest-1'
    )

    assert.include(context.effects.html, '<section wire:id="parent" data-lw-parent>')
    assert.include(context.effects.html, '<article wire:id="child" data-lw-parent>')
    assert.include(context.effects.html, '<div class="box">child</div>')
    assert.notInclude(context.effects.html, '<div class="box" data-lw-parent>child</div>')
  })

  test('nested component: parent and child both with styles carry both scope attributes on child root tag, child inner elements carry only child scope', async ({
    assert,
  }) => {
    const childHtml =
      '<article wire:id="child"><style>.inner { color: blue; }</style><div class="inner">child</div></article>'
    const childComponent = new StyledTestComponent('child', 'child-comp')
    const childContext = await dehydrateWithHtml(childComponent, childHtml, 'req-nest-2')

    // Parent receives child's already-dehydrated HTML
    const parentHtml = [
      '<section wire:id="parent"><style>.box { color: red; }</style>',
      childContext.effects.html,
      '</section>',
    ].join('')

    const parentComponent = new StyledTestComponent('parent', 'parent-comp')
    const parentContext = await dehydrateWithHtml(parentComponent, parentHtml, 'req-nest-2')

    // Child root tag should carry BOTH child and parent scope attributes
    assert.include(
      parentContext.effects.html,
      '<article wire:id="child" data-lw-child data-lw-parent>'
    )
    // Child inner element should carry ONLY child scope attribute
    assert.include(parentContext.effects.html, '<div class="inner" data-lw-child>child</div>')
    assert.notInclude(
      parentContext.effects.html,
      '<div class="inner" data-lw-child data-lw-parent>'
    )
  })

  test('scopes nested CSS without marking a nested child component', async ({ assert }) => {
    const html = [
      '<section wire:id="parent"><style>.wrapper { .box { color: red; } }</style>',
      '<div class="wrapper"><div class="box">parent</div></div>',
      '<article wire:id="child"><div class="wrapper"><div class="box">child</div></div></article>',
      '</section>',
    ].join('')

    const context = await dehydrateWithHtml(new StyledTestComponent('parent'), html, 'nested-css')

    assert.include(context.effects.styles?.parent, `.wrapper[data-lw-parent]`)
    assert.include(context.effects.styles?.parent, `.box[data-lw-parent]`)
    assert.include(
      context.effects.html,
      '<article wire:id="child" data-lw-parent><div class="wrapper"><div class="box">child</div></div></article>'
    )
  })

  test('a second instance of the same component name is styled independently (no unstyled instance)', async ({
    assert,
  }) => {
    // Styles stay scoped to data-lw-<id> (per instance) — a stale
    // dedup-by-component-name design used to strip the second instance's
    // <style> block while its id never matched the first instance's
    // emitted `data-lw-<id>` selector, leaving it unstyled. Scoping AND
    // dedup both key on instance id, so every instance gets its own effect.
    const first = new StyledTestComponent('comp-1', 'styled-test')
    const second = new StyledTestComponent('comp-2', 'styled-test')
    const css = '<style>.btn { color: red; }</style><div>hi</div>'

    const firstContext = await dehydrateWithHtml(first, css, 'req-b')
    const secondContext = await dehydrateWithHtml(second, css, 'req-b')

    assert.include(firstContext.effects.styles?.['comp-1'], '.btn[data-lw-comp-1]')
    assert.include(secondContext.effects.styles?.['comp-2'], '.btn[data-lw-comp-2]')
  })

  test('a second dehydrate of the SAME instance in one request is not re-sent', async ({
    assert,
  }) => {
    const component = new StyledTestComponent('comp-1', 'styled-test')
    const css = '<style>.btn { color: red; }</style><div>hi</div>'

    await dehydrateWithHtml(component, css, 'req-repeat')
    const context = await dehydrateWithHtml(component, css, 'req-repeat')

    assert.isUndefined(context.effects.styles)
  })

  test('extraction is cached per component name — a second instance skips re-scanning HTML it never rendered', async ({
    assert,
  }) => {
    const first = new StyledTestComponent('comp-1', 'styled-test')
    const css = '<style>.btn { color: red; }</style><div>hi</div>'

    await dehydrateWithHtml(first, css, 'req-cache-a')

    // A second instance, in a different request, whose OWN rendered HTML
    // has no <style> block at all — it still gets styled, because the
    // <style> block text was cached (by component name) from the first
    // instance's render.
    const second = new StyledTestComponent('comp-2', 'styled-test')
    const context = await dehydrateWithHtml(
      second,
      '<div>hi, no style tag here</div>',
      'req-cache-b'
    )

    assert.include(context.effects.styles?.['comp-2'], '.btn[data-lw-comp-2]')
  })

  test('clearRequest() resets per-request dedup but not the extraction cache', async ({
    assert,
  }) => {
    const component = new StyledTestComponent('comp-1', 'styled-test')
    const css = '<style>.btn { color: red; }</style><div>hi</div>'

    await dehydrateWithHtml(component, css, 'req-c')
    SupportStyles.clearRequest('req-c')

    // Same instance, same request id, styled again after clearRequest() —
    // proves clearRequest() reset the send-dedup, not just a no-op.
    const context = await dehydrateWithHtml(component, '<div>hi</div>', 'req-c')

    assert.include(context.effects.styles?.['comp-1'], '.btn[data-lw-comp-1]')
  })

  test('flushState() resets both the extraction cache and the per-request dedup', async ({
    assert,
  }) => {
    const component = new StyledTestComponent('comp-1', 'styled-test')
    const css = '<style>.btn { color: red; }</style><div>hi</div>'

    await dehydrateWithHtml(component, css, 'req-e')
    SupportStyles.flushState()
    const context = await dehydrateWithHtml(component, css, 'req-e')

    assert.include(context.effects.styles?.['comp-1'], '.btn')
  })
})

test.group('scopeCss', () => {
  test('scopes a simple selector', ({ assert }) => {
    const result = scopeCss('.btn { color: red; }', SCOPE)
    assert.equal(result, `.btn${SCOPE} { color: red; }`)
  })

  test('scopes comma-separated selectors', ({ assert }) => {
    const result = scopeCss('h1, h2 { font-size: 2em; }', SCOPE)
    assert.equal(result, `h1${SCOPE}, h2${SCOPE} { font-size: 2em; }`)
  })

  test('scopes multiple rules', ({ assert }) => {
    const css = `.a { color: red; }
.b { color: blue; }`
    const result = scopeCss(css, SCOPE)
    assert.include(result, `.a${SCOPE}`)
    assert.include(result, `.b${SCOPE}`)
  })

  test('scopes rules inside @media', ({ assert }) => {
    const css = `@media (max-width: 768px) {
  .responsive { display: none; }
}`
    const result = scopeCss(css, SCOPE)
    assert.include(result, '@media (max-width: 768px)')
    assert.include(result, `.responsive${SCOPE}`)
  })

  test('scopes rules inside @supports', ({ assert }) => {
    const css = `@supports (display: grid) {
  .grid { display: grid; }
}`
    const result = scopeCss(css, SCOPE)
    assert.include(result, '@supports (display: grid)')
    assert.include(result, `.grid${SCOPE}`)
  })

  test('passes @keyframes through unscoped', ({ assert }) => {
    const css = `@keyframes fade {
  from { opacity: 0; }
  to { opacity: 1; }
}`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, css)
    assert.notInclude(result, SCOPE)
  })

  test('passes @font-face through unscoped', ({ assert }) => {
    const css = `@font-face {
  font-family: 'MyFont';
  src: url('/font.woff2');
}`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, css)
  })

  test('scopes :root to the component selector', ({ assert }) => {
    const css = `:root { --color: red; }`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, `${SCOPE} { --color: red; }`)
  })

  test('scopes html to the component selector', ({ assert }) => {
    const css = `html { font-size: 16px; }`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, `${SCOPE} { font-size: 16px; }`)
  })

  test('::v-global() escape hatch leaves selector unscoped', ({ assert }) => {
    const css = `::v-global(.global-class) { color: green; }`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, `.global-class { color: green; }`)
  })

  test('::v-global() preserves every selector in its selector list', ({ assert }) => {
    const css = `::v-global(.one, .two > .three:hover) { color: green; }`
    const result = scopeCss(css, SCOPE)

    assert.equal(result, `.one, .two > .three:hover { color: green; }`)
    assert.notInclude(result, SCOPE)
  })

  test('preserves CSS comments', ({ assert }) => {
    const css = `/* button styles */
.btn { color: red; }`
    const result = scopeCss(css, SCOPE)
    assert.include(result, '/* button styles */')
    assert.include(result, `.btn${SCOPE}`)
  })

  test('handles empty CSS', ({ assert }) => {
    assert.equal(scopeCss('', SCOPE), '')
    assert.equal(scopeCss('   ', SCOPE), '   ')
  })

  test('handles nested @media and @supports', ({ assert }) => {
    const css = `@media (min-width: 768px) {
  @supports (display: flex) {
    .flex { display: flex; }
  }
}`
    const result = scopeCss(css, SCOPE)
    assert.include(result, '@media (min-width: 768px)')
    assert.include(result, '@supports (display: flex)')
    assert.include(result, `.flex${SCOPE}`)
  })

  test('scopes nested CSS rules recursively', ({ assert }) => {
    const result = scopeCss('.wrapper { .box { color: red; } }', SCOPE)

    assert.include(result, `.wrapper${SCOPE}`)
    assert.include(result, `.box${SCOPE}`)
  })

  test('parses escaped comma and colon selectors', ({ assert }) => {
    const result = scopeCss(String.raw`.has\,comma, .has\:colon { color: red; }`, SCOPE)

    assert.include(result, String.raw`.has\,comma${SCOPE}`)
    assert.include(result, String.raw`.has\:colon${SCOPE}`)
  })

  test('preserves comments adjacent to selectors', ({ assert }) => {
    const result = scopeCss('.before/* { selector boundary } */::before { content: ""; }', SCOPE)

    assert.include(result, `/* { selector boundary } */`)
    assert.include(result, `.before/* { selector boundary } */${SCOPE}::before`)
  })

  test('handles pseudo-selectors', ({ assert }) => {
    const css = `.btn:hover { color: blue; }`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, `.btn:hover${SCOPE} { color: blue; }`)
  })

  test('inserts the scope marker before pseudo-elements', ({ assert }) => {
    const css = `.box::before, .box::after { content: ''; }`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, `.box${SCOPE}::before, .box${SCOPE}::after { content: ''; }`)
  })

  test('inserts the scope marker before every terminal pseudo-element form', ({ assert }) => {
    const css = `.field::placeholder, .box::marker, .legacy:before { color: gray; }`
    const result = scopeCss(css, SCOPE)

    assert.equal(
      result,
      `.field${SCOPE}::placeholder, .box${SCOPE}::marker, .legacy${SCOPE}:before { color: gray; }`
    )
    assert.notInclude(result, `::placeholder${SCOPE}`)
    assert.notInclude(result, `::marker${SCOPE}`)
    assert.notInclude(result, `:before${SCOPE}`)
  })

  test('ignores bracket and parenthesis characters inside quoted attribute values', ({
    assert,
  }) => {
    const css = `[data-label="("]::before, [data-label="]"]::marker { content: ''; }`
    const result = scopeCss(css, SCOPE)

    assert.equal(
      result,
      `[data-label="("]${SCOPE}::before, [data-label="]"]${SCOPE}::marker { content: ''; }`
    )
    assert.notInclude(result, `::before${SCOPE}`)
    assert.notInclude(result, `::marker${SCOPE}`)
  })

  test('parses quoted brackets, parentheses, and braces in attribute selectors', ({ assert }) => {
    const css = `[data-bracket="["]::before, [data-paren="("]::placeholder, [data-brace="{"]::marker { content: ''; }`
    const result = scopeCss(css, SCOPE)

    assert.include(result, `[data-bracket="["]${SCOPE}::before`)
    assert.include(result, `[data-paren="("]${SCOPE}::placeholder`)
    assert.include(result, `[data-brace="{"]${SCOPE}::marker`)
  })

  test('handles attribute selectors', ({ assert }) => {
    const css = `input[type="text"] { border: 1px solid; }`
    const result = scopeCss(css, SCOPE)
    assert.equal(result, `input[type="text"]${SCOPE} { border: 1px solid; }`)
  })

  test('targets the marked element for both root and nested matches', ({ assert }) => {
    const result = scopeCss('.box { color: red; }', SCOPE)
    assert.include(result, `.box${SCOPE}`)
    assert.notInclude(result, `${SCOPE} .box`)
  })
})

test.group('markScopedElements', () => {
  test('stamps dynamic boolean attribute data-lw-<id> on own elements', ({ assert }) => {
    const html = '<section wire:id="parent"><div>own</div></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><div data-lw-parent>own</div></section>'
    )
  })

  test('stamps parent scope attribute on child root tag but skips child inner elements', ({
    assert,
  }) => {
    const html =
      '<section wire:id="parent"><article wire:id="child"><div class="box">child</div></article></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><article wire:id="child" data-lw-parent><div class="box">child</div></article></section>'
    )
  })

  test('does not duplicate data-lw-<id> if already present', ({ assert }) => {
    const html = '<section wire:id="parent" data-lw-parent><div data-lw-parent>own</div></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><div data-lw-parent>own</div></section>'
    )
  })

  test('resumes marking after a nested child with a void root', ({ assert }) => {
    const html = '<section wire:id="parent"><input wire:id="child"><p>after</p></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><input wire:id="child" data-lw-parent><p data-lw-parent>after</p></section>'
    )
  })

  test('resumes marking after a nested child with a self-closing root', ({ assert }) => {
    const html = '<section wire:id="parent"><child-view wire:id="child" /><p>after</p></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><child-view wire:id="child" data-lw-parent /><p data-lw-parent>after</p></section>'
    )
  })

  test('recognizes case and whitespace variants of script closing tags', ({ assert }) => {
    const html =
      '<section wire:id="parent"><script>const template = "<div>";</ScRiPt ><p>after</p></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><script data-lw-parent>const template = "<div>";</ScRiPt ><p data-lw-parent>after</p></section>'
    )
  })

  test('does not treat wire:id text inside a quoted value as an attribute', ({ assert }) => {
    const html = '<section wire:id="parent"><div title="wire:id=child">own</div></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><div title="wire:id=child" data-lw-parent>own</div></section>'
    )
  })

  test('does not reparse tags inside a malformed quoted attribute', ({ assert }) => {
    const html = '<section wire:id="parent"><div title="<span>broken</section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><div title="<span>broken</section>'
    )
  })

  test('preserves textarea contents containing tag-shaped text verbatim', ({ assert }) => {
    const html =
      '<section wire:id="parent"><textarea><strong>literal</strong></textarea><p>after</p></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><textarea data-lw-parent><strong>literal</strong></textarea><p data-lw-parent>after</p></section>'
    )
  })

  test('preserves title contents containing tag-shaped text verbatim', ({ assert }) => {
    const html = '<section wire:id="parent"><title><em>literal</em></title><p>after</p></section>'

    assert.equal(
      markScopedElements(html, 'parent'),
      '<section wire:id="parent" data-lw-parent><title data-lw-parent><em>literal</em></title><p data-lw-parent>after</p></section>'
    )
  })
})
