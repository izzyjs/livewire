import { posix } from 'node:path'
import type { ComponentContract, LivewireManifest, LivewireType } from './types.js'

const DECLARATIONS_DIRECTORY = '.adonisjs/livewire'

export function renderDeclarations(manifest: LivewireManifest): string {
  const components = Object.values(manifest.components)
    .sort((left, right) => left.name.localeCompare(right.name))
    .map(renderComponent)
    .join('\n')
  const routes = Object.entries(manifest.routes)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, component]) => `    ${quote(name)}: ${quote(component)}`)
    .join('\n')

  return [
    "declare module 'adonisjs-livewire/plugins/japa/browser' {",
    '  interface LivewireComponents {',
    components || '    // No discoverable Livewire components.',
    '  }',
    '',
    '  interface LivewireRoutes {',
    routes || '    // No discoverable Livewire routes.',
    '  }',
    '}',
    '',
    'export {}',
    '',
  ].join('\n')
}

function renderComponent(component: ComponentContract): string {
  return [
    `    ${quote(component.name)}: {`,
    `      props: ${renderRecord(component.props, component.source)}`,
    `      methods: ${renderMethods(component.methods, component.source)}`,
    `      events: ${renderRecord(component.events, component.source)}`,
    '    }',
  ].join('\n')
}

function renderRecord(record: Record<string, LivewireType>, source: string): string {
  const entries = Object.entries(record).sort(([left], [right]) => left.localeCompare(right))
  if (!entries.length) {
    return '{}'
  }

  return `{ ${entries.map(([name, type]) => `${quote(name)}: ${renderType(type, source)}`).join('; ')} }`
}

function renderMethods(record: Record<string, LivewireType[]>, source: string): string {
  const entries = Object.entries(record).sort(([left], [right]) => left.localeCompare(right))
  if (!entries.length) {
    return '{}'
  }

  return `{ ${entries
    .map(
      ([name, parameters]) =>
        `${quote(name)}: [${parameters.map((type) => renderType(type, source)).join(', ')}]`
    )
    .join('; ')} }`
}

function renderType(type: LivewireType, source: string): string {
  return type.kind === 'known' ? rebaseRelativeImports(type.text, source) : 'unknown'
}

function rebaseRelativeImports(type: string, componentSource: string): string {
  return type.replace(/import\((["'])(\.[^"']*)\1\)/g, (_, quoteCharacter, specifier) => {
    const target = posix.normalize(posix.join(posix.dirname(componentSource), specifier))
    const relativeTarget = posix.relative(DECLARATIONS_DIRECTORY, target)
    const rebased = relativeTarget.startsWith('.') ? relativeTarget : `./${relativeTarget}`
    return `import(${quoteCharacter}${rebased}${quoteCharacter})`
  })
}

function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}
