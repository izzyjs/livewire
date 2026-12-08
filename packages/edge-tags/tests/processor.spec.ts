import { test } from '@japa/runner'
import { processComponentTags } from '../src/processor.js'

test.group('processComponentTags — <mount::name> form', () => {
  test('a bare <mount::name /> self-closing tag resolves unchanged — no implicit /index', ({
    assert,
  }) => {
    const out = processComponentTags(`<ui::spacer />`)
    assert.equal(out, `@!component('ui::spacer', {})`)
  })

  test('converts a dotted <mount::name.nested /> self-closing tag, mapping dots to folder slashes', ({
    assert,
  }) => {
    const out = processComponentTags(`<ui::menu.separator />`)
    assert.equal(out, `@!component('ui::menu/separator', {})`)
  })

  test('converts a block <mount::name>...</mount::name> tag to @component(...)...@end', ({
    assert,
  }) => {
    const out = processComponentTags(`<ui::menu.item icon="plus">New post</ui::menu.item>`)
    assert.equal(out, `@component('ui::menu/item', {"icon":"plus"})\nNew post\n@end`)
  })

  test('a bare boolean attribute becomes true', ({ assert }) => {
    const out = processComponentTags(`<ui::menu.checkbox checked>Draft</ui::menu.checkbox>`)
    assert.equal(out, `@component('ui::menu/checkbox', {"checked":true})\nDraft\n@end`)
  })

  test(':prop="expr" passes the value through as a live expression, not a string', ({ assert }) => {
    const out = processComponentTags(`<ui::select :value="status" />`)
    assert.equal(out, `@!component('ui::select', {"value":status})`)
  })

  test('{{ expr }} inside a plain string attribute interpolates into a template literal', ({
    assert,
  }) => {
    const out = processComponentTags(`<ui::menu.item suffix="{{ count }} items" />`)
    assert.equal(out, `@!component('ui::menu/item', {"suffix":\`\${count} items\`})`)
  })

  test('works with a mount name other than "ui" — the processor is not hardcoded to it', ({
    assert,
  }) => {
    const out = processComponentTags(`<app::layout.header />`)
    assert.equal(out, `@!component('app::layout/header', {})`)
  })
})

test.group('processComponentTags — <x-name> form (no disk prefix)', () => {
  test('a bare <x-name /> self-closing tag resolves unchanged — no implicit /index, no disk prefix', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-spacer />`)
    assert.equal(out, `@!component('spacer', {})`)
  })

  test('a dotted <x-name.nested> block tag maps dots to folder slashes', ({ assert }) => {
    const out = processComponentTags(`<x-menu.item icon="plus">New post</x-menu.item>`)
    assert.equal(out, `@component('menu/item', {"icon":"plus"})\nNew post\n@end`)
  })

  test('a hyphenated (non-dotted) name is passed through literally, not treated as nesting', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-my-widget />`)
    assert.equal(out, `@!component('my-widget', {})`)
  })
})

test.group('processComponentTags — shared behavior', () => {
  test("<x-slot:name>...</x-slot:name> becomes @slot('name')...@end", ({ assert }) => {
    const out = processComponentTags(`<x-slot:trigger><button>Open</button></x-slot:trigger>`)
    assert.equal(out, `@slot('trigger')\n<button>Open</button>\n@end`)
  })

  test('nested tags inside another tag block both get converted (mount:: outer, x- inner)', ({
    assert,
  }) => {
    const out = processComponentTags(
      `<ui::menu><x-menu.item icon="plus">New post</x-menu.item></ui::menu>`
    )
    assert.equal(
      out,
      `@component('ui::menu', {})\n@component('menu/item', {"icon":"plus"})\nNew post\n@end\n@end`
    )
  })

  test('a slot nested inside a component block is converted too, mixing both tag forms', ({
    assert,
  }) => {
    const out = processComponentTags(
      `<ui::dropdown><x-slot:trigger><x-button>Open</x-button></x-slot:trigger></ui::dropdown>`
    )
    assert.equal(
      out,
      `@component('ui::dropdown', {})\n@slot('trigger')\n@component('button', {})\nOpen\n@end\n@end\n@end`
    )
  })

  test('leaves ordinary text and unrelated Edge syntax untouched', ({ assert }) => {
    const out = processComponentTags(`@if(x)\n  {{ y }}\n@end`)
    assert.equal(out, `@if(x)\n  {{ y }}\n@end`)
  })

  test('leaves plain HTML tags untouched', ({ assert }) => {
    const out = processComponentTags(`<div class="foo"><span>hi</span></div>`)
    assert.equal(out, `<div class="foo"><span>hi</span></div>`)
  })

  test('colon-separated attribute keys are converted to camelCase', ({ assert }) => {
    const out = processComponentTags(`<ui::button tooltip="Save" tooltip:position="bottom" />`)
    assert.equal(out, `@!component('ui::button', {"tooltip":"Save","tooltipPosition":"bottom"})`)
  })

  test('multiple colons in attribute key are all converted', ({ assert }) => {
    const out = processComponentTags(`<ui::widget foo:bar:baz="value" />`)
    assert.equal(out, `@!component('ui::widget', {"fooBarBaz":"value"})`)
  })

  test('bare boolean colon-separated attribute becomes true', ({ assert }) => {
    const out = processComponentTags(`<ui::button tooltip:interactive>Click</ui::button>`)
    assert.equal(out, `@component('ui::button', {"tooltipInteractive":true})\nClick\n@end`)
  })

  test('wire: attributes are not converted to camelCase', ({ assert }) => {
    const out = processComponentTags(`<ui::input wire:model="name" wire:click="save" />`)
    assert.equal(out, `@!component('ui::input', {"wire:model":"name","wire:click":"save"})`)
  })

  test('wire:model.live is preserved as-is', ({ assert }) => {
    const out = processComponentTags(`<ui::input wire:model.live="name" />`)
    assert.equal(out, `@!component('ui::input', {"wire:model.live":"name"})`)
  })

  test('@-prefixed (Alpine) attributes keep the @ in the key and are passed as strings', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-button @click="open = true" />`)
    assert.equal(out, `@!component('button', {"@click":"open = true"})`)
  })

  test('a bare @-prefixed attribute becomes true without a spurious "@" key', ({ assert }) => {
    const out = processComponentTags(`<x-button @click />`)
    assert.equal(out, `@!component('button', {"@click":true})`)
  })

  test('unquoted attribute values are parsed as strings, not garbage boolean keys', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-alert type=warning />`)
    assert.equal(out, `@!component('alert', {"type":"warning"})`)
  })

  test('unquoted values mix with quoted and bare attributes', ({ assert }) => {
    const out = processComponentTags(`<x-alert type=warning title="Heads up" dismissible />`)
    assert.equal(
      out,
      `@!component('alert', {"type":"warning","title":"Heads up","dismissible":true})`
    )
  })

  test('x-on: (Alpine) attribute keys are not camelCased', ({ assert }) => {
    const out = processComponentTags(`<x-button x-on:click="doThing()" />`)
    assert.equal(out, `@!component('button', {"x-on:click":"doThing()"})`)
  })

  test(':class bound expressions still pass through as live expressions', ({ assert }) => {
    const out = processComponentTags(`<x-button :class="active ? 'a' : 'b'" />`)
    assert.equal(out, `@!component('button', {"class":active ? 'a' : 'b'})`)
  })

  test('data-* attribute keys with colons are not camelCased', ({ assert }) => {
    const out = processComponentTags(`<x-button data-foo:bar="x" />`)
    assert.equal(out, `@!component('button', {"data-foo:bar":"x"})`)
  })

  test('v- (Vue) attribute keys with colons are not camelCased', ({ assert }) => {
    const out = processComponentTags(`<x-button v-on:click="doThing()" />`)
    assert.equal(out, `@!component('button', {"v-on:click":"doThing()"})`)
  })

  test('framework directives and custom colon props coexist on the same tag', ({ assert }) => {
    const out = processComponentTags(
      `<ui::button x-on:click="go()" tooltip:position="bottom" @click="open = true" />`
    )
    assert.equal(
      out,
      `@!component('ui::button', {"x-on:click":"go()","tooltipPosition":"bottom","@click":"open = true"})`
    )
  })

  test('multiline self-closing tags are converted correctly', ({ assert }) => {
    const input = `<ui::input\n  name="email"\n  label="E-mail"\n/>`
    const out = processComponentTags(input)
    assert.equal(out, `@!component('ui::input', {"name":"email","label":"E-mail"})`)
  })
})

test.group('processComponentTags — <x-mount::name> form (edge-tags compatibility)', () => {
  test('a bare <x-diskName::name /> self-closing tag resolves with the disk prefix', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-ui::avatar />`)
    assert.equal(out, `@!component('ui::avatar', {})`)
  })

  test('a dotted <x-diskName::name.nested /> maps dots to folder slashes, keeping the disk prefix', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-ui::menu.item icon="plus">New post</x-ui::menu.item>`)
    assert.equal(out, `@component('ui::menu/item', {"icon":"plus"})\nNew post\n@end`)
  })

  test('attributes on <x-diskName::name> parse identically to the bare <mount::name> form', ({
    assert,
  }) => {
    const out = processComponentTags(`<x-ui::button :value="status" tooltip:position="top" />`)
    assert.equal(out, `@!component('ui::button', {"value":status,"tooltipPosition":"top"})`)
  })
})

test.group('processComponentTags — <x-slot name="..."> form (edge-tags compatibility)', () => {
  test('<x-slot name="footer">...</x-slot> becomes @slot(\'footer\')...@end', ({ assert }) => {
    const out = processComponentTags(`<x-slot name="footer">Footer content</x-slot>`)
    assert.equal(out, `@slot('footer')\nFooter content\n@end`)
  })

  test('both slot syntaxes coexist in the same template without interfering', ({ assert }) => {
    const out = processComponentTags(
      `<x-slot:header>Header</x-slot:header><x-slot name="footer">Footer</x-slot>`
    )
    assert.equal(out, `@slot('header')\nHeader\n@end@slot('footer')\nFooter\n@end`)
  })
})
