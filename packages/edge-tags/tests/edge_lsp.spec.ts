import { test } from '@japa/runner'
import plugin, { edgeTagsElements } from '../src/edge_lsp.js'
import { processComponentTags } from '../src/processor.js'

test.group('Edge language server plug-in', () => {
  test('declares the element syntax processComponentTags rewrites', ({ assert }) => {
    assert.deepEqual(plugin.activate().elements, [edgeTagsElements])
    assert.equal(plugin.api, 3)
  })

  test('every declared form is one the processor rewrites', ({ assert }) => {
    const { prefix, slot } = edgeTagsElements
    const forms = [
      `<${prefix}button />`,
      `<${prefix}menu.item></${prefix}menu.item>`,
      `<${prefix}ui::card />`,
      '<ui::card />',
      `<${prefix}card><${slot}:footer>ok</${slot}:footer></${prefix}card>`,
    ]
    for (const form of forms) {
      assert.notInclude(processComponentTags(form), '<', form)
    }
  })

  test('framework attributes stay verbatim in both', ({ assert }) => {
    assert.include(edgeTagsElements.verbatim ?? [], 'wire:')
    assert.include(processComponentTags('<x-input wire:model="title" />'), '"wire:model":"title"')
  })
})
