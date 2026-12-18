import { FRAMEWORK_ATTRIBUTE_PREFIXES } from './processor.js'

/*
 * Plug-in for the Edge language server (edge-volar), found through the `edgeLsp` field of package.json. It declares
 * the element syntax processComponentTags rewrites, and the server applies the same rewrite while keeping every
 * attribute mapped to the template: `<x-button size="xl" />` is checked against the button's props, `:tone="variant"`
 * gets hover and completion, and go-to on the element opens the component.
 */

/*
 * The part of edge-volar's plug-in contract this plug-in uses (edge-volar/types, api 3).
 * shortcut: copied until edge-volar is on npm, then `import type { EdgePlugin } from 'edge-volar/types'`.
 */
interface ElementSyntax {
  prefix: string
  tag: string
  name: 'view' | 'name'
  disks?: boolean
  slot?: string
  verbatim?: string[]
}

interface EdgePlugin {
  name: string
  api: 3
  activate(): { elements: ElementSyntax[] }
}

/** `<x-name>`, `<x-name.nested>`, `<x-disk::name>`, `<disk::name>` and `<x-slot:name>`, as processComponentTags reads them */
export const edgeTagsElements: ElementSyntax = {
  prefix: 'x-',
  tag: 'component',
  name: 'view',
  disks: true,
  slot: 'x-slot',
  verbatim: FRAMEWORK_ATTRIBUTE_PREFIXES,
}

const plugin: EdgePlugin = {
  name: 'edge-tags',
  api: 3,
  activate: () => ({ elements: [edgeTagsElements] }),
}

export default plugin
