/*
 * adonisjs-livewire
 *
 * Plug-in for the Edge language server (edge-volar), found through the `edgeLsp` field of package.json.
 * A Livewire template's state is its component: `{{ count }}` has the type of `Counter.count`, an unknown name is
 * an error, Ctrl/Cmd+click opens the class, and wire:* directives are checked against the component's members.
 * Everything comes from the contract the codegen writes (.adonisjs/livewire/components.json).
 */

import fs from 'node:fs'
import path from 'node:path'
import type { ComponentContract, LivewireManifest } from './codegen/types.js'

/*
 * The part of edge-volar's plug-in contract this plug-in uses (edge-volar/types, api 3).
 * shortcut: copied until edge-volar is on npm, then `import type { EdgePlugin } from 'edge-volar/types'`.
 */
interface DocReference {
  name: string
  url: string
}

interface DirectiveSet {
  prefix: string
  label: string
  directives: [name: string, doc: string][]
  target(directive: string): 'methods' | 'properties' | undefined
  extraMethods?: [name: string, doc: string][]
  isHiddenMethod?(name: string): boolean
  references?: DocReference[]
}

interface ElementSyntax {
  prefix: string
  tag: string
  name: 'view' | 'name'
  verbatim?: string[]
}

interface HtmlCustomData {
  tags?: {
    name: string
    description?: string
    references?: DocReference[]
  }[]
}

interface PluginContribution {
  tags?: Record<
    string,
    {
      block: boolean
      seekable: boolean
      call?: string
      description?: string
      references?: DocReference[]
    }
  >
  elements?: ElementSyntax[]
  stateFor?: (relPath: string) => { type: string; strict: boolean } | undefined
  emit?: () => { path: string; content: string }[]
  watch?: string[]
  directives?: DirectiveSet[]
  htmlData?: HtmlCustomData
}

interface EdgePlugin {
  name: string
  api: 2 | 3
  activate(context: { root: string; outDir: string }): PluginContribution | undefined
}

export const MANIFEST = '.adonisjs/livewire/components.json'

/** Livewire directives: [name, what it does] */
const DIRECTIVES: [name: string, doc: string][] = [
  ['wire:model', 'Two-way binding to a property, synced on the next request'],
  ['wire:model.live', 'Binding synced on every input (debounced 150ms)'],
  ['wire:model.blur', 'Binding synced when the field loses focus'],
  ['wire:model.change', 'Binding synced on the change event'],
  ['wire:model.live.debounce.500ms', 'Live binding with a custom debounce'],
  ['wire:model.number', 'Binding cast to a number'],
  ['wire:model.boolean', 'Binding cast to a boolean'],
  ['wire:model.fill', 'Take the initial value from the HTML value attribute'],
  ['wire:click', 'Call a component method on click'],
  ['wire:click.prevent', 'Call a method on click, preventing the default action'],
  ['wire:submit', 'Call a method when the form is submitted (default prevented)'],
  ['wire:keydown', 'Call a method on keydown'],
  ['wire:keydown.enter', 'Call a method when Enter is pressed'],
  ['wire:keyup', 'Call a method on keyup'],
  ['wire:change', 'Call a method on change'],
  ['wire:blur', 'Call a method on blur'],
  ['wire:focus', 'Call a method on focus'],
  ['wire:input', 'Call a method on input'],
  ['wire:init', 'Call a method right after the component renders'],
  ['wire:poll', 'Refresh the component every 2.5s (or call a method)'],
  ['wire:poll.5s', 'Refresh the component every 5 seconds'],
  ['wire:loading', 'Show this element while a request is in flight'],
  ['wire:loading.remove', 'Hide this element while a request is in flight'],
  ['wire:loading.attr', 'Add an attribute while loading (e.g. disabled)'],
  ['wire:loading.class', 'Add classes while loading'],
  ['wire:target', 'Scope wire:loading/wire:dirty to an action or property'],
  ['wire:dirty', 'Show while a bound property differs from the server value'],
  ['wire:offline', 'Show while the browser is offline'],
  ['wire:key', 'Stable key for an element in a loop'],
  ['wire:ignore', 'Never morph this element or its children'],
  ['wire:ignore.self', 'Never morph this element, but update its children'],
  ['wire:navigate', 'SPA-style navigation for this link'],
  ['wire:navigate.hover', 'SPA navigation, prefetched on hover'],
  ['wire:confirm', 'Ask for confirmation before running the action'],
  ['wire:transition', 'Animate the element when it is shown or hidden'],
  ['wire:stream', 'Target for streamed content'],
  ['wire:replace', 'Replace the element instead of morphing it'],
  ['wire:show', 'Show or hide the element from an expression'],
  ['wire:text', 'Set the element text from an expression'],
  ['wire:cloak', 'Hide the element until Livewire has initialized'],
  ['wire:current', 'Add classes when the link matches the current URL'],
  ['wire:ref', 'Name this element so the component can target it'],
]

/** Magic actions, valid wherever a directive names a method */
const MAGIC: [name: string, doc: string][] = [
  ['$refresh', 'Re-render the component without calling a method'],
  ['$set', "Set a property: $set('count', 0)"],
  ['$toggle', "Flip a boolean property: $toggle('open')"],
  ['$dispatch', "Dispatch an event: $dispatch('saved')"],
  ['$parent', 'Call a method on the parent component: $parent.save()'],
]

// these directives take selectors, durations or expressions, never a member of the component
const NOT_A_MEMBER =
  /^(key|ignore|loading|target|dirty|offline|poll|navigate|transition|stream|replace|show|text|current|cloak|ref|confirm|id|sort)\b/

// the browser can never call lifecycle hooks
const LIFECYCLE =
  /^(render|mount|boot|booted|hydrate|dehydrate|rendering|rendered|exception|updating|updated)/

/** What the value of `wire:<directive>` names: `wire:model*` a property, other events a method */
export function directiveTarget(directive: string): 'methods' | 'properties' | undefined {
  if (/^model(\.|$)/.test(directive)) {
    return 'properties'
  }
  return /^[a-z]/.test(directive) && !NOT_A_MEMBER.test(directive) ? 'methods' : undefined
}

/** `<livewire:counter count="5" />` -> `@!livewire('counter', { count: "5" })`, as the Edge plugin rewrites it */
export const livewireElements: ElementSyntax = {
  prefix: 'livewire:',
  tag: 'livewire',
  name: 'name',
  verbatim: ['wire:', 'x-', '@', 'data-'],
}

const LIVEWIRE_DOCS: DocReference[] = [
  { name: 'AdonisJS Livewire Docs', url: 'https://adonisjs-livewire.izzyjs.com' },
]

export const livewireDirectives: DirectiveSet = {
  prefix: 'wire:',
  label: 'Livewire',
  directives: DIRECTIVES,
  target: directiveTarget,
  extraMethods: MAGIC,
  isHiddenMethod: (name) => LIFECYCLE.test(name),
  references: LIVEWIRE_DOCS,
}

/** The manifest, read again only when it changed on disk (the codegen rewrites it while the app runs) */
function manifestReader(file: string) {
  let cached: { mtime: number; manifest: LivewireManifest | undefined } | undefined
  return () => {
    const mtime = fs.existsSync(file) ? fs.statSync(file).mtimeMs : -1
    if (cached?.mtime !== mtime) {
      cached = {
        mtime,
        manifest:
          mtime < 0 ? undefined : (JSON.parse(fs.readFileSync(file, 'utf8')) as LivewireManifest),
      }
    }
    return cached.manifest
  }
}

/** Rewrites relative `import("./...")` specifiers from the component's folder to be relative to `outDir`. */
function rebaseType(text: string, componentSource: string, root: string, outDir: string): string {
  const importPath = (target: string) => {
    const rel = path.relative(outDir, path.join(root, target)).split(path.sep).join('/')
    return rel.startsWith('.') ? rel : `./${rel}`
  }

  return text.replace(/import\((["'])(\.[^"']*)\1\)/g, (_, quote: string, specifier: string) => {
    const target = path.posix.join(path.posix.dirname(componentSource), specifier)
    return `import(${quote}${importPath(target)}${quote})`
  })
}

/**
 * The raw component type (class instance or SFC members), without extra `render()` data.
 * Used as the base for both `LivewireProps` (mount attributes) and `LivewireState` (template scope).
 */
function componentType(component: ComponentContract, root: string, outDir: string): string {
  const importPath = (target: string) => {
    const rel = path.relative(outDir, path.join(root, target)).split(path.sep).join('/')
    return rel.startsWith('.') ? rel : `./${rel}`
  }

  if (!component.source.endsWith('.edge')) {
    // AdonisJS apps resolve NodeNext: the import names the .js file
    const specifier = importPath(component.source).replace(/\.(ts|tsx|js)$/, '.js')
    return `InstanceType<typeof import(${JSON.stringify(specifier)}).default>`
  }

  const typeOf = (type: { text: string; kind: string }) =>
    type.kind === 'known' ? rebaseType(type.text, component.source, root, outDir) : 'any'
  const props = Object.entries(component.props).map(
    ([name, type]) => `${JSON.stringify(name)}: ${typeOf(type)}`
  )
  const methods = Object.entries(component.methods).map(
    ([name, params]) =>
      `${JSON.stringify(name)}(${params.map((type, i) => `arg${i}: ${typeOf(type)}`).join(', ')}): unknown`
  )
  return `{ ${[...props, ...methods].join('; ')} }`
}

/** `// @source file:line:col`: sends the editor's go-to there (edge-volar) */
function sourceComment(component: ComponentContract, root: string, outDir: string) {
  const file = path.relative(outDir, path.join(root, component.source)).split(path.sep).join('/')
  return (at: { line: number; column: number } | undefined, indent: string) =>
    at && at.line > 0 ? `${indent}// @source ${file}:${at.line}:${at.column}\n` : ''
}

/**
 * The component as its template sees it: its members, with each `@computed()` method read as its awaited value (the
 * Edge plugin awaits computed names in the template).
 */
function componentState(component: ComponentContract, root: string, outDir: string): string {
  const base = componentType(component, root, outDir)
  const computed = Object.entries(component.computed ?? {})
  if (computed.length === 0 || component.source.endsWith('.edge')) {
    return base
  }

  const source = sourceComment(component, root, outDir)
  const keys = computed.map(([name]) => JSON.stringify(name)).join(' | ')
  const fields = computed.map(
    ([name, { method, line, column }]) =>
      `${source({ line, column }, '    ')}    ${JSON.stringify(name)}: Awaited<ReturnType<${base}[${JSON.stringify(method)}]>>`
  )
  return `Omit<${base}, ${keys}> & {\n${fields.join('\n')}\n  }`
}

/**
 * The template state: the component, plus the locals `render()` passes (one union member per render call, so a
 * discriminant like `screen: 'ok'` narrows). Locals only add names: a local named like a member keeps the member's
 * type and go-to, and when its type differs the member is marked deprecated, which the editor shows on its uses.
 */
function stateType(component: ComponentContract, root: string, outDir: string): string {
  const typeOf = (type: { text: string; kind: string }) =>
    type.kind === 'known' ? rebaseType(type.text, component.source, root, outDir) : 'any'
  const source = sourceComment(component, root, outDir)
  let state = componentState(component, root, outDir)

  const conflicts = Object.entries(component.localConflicts ?? {})
  if (conflicts.length > 0) {
    const keys = conflicts.map(([name]) => JSON.stringify(name)).join(' | ')
    const fields = conflicts.map(([name, conflict]) => {
      const note = `render() passes \`${name}\` as ${conflict.localType} (line ${conflict.line}), but the template is typed by the component (${conflict.memberType}): rename the local or the member`
      return `${source(conflict.member, '    ')}    /** @deprecated ${note.replace(/\*\//g, '* /')} */\n    ${JSON.stringify(name)}: (${state})[${JSON.stringify(name)}]`
    })
    state = `Omit<${state}, ${keys}> & {\n${fields.join('\n')}\n  }`
  }

  const calls = component.renderLocals ?? []
  const names = [...new Set(calls.flatMap((call) => Object.keys(call)))].sort()
  if (names.length === 0) {
    return state
  }

  const members = calls.map((call) => {
    const fields = names.map((name) => {
      const local = call[name]
      return local
        ? `${source(local, '      ')}      ${JSON.stringify(name)}: ${typeOf(local)}`
        : `      ${JSON.stringify(name)}?: undefined`
    })
    return `{\n${fields.join('\n')}\n    }`
  })
  return `${state} & (\n    | ${[...new Set(members)].join('\n    | ')}\n  )`
}

/** Collision-free file stem for a component name under `<outDir>/livewire/`. */
function stateFileStem(name: string): string {
  return name.replace(/[^a-zA-Z0-9-]/g, (c) =>
    c === '.' ? '__' : `_${c.charCodeAt(0).toString(16)}_`
  )
}

/** Public mount props built straight from the manifest so `livewire.d.ts` never eagerly imports all component classes. */
function componentPropsType(component: ComponentContract, root: string, outDir: string): string {
  const entries = Object.entries(component.props)
  if (entries.length === 0) {
    return 'Record<never, never>'
  }
  const typeOf = (type: { text: string; kind: string }) =>
    type.kind === 'known' ? rebaseType(type.text, component.source, root, outDir) : 'any'
  const fields = entries.map(([name, type]) => `${JSON.stringify(name)}: ${typeOf(type)}`)
  return `{ ${fields.join('; ')} }`
}

const plugin: EdgePlugin = {
  name: 'livewire',
  api: 3,
  activate({ root, outDir }) {
    const read = manifestReader(path.join(root, MANIFEST))

    // not a Livewire app, or the codegen has not run yet
    if (!read()) {
      return undefined
    }

    // Skip non-component files under app/livewire (e.g. Form objects without a default export or view)
    const components = () =>
      Object.values(read()?.components ?? {}).filter(
        (c) =>
          Boolean(c.view) || Object.keys(c.props).length > 0 || Object.keys(c.methods).length > 0
      )

    return {
      watch: [MANIFEST],
      directives: [livewireDirectives],
      elements: [livewireElements],
      // @livewire / @!livewire and <livewire:...>: the component must exist, and an attribute named like one of its
      // public props must have its type; any other attribute lands on the root element, so it is accepted
      tags: {
        livewire: {
          block: true,
          seekable: true,
          call: '__livewire',
          description: 'Mount a Livewire component inside an Edge template.',
          references: LIVEWIRE_DOCS,
        },
      },
      htmlData: {
        tags: components().map((c) => {
          const propNames = Object.keys(c.props)
          const propsLine = propNames.length
            ? `\n\n**Props:** ${propNames.map((n) => `\`${n}\``).join(', ')}`
            : ''
          return {
            name: `livewire:${c.name}`,
            description: `**Livewire component** (\`${c.source}\`)${propsLine}`,
            references: LIVEWIRE_DOCS,
          }
        }),
      },
      stateFor(relPath) {
        const component = components().find((c) => c.view === relPath)
        if (!component) {
          return undefined
        }
        const stateFile = path.join(outDir, 'livewire', `${stateFileStem(component.name)}.js`)
        const rel = path
          .relative(path.dirname(path.join(root, relPath)), stateFile)
          .split(path.sep)
          .join('/')
        const specifier = rel.startsWith('.') ? rel : `./${rel}`
        return { type: `import(${JSON.stringify(specifier)}).State`, strict: true }
      },
      emit() {
        const list = components()
        const stateDir = path.join(outDir, 'livewire')
        const props = list.map(
          (c) => `  ${JSON.stringify(c.name)}: ${componentPropsType(c, root, outDir)}`
        )
        const stateFiles = list.map((c) => ({
          path: `livewire/${stateFileStem(c.name)}.d.ts`,
          content: [
            `// generated by adonisjs-livewire from ${MANIFEST}`,
            `export type State = ${stateType(c, root, stateDir)}`,
            '',
          ].join('\n'),
        }))
        return [
          {
            path: 'livewire.d.ts',
            content: [
              `// generated by adonisjs-livewire from ${MANIFEST}`,
              `/** Public props a parent can set when it mounts the component */`,
              `interface LivewireProps {\n${props.join('\n')}\n}`,
              `declare function __livewire<K extends keyof LivewireProps>(`,
              `  name: K,`,
              `  props?: Partial<LivewireProps[K]> & Record<string, unknown>,`,
              `  options?: Record<string, unknown>`,
              `): void`,
              '',
            ].join('\n'),
          },
          ...stateFiles,
        ]
      },
    }
  },
}

export default plugin
