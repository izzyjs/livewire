/**
 * Processor for Livewire component syntax
 *
 * Processes the `<livewire:.../>` and `<livewire:...>...</livewire:...>` syntax
 * and converts it to `@!livewire(...)` (self-closing) or `@livewire(...)...@endlivewire`
 * (block) tag syntax. This allows users to use HTML-like syntax for Livewire components.
 *
 * @example
 * ```edge
 * {{-- Self-closing syntax: --}}
 * <livewire:counter count="5" />
 *
 * {{-- Block syntax: --}}
 * <livewire:counter count="5">Body content</livewire:counter>
 * ```
 */
export function processLivewireComponents(raw: string): string {
  // Pass 1: Self-closing form: <livewire:name attrs />
  let selfClosingRegex = /<livewire:([a-zA-Z0-9\.\-]+)([^>]*)\/>/g
  let selfClosingMatches = raw.match(selfClosingRegex)

  if (selfClosingMatches) {
    for (const match of selfClosingMatches) {
      let [, component, props] = match.match(/<livewire:([a-zA-Z0-9\.\-:.]+)([^>]*)\/>/) || []
      let { attrs, opts, resolvedComponent } = parseLivewireAttributes(component, props)

      raw = raw.replace(match, `@!livewire(${resolvedComponent}, ${attrs}, ${opts})\n`)
    }
  }

  // Pass 2: Block form: <livewire:name attrs>body</livewire:name>
  let blockRegex = /<livewire:([a-zA-Z0-9.-]+)([^>]*)>([\s\S]*?)<\/livewire:\1>/g
  let blockMatches = raw.match(blockRegex)

  if (blockMatches) {
    for (const match of blockMatches) {
      let [, component, props, body] =
        match.match(/<livewire:([a-zA-Z0-9.\-:.]+)([^>]*)>([\s\S]*?)<\/livewire:\1>/) || []

      let { attrs, opts, resolvedComponent } = parseLivewireAttributes(component, props)

      raw = raw.replace(
        match,
        `@livewire(${resolvedComponent}, ${attrs}, ${opts})\n${body}\n@endlivewire`
      )
    }
  }

  return raw
}

/**
 * Shared helper for parsing Livewire element attributes into attrs, opts, and resolvedComponent
 */
function parseLivewireAttributes(component: string, props: string) {
  let attributes: any = {}
  let options: any = {}
  if (props) {
    let regexProps = /(@|:|wire:)?([a-zA-Z0-9\-:.]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

    let matchesProps = props.match(regexProps)
    let propsRemainder = props

    if (matchesProps) {
      for (const matchProp of matchesProps) {
        let [m, prefix, key, value] =
          matchProp.match(/(@|:|wire:)?([a-zA-Z0-9\-:.]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/) || []
        // Handle :is and :component as Edge bindings (treat value as variable, not string)
        if (prefix === ':' && (key === 'is' || key === 'component')) {
          attributes[key] = value // Store variable name directly, will be used as Edge expression
        } else if (prefix === ':' && key === 'key') {
          options.key = `_____${value}_____`
        } else if (prefix === ':' && key !== 'is' && key !== 'component') {
          attributes[key] = `_____${value}_____`
        } else if (prefix === 'wire:' && key === 'key') {
          options.key = value
        } else if (prefix === 'wire:') {
          if (key === 'model') {
            attributes[`wire:${key}`] = '$parent.' + value
          } else {
            attributes[`wire:${key}`] = value
          }
        } else {
          let curlyMatch = value.match(/(\\)?{{(.*?)}}/)
          if (curlyMatch) {
            attributes[`${prefix ?? ''}${key}`] =
              `_____\`${value.replace(/\{\{\s*([^}]+)\s*\}\}/g, '${$1}')}\`_____`
          } else {
            attributes[`${prefix ?? ''}${key}`] = value
          }
        }

        if (m) {
          propsRemainder = propsRemainder.replace(m, '')
        }
      }
    }

    propsRemainder
      .split(' ')
      .map((prop) => prop.trim())
      .filter(Boolean)
      .forEach((prop) => {
        attributes[prop] = true
      })
  }

  let resolvedComponent = component
  if (resolvedComponent === 'dynamic-component' || resolvedComponent === 'is') {
    resolvedComponent = attributes['component'] ?? attributes['is']
    delete attributes['component']
    delete attributes['is']
  } else {
    resolvedComponent = `'${resolvedComponent}'`
  }

  const attrs = JSON.stringify(attributes).replace(/"_____([^"]*)_____"/g, '$1')
  const opts = JSON.stringify(options).replace(/"_____([^"]*)_____"/g, '$1')

  return { attrs, opts, resolvedComponent }
}
