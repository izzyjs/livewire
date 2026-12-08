import { test } from '@japa/runner'
import { AttributeBag } from '../../../src/features/support_html_attribute_forwarding/attribute_bag.js'
import { stringifyHtmlAttributes } from '../../../src/utils/html.js'

test.group('AttributeBag', () => {
  test('get and has basic checks', ({ assert }) => {
    const bag = new AttributeBag({ id: 'main', disabled: true })

    assert.isTrue(bag.has('id'))
    assert.isTrue(bag.has('disabled'))
    assert.isFalse(bag.has('class'))

    assert.equal(bag.get('id'), 'main')
    assert.equal(bag.get('disabled'), true)
    assert.isNull(bag.get('class'))
    assert.equal(bag.get('class', 'default-class'), 'default-class')
  })

  test('class() when no class attribute is present returns AttributeBag with class equal to defaultClasses', ({
    assert,
  }) => {
    const bag = new AttributeBag({ id: 'btn' })
    const newBag = bag.class('bg-white')

    assert.instanceOf(newBag, AttributeBag)
    assert.equal(newBag.get('class'), 'bg-white')
    assert.equal(newBag.get('id'), 'btn')
  })

  test('class() when class attribute is already present returns AttributeBag with merged class equal to defaultClasses passed', ({
    assert,
  }) => {
    const bag = new AttributeBag({ class: 'border-b', id: 'btn' })
    const newBag = bag.class('bg-white')

    assert.instanceOf(newBag, AttributeBag)
    assert.equal(newBag.get('class'), 'bg-white border-b')
    assert.equal(newBag.get('id'), 'btn')
  })

  test('merge() fills default if key absent, does not overwrite existing key', ({ assert }) => {
    const bag = new AttributeBag({ id: 'y', type: 'submit' })
    const newBag = bag.merge({ id: 'x', name: 'btn-name' })

    assert.instanceOf(newBag, AttributeBag)
    assert.equal(newBag.get('id'), 'y')
    assert.equal(newBag.get('type'), 'submit')
    assert.equal(newBag.get('name'), 'btn-name')
  })

  test('toString() returns exact output of stringifyHtmlAttributes(this.attributes)', ({
    assert,
  }) => {
    const attributes = { 'id': 'main', 'class': 'bg-white border-b', 'data-action': 'click' }
    const bag = new AttributeBag(attributes)

    assert.equal(bag.toString(), stringifyHtmlAttributes(attributes))
  })
})
