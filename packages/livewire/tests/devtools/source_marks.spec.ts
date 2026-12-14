import { test } from '@japa/runner'
import { markTemplateSource } from '../../src/devtools/source_marks.js'

test.group('Devtools source marks', () => {
  test('marks the first element after comments and Edge tags', ({ assert }) => {
    const raw = [
      '{{--',
      '  Izzy UI · button (renders <a> or <button>)',
      '--}}',
      '@let(tag = href ? "a" : "button")',
      '<!-- note -->',
      '<button type="button" class="x">',
      '  <span>hi</span>',
      '</button>',
    ].join('\n')
    const out = markTemplateSource(raw, 'resources/views/components/ui/button.edge')
    assert.include(
      out,
      '<button data-dev-src="resources/views/components/ui/button.edge:6" type="button"'
    )
    assert.equal(out.match(/data-dev-src/g)!.length, 1)
  })

  test('leaves templates it cannot mark safely as they are', ({ assert }) => {
    for (const raw of [
      '<x-card>hi</x-card>',
      '<ui::card>hi</ui::card>',
      '<script>alert(1)</script>',
      '@if(a < b)\n<div></div>\n@end',
      '{{-- unclosed',
      'just text',
      '<div data-dev-src="already:1"></div>',
    ]) {
      assert.equal(markTemplateSource(raw, 'a.edge'), raw, raw)
    }
  })

  test('marks a dynamic tag after its name', ({ assert }) => {
    assert.equal(
      markTemplateSource('<{{ tag }} class="x">', 'b.edge'),
      '<{{ tag }} data-dev-src="b.edge:1" class="x">'
    )
    assert.equal(markTemplateSource('<{{{ raw }}}>', 'b.edge'), '<{{{ raw }}}>')
  })

  test('escapes the path', ({ assert }) => {
    assert.equal(
      markTemplateSource('<div>', 'we"ird&<.edge'),
      '<div data-dev-src="we&quot;ird&amp;&lt;.edge:1">'
    )
  })
})
