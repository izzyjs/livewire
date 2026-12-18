# @izzyjs/edge-tags

Transpile HTML-like tag syntax into native [Edge.js](https://edgejs.dev)
components — `<x-button>`, `<ui::button>`, slots, and everything in
between.

Originally inspired by [KABBOUCHI/edge-tags](https://github.com/KABBOUCHI/edge-tags);
this package absorbs and extends its functionality with disk-qualified
bare tags, richer attribute parsing, and support for both slot syntaxes
below.

## Installation

```sh
pnpm add @izzyjs/edge-tags
```

```typescript
import { Edge } from 'edge.js'
import { processComponentTags } from '@izzyjs/edge-tags'

const edge = Edge.create()

edge.processor.process('raw', (data) => {
  data.raw = processComponentTags(data.raw)
})
```

## Supported syntax

| Tag                               | Resolves to                 | Notes                                                                               |
| --------------------------------- | --------------------------- | ----------------------------------------------------------------------------------- |
| `<x-name>`                        | `@component('name')`        | No disk prefix — resolves against Edge's default component resolution               |
| `<x-name.nested>`                 | `@component('name/nested')` | Dots become folder separators                                                       |
| `<mount::name>`                   | `@component('mount::name')` | Bare disk-qualified — `mount` is whatever was passed to `edge.mount(mount, ...)`    |
| `<x-mount::name>`                 | `@component('mount::name')` | `x`-prefixed disk-qualified form (compatible with the original `edge-tags` package) |
| `<x-slot:name>...</x-slot:name>`  | `@slot('name')...@end`      | Colon form                                                                          |
| `<x-slot name="...">...</x-slot>` | `@slot('name')...@end`      | Attribute form (compatible with the original `edge-tags` package)                   |

### Attributes

- `name="value"` → string prop
- `:name="expr"` → raw JS expression, passed through unquoted
- `name="{{ expr }} text"` → template-literal interpolation
- `foo:bar="value"` → camelCased to `fooBar`
- `wire:*` attributes are always passed through verbatim, never camelCased
- Bare attributes (no `=`) → `true`

## Editor support

With the [Edge language server](https://github.com/izzyjs/edge-volar) (the `Edge (Volar)` VS Code extension or
`edge-volar-lsp`), these elements are checked like `@component` calls: `<x-button size="xl" />` is checked against
the button's props on the attribute itself, `:tone="variant"` gets hover and completion, and Ctrl/Cmd+click on the
element opens the component. Nothing to configure: the server finds this package through its `edgeLsp` field.

## License

MIT
