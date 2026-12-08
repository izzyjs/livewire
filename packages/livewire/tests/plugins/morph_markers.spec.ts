import { test } from '@japa/runner'
import { Edge } from 'edge.js'
import { processMorphMarkers } from '../../src/plugins/edge/morph_markers.js'
import { edgePluginLivewire } from '../../src/plugins/edge/plugin.js'
import { setupApp } from '../helpers.js'
import { LivewireFactory } from '../../factories/livewire_factory.js'

test.group('Edge Morph Comment Markers', () => {
  test('injects BLOCK and ENDBLOCK markers for @if and @end', ({ assert }) => {
    const template = `@if(isActive)
  <div>Active</div>
@end`

    const result = processMorphMarkers(template)

    assert.include(result, '<!--[if BLOCK]><![endif]-->')
    assert.include(result, '<!--[if ENDBLOCK]><![endif]-->')
    assert.match(
      result,
      /@if\(isActive\)\s*<!--\[if BLOCK\]><!\[endif\]-->[\s\S]*<!--\[if ENDBLOCK\]><!\[endif\]-->\s*@end/
    )
  })

  test('keeps the Edge newline trim marker attached to the directive', ({ assert }) => {
    const template = `@each(node in nodes)~
  <div>{{ node }}</div>
@end~`

    const result = processMorphMarkers(template)

    assert.match(result, /@each\(node in nodes\)~\s*<!--\[if BLOCK\]><!\[endif\]-->/)
    assert.match(result, /<!--\[if ENDBLOCK\]><!\[endif\]-->\s*@end~/)
    assert.notMatch(result, /\)\s*<!--\[if BLOCK\]><!\[endif\]-->~/)
  })

  test('injects markers across @if, @elseif, @else, and @end branches', ({ assert }) => {
    const template = `@if(role === 'admin')
  <h1>Admin</h1>
@elseif(role === 'editor')
  <h2>Editor</h2>
@else
  <h3>User</h3>
@end`

    const result = processMorphMarkers(template)

    const blockCount = (result.match(/<!--\[if BLOCK\]><!\[endif\]-->/g) || []).length
    const endBlockCount = (result.match(/<!--\[if ENDBLOCK\]><!\[endif\]-->/g) || []).length

    assert.equal(blockCount, 3)
    assert.equal(endBlockCount, 3)
  })

  test('injects markers for @each loops', ({ assert }) => {
    const template = `@each(user in users)
  <li>{{ user.name }}</li>
@end`

    const result = processMorphMarkers(template)

    assert.include(result, '<!--[if BLOCK]><![endif]-->')
    assert.include(result, '<!--[if ENDBLOCK]><![endif]-->')
  })

  test('correctly handles nested blocks and leaves non-morph @slot and @component tags untouched', ({
    assert,
  }) => {
    const template = `@component('card')
  @slot('header')
    @if(hasTitle)
      <h1>Title</h1>
    @end
  @end
@end`

    const result = processMorphMarkers(template)

    const blockCount = (result.match(/<!--\[if BLOCK\]><!\[endif\]-->/g) || []).length
    const endBlockCount = (result.match(/<!--\[if ENDBLOCK\]><!\[endif\]-->/g) || []).length

    assert.equal(blockCount, 1)
    assert.equal(endBlockCount, 1)
  })

  test('Edge renderer renders HTML comments into output when compiled', async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const template = `<div>
@if(show)
  <p>Visible Content</p>
@end
</div>`

    const output = await edge.renderRaw(template, { show: true })

    assert.include(output, '<!--[if BLOCK]><![endif]-->')
    assert.include(output, '<p>Visible Content</p>')
    assert.include(output, '<!--[if ENDBLOCK]><![endif]-->')
  })

  test('injectMorphMarkers: false disables marker injection', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app)
      .merge({ config: { injectMorphMarkers: false } })
      .create()
    const edge = Edge.create().use(edgePluginLivewire(app, livewire, '1.0.0'))

    const template = `<div>
@if(show)
  <p>Visible Content</p>
@end
</div>`

    const output = await edge.renderRaw(template, { show: true })

    assert.notInclude(output, '<!--[if BLOCK]><![endif]-->')
    assert.include(output, '<p>Visible Content</p>')
    assert.notInclude(output, '<!--[if ENDBLOCK]><![endif]-->')
  })

  test('handles @unless, @for, and @else if with nested expressions', ({ assert }) => {
    const template = `@unless(users.length === 0)
  <ul>
  @for(user of users)
    <li>{{ user.name }}</li>
  @end
  </ul>
@else if(isPending)
  <p>Pending</p>
@else
  <p>Empty</p>
@end`

    const result = processMorphMarkers(template)

    const blockCount = (result.match(/<!--\[if BLOCK\]><!\[endif\]-->/g) || []).length
    const endBlockCount = (result.match(/<!--\[if ENDBLOCK\]><!\[endif\]-->/g) || []).length

    assert.equal(blockCount, 4) // unless, for, else if, else
    assert.equal(endBlockCount, 4)
  })

  test('handles whitespace between directive name and arguments correctly', ({ assert }) => {
    const template = `@if (isActive)
  <div>Active</div>
@end`

    const result = processMorphMarkers(template)

    assert.match(result, /@if \(isActive\)\s*<!--\[if BLOCK\]><!\[endif\]-->/)
    assert.include(result, '<!--[if ENDBLOCK]><![endif]-->')
  })

  test('ignores escaped directives like @@if', ({ assert }) => {
    const template = `@@if(isActive)
  <div>Not processed</div>
@@end`

    const result = processMorphMarkers(template)

    assert.notInclude(result, '<!--[if BLOCK]><![endif]-->')
    assert.notInclude(result, '<!--[if ENDBLOCK]><![endif]-->')
  })
})
