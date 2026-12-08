import { test } from '@japa/runner'
import { Slot } from '../../../src/features/support_slots/slot.js'
import { PlaceholderSlot } from '../../../src/features/support_slots/placeholder_slot.js'
import { SlotProxy } from '../../../src/features/support_slots/slot_proxy.js'

test.group('Slot', () => {
  test('toHtml() wraps content in FRAGMENT/ENDFRAGMENT markers', ({ assert }) => {
    const slot = new Slot('footer', '<p>Footer content</p>', 'comp-1')
    const html = slot.toHtml()

    assert.include(html, '<!--[if FRAGMENT:')
    assert.include(html, 'name=footer')
    assert.include(html, 'type=slot')
    assert.include(html, 'id=comp-1')
    assert.include(html, 'mode=morph')
    assert.include(html, '<p>Footer content</p>')
    assert.include(html, '<!--[if ENDFRAGMENT:')
    assert.notInclude(html, 'parent=') // no parentComponentId passed
  })

  test('toHtml() includes parent metadata when parentComponentId is set', ({ assert }) => {
    const slot = new Slot('footer', 'x', 'comp-1', 'parent-1')

    assert.include(slot.toHtml(), 'parent=parent-1')
  })
})

test.group('PlaceholderSlot', () => {
  test('toHtml() wraps empty content with mode=skip', ({ assert }) => {
    const placeholder = new PlaceholderSlot('footer', 'comp-1', 'parent-1')
    const html = placeholder.toHtml()

    assert.include(html, 'mode=skip')
    assert.include(html, 'name=footer')
    assert.include(html, 'parent=parent-1')
    // Content between the markers is empty
    const inner = html.match(/<!--\[if FRAGMENT:.*?\]><!\[endif\]-->(.*)<!--\[if ENDFRAGMENT/s)
    assert.equal(inner?.[1], '')
  })
})

test.group('SlotProxy', () => {
  test('get() returns the named slot when it exists', ({ assert }) => {
    const fakeComponent = { getId: () => 'comp-1' } as any
    const footerSlot = new Slot('footer', 'Footer!', 'comp-1')
    const proxy = new SlotProxy(fakeComponent, [footerSlot])

    assert.equal(proxy.get('footer'), footerSlot)
  })

  test('get() returns an empty Slot when the name does not exist', ({ assert }) => {
    const fakeComponent = { getId: () => 'comp-1' } as any
    const proxy = new SlotProxy(fakeComponent, [])

    const result = proxy.get('missing')
    assert.instanceOf(result, Slot)
    assert.equal(result.content, '')
  })

  test('has() reflects whether a named slot exists', ({ assert }) => {
    const fakeComponent = { getId: () => 'comp-1' } as any
    const proxy = new SlotProxy(fakeComponent, [new Slot('default', 'x', 'comp-1')])

    assert.isTrue(proxy.has('default'))
    assert.isFalse(proxy.has('footer'))
  })

  test('toString() renders the default slot', ({ assert }) => {
    const fakeComponent = { getId: () => 'comp-1' } as any
    const proxy = new SlotProxy(fakeComponent, [new Slot('default', 'Hello', 'comp-1')])

    assert.include(proxy.toString(), 'Hello')
  })
})
