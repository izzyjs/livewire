import type {
  TagContract,
  ParserContract,
  EdgeBufferContract,
  TagTokenContract,
} from 'edge.js/types'
import { isTag } from 'edge-lexer/utils'
import string from '@adonisjs/core/helpers/string'
import { getLivewireContext } from '../../store.js'
import { store } from '../../store.js'

/**
 * Edge tag that renders a Livewire component.
 *
 * The @livewire tag supports two forms:
 * - Block form with body or slots: `@livewire('counter')...@endlivewire`
 * - Self-closing form without body: `@!livewire('counter')` (or `<livewire:counter />`)
 *
 * @example
 * ```edge
 * {{-- Block form with slots --}}
 * @livewire('counter', { count: 0 })
 *   <p>Slot content</p>
 * @endlivewire
 *
 * {{-- Self-closing without body --}}
 * @!livewire('counter', { count: 0 })
 * ```
 */
export const livewireTag: TagContract = {
  block: true,
  tagName: 'livewire',
  seekable: true,
  compile(parser: ParserContract, buffer: EdgeBufferContract, token: TagTokenContract): void {
    const parsed = parser.utils.transformAst(
      parser.utils.generateAST(token.properties.jsArg, token.loc, token.filename),
      token.filename,
      parser
    )

    let componentClass: string
    let componentParams: string
    let componentOptions: string

    if (parsed.expressions) {
      componentClass = parser.utils.stringify(parsed.expressions[0])
      componentParams = parsed.expressions[1] ? parser.utils.stringify(parsed.expressions[1]) : '[]'
      componentOptions = parsed.expressions[2]
        ? parser.utils.stringify(parsed.expressions[2])
        : '{}'
    } else {
      componentClass = parser.utils.stringify(parsed)
      componentParams = '[]'
      componentOptions = '{}'
    }

    // Walk this tag's children, segregating @slot('name')...@end blocks
    // from everything else (the implicit default slot).
    const slotBuffers: Record<string, EdgeBufferContract> = {}
    const mainBuffer = buffer.create(token.filename, { outputVar: 'livewire_slot_main' })
    let slotCounter = 0

    for (const child of token.children) {
      if (!isTag(child, 'slot')) {
        parser.processToken(child, mainBuffer)
        continue
      }

      const slotName = getSlotName(child, parser)
      slotCounter++
      if (!slotBuffers[slotName]) {
        slotBuffers[slotName] = buffer.create(token.filename, {
          outputVar: `livewire_slot_${slotCounter}`,
        })
      }

      for (const grandchild of child.children) {
        parser.processToken(grandchild, slotBuffers[slotName])
      }
    }

    const slotEntries: string[] = []
    if (mainBuffer.size > 0) {
      mainBuffer.wrap('async function () {', '}')
      slotEntries.push(`'default': await (${mainBuffer.disableFileAndLineVariables().flush()})()`)
    }
    for (const [name, buf] of Object.entries(slotBuffers)) {
      buf.wrap('async function () {', '}')
      slotEntries.push(`'${name}': await (${buf.disableFileAndLineVariables().flush()})()`)
    }
    const slotsExpr = slotEntries.length ? `{ ${slotEntries.join(', ')} }` : '{}'

    buffer.outputExpression(
      `await state.livewire.mount(${componentClass}, ${componentParams}, ${componentOptions}, ${slotsExpr}, state)`,
      token.filename,
      token.loc.start.line,
      false
    )
  },
}

/**
 * Extracts the literal slot name from a @slot('name') child token's raw argument expression.
 */
function getSlotName(token: TagTokenContract, parser: ParserContract): string {
  const parsed = parser.utils.generateAST(token.properties.jsArg, token.loc, token.filename)
  const nameLiteral = parser.utils.stringify(parsed.expression ?? parsed)
  return nameLiteral.replace(/^['"]|['"]$/g, '')
}

/**
 * Edge tag that outputs Livewire CSS styles
 *
 * The @livewireStyles tag outputs the necessary CSS stylesheet link for Livewire.
 * Should be placed in the <head> section of your layout.
 *
 * @example
 * ```edge
 * <!DOCTYPE html>
 * <html>
 * <head>
 *   @livewireStyles
 * </head>
 * <body>
 *   @!livewire('app')
 * </body>
 * </html>
 * ```
 */
export const livewireStylesTag = (version: string): TagContract => ({
  block: false,
  tagName: 'livewireStyles',
  seekable: false,
  compile(_parser, buffer, token) {
    // `state.livewireCspNonce` may be the resolved string OR — when the user
    // configured `csp.nonce` as a function — the resolver itself, so a fresh
    // nonce is generated per render instead of being frozen at boot time.
    buffer.outputExpression(
      '(function() {' +
        'let n = typeof state.livewireCspNonce === "function" ? state.livewireCspNonce() : state.livewireCspNonce;' +
        'return `<link rel="stylesheet" href="/livewire.css?v=' +
        version +
        '"${n ? ` nonce="${n}"` : \'\'}>`;' +
        '})()',
      token.filename,
      token.loc.start.line,
      false
    )
  },
})

/**
 * Edge tag that outputs Livewire JavaScript
 *
 * The @livewireScripts tag outputs the necessary JavaScript for Livewire.
 * Should be placed before the closing </body> tag in your layout.
 *
 * @example
 * ```edge
 * <body>
 *   @!livewire('app')
 *   @livewireScripts
 * </body>
 * </html>
 * ```
 */
export const livewireScriptsTag = (version: string): TagContract => ({
  block: false,
  tagName: 'livewireScripts',
  seekable: false,
  compile(_parser, buffer, token) {
    // Emit a config script that sets window.livewireScriptConfig before the
    // main bundle loads. When a CSP nonce is configured, it is included both
    // in the config object (so the client can apply it to dynamic elements)
    // and as a `nonce` attribute on both `<script>` tags.
    buffer.outputExpression(
      '(function() {' +
        // `state.livewireCspNonce` may be the resolved string OR — when the
        // user configured `csp.nonce` as a function — the resolver itself,
        // so a fresh nonce is generated per render, not frozen at boot time.
        'let n = typeof state.livewireCspNonce === "function" ? state.livewireCspNonce() : state.livewireCspNonce;' +
        'let nonce = n ? ` nonce="${n}"` : \'\';' +
        'let configObj = n ? `{ "nonce": "${n}" }` : \'\';' +
        "let configScript = configObj ? `<script${nonce}>window.livewireScriptConfig = ${configObj}<\\/script>` : '';" +
        'return configScript + ' +
        '`<script${nonce} src="/livewire.js?v=' +
        version +
        '" data-csrf="${state.request.csrfToken ?? \'\'}" data-update-uri="/livewire/update" data-navigate-once="true"></script>` + ' +
        // livewire-styles.js is our own runtime for the scoped <style>
        // feature (src/features/support_styles) — upstream livewire.js has
        // no equivalent, since real Livewire scopes styles at compile time.
        // Loaded after livewire.js so `window.Livewire` already exists.
        '`<script${nonce} src="/livewire-styles.js?v=' +
        version +
        '"></script>` + ' +
        '`<script${nonce} src="/livewire-updates.js?v=' +
        version +
        '"></script>` + ' +
        '`<script${nonce} src="/livewire-transmit.js?v=' +
        version +
        '"></script>` + ' +
        // Development panel, when the devtools turned it on
        '(state.livewireDevtools ? `<script${nonce} src="/__livewire/devtools.js" defer></script>` : \'\');' +
        '})()',
      token.filename,
      token.loc.start.line,
      false
    )
  },
})

/**
 * Edge tag for server-side scripts
 *
 * The @script tag allows you to define JavaScript that should be executed
 * on the server side and included in the Livewire response.
 *
 * @example
 * ```edge
 * @script
 *   console.log('This runs on the server')
 * @end
 * ```
 */
export const scriptTag: TagContract = {
  tagName: 'script',
  block: true,
  seekable: false,
  compile: async (_parser, _buffer, token) => {
    let output = ''

    let key = string.generateRandom(32)

    for (let child of token.children) {
      if (child.type === 'raw') {
        output += child.value
      } else if (child.type === 'newline') {
        output += '\n'
      } else if (child.type === 'mustache') {
        output += `{{ ${child.properties.jsArg} }}`
      } else if (child.type === 's__mustache') {
        output += `{{{ ${child.properties.jsArg} }}}`
      } else {
        console.log(child.type, child)
      }
    }

    const { context } = getLivewireContext()!

    const s = store(context.component)

    s.push(
      'scripts',
      await context.component.view.renderRaw(output, context.component.viewData || {}),
      key
    )
  },
}

/**
 * Edge tag for server-side assets
 *
 * The @assets tag allows you to define assets (CSS, JS, etc.) that should be
 * included in the Livewire response.
 *
 * @example
 * ```edge
 * @assets
 *   <link rel="stylesheet" href="/custom.css">
 * @end
 * ```
 */
export const assetsTag: TagContract = {
  tagName: 'assets',
  block: true,
  seekable: false,
  async compile(_parser, _buffer, token) {
    let output = ''

    let key = string.generateRandom(32)

    for (let child of token.children) {
      if (child.type === 'raw') {
        output += child.value
      } else if (child.type === 'newline') {
        output += '\n'
      } else if (child.type === 'mustache') {
        output += `{{ ${child.properties.jsArg} }}`
      } else if (child.type === 's__mustache') {
        output += `{{{ ${child.properties.jsArg} }}}`
      } else {
        console.log(child.type, child)
      }
    }

    const { context } = getLivewireContext()!

    const s = store(context.component)

    s.push(
      'assets',
      await context.component.view.renderRaw(output, context.component.viewData || {}),
      key
    )
  },
}

/**
 * Edge tag that marks a region of a component's template as an
 * independently re-renderable "island" — an action inside it (or a
 * `wire:island="name"` action anywhere else) re-renders just this
 * fragment on the client, not the whole component.
 *
 * MVP scope: requires an explicit name — `@island('default')` for a
 * single unnamed island (Edge's `seekable` tags always need `(...)`,
 * unlike Blade's bare `@island`). `always`/`skip`/nesting are not
 * supported yet — see packages/livewire/WIP.md.
 *
 * A second, options-object argument supports `lazy`/`defer` loading, with
 * the loading state shown via a nested `@placeholder`/`@endplaceholder`
 * block (falls back to an empty `<div></div>` if omitted) — mirrors
 * `@livewire('name', params, { lazy: true })`'s options-object shape
 * rather than Blade's named-argument syntax.
 *
 * @example
 * ```edge
 * @island('revenue')
 *   <div>Revenue: {{ this.revenue }}</div>
 * @endisland
 *
 * @island('revenue', { lazy: true })
 *   @placeholder
 *     <div class="animate-pulse">Loading…</div>
 *   @endplaceholder
 *
 *   <div>Revenue: {{ this.revenue }}</div>
 * @endisland
 * ```
 */
export const islandTag: TagContract = {
  block: true,
  tagName: 'island',
  seekable: true,
  compile(parser: ParserContract, buffer: EdgeBufferContract, token: TagTokenContract): void {
    const parsed = parser.utils.transformAst(
      parser.utils.generateAST(token.properties.jsArg, token.loc, token.filename),
      token.filename,
      parser
    )

    // A single arg parses as one expression node; two-or-more args (name +
    // options) parse as a SequenceExpression — `stringify`-ing that whole
    // node collapses to just its last member (comma-operator semantics),
    // so each part must be stringified separately, same as `@livewire`.
    let nameExpr: string
    let optionsExpr: string
    if (parsed.expressions) {
      nameExpr = parser.utils.stringify(parsed.expressions[0])
      optionsExpr = parsed.expressions[1] ? parser.utils.stringify(parsed.expressions[1]) : '{}'
    } else {
      nameExpr = parser.utils.stringify(parsed)
      optionsExpr = '{}'
    }

    // Segregate a nested `@placeholder`...`@endplaceholder` block from the
    // island's real content, same technique `@livewire` uses to segregate
    // `@slot` blocks from its default slot content.
    const contentBuffer = buffer.create(token.filename, { outputVar: 'livewire_island_content' })
    let placeholderBuffer: EdgeBufferContract | undefined

    for (const child of token.children) {
      if (isTag(child, 'placeholder')) {
        placeholderBuffer = buffer.create(token.filename, {
          outputVar: 'livewire_island_placeholder',
        })
        for (const grandchild of child.children) {
          parser.processToken(grandchild, placeholderBuffer)
        }
        continue
      }
      parser.processToken(child, contentBuffer)
    }

    contentBuffer.wrap('async function () {', '}')
    const placeholderExpr = placeholderBuffer
      ? (() => {
          placeholderBuffer!.wrap('async function () {', '}')
          return placeholderBuffer!.disableFileAndLineVariables().flush()
        })()
      : 'undefined'

    buffer.outputExpression(
      `await state.island(${nameExpr}, ${contentBuffer.disableFileAndLineVariables().flush()}, ${optionsExpr}, ${placeholderExpr})`,
      token.filename,
      token.loc.start.line,
      false
    )
  },
}

/**
 * Edge tag for an `@island`'s lazy/defer loading placeholder — only ever
 * consumed as a nested child of `@island`'s `compile` above (which reads
 * `token.children` directly instead of calling `parser.processToken` on
 * it), so this `compile` never actually runs; it exists purely so Edge's
 * parser recognizes `@placeholder`/`@endplaceholder` as a valid block
 * (same registration-without-real-compile trick isn't needed for `@slot`
 * only because Edge already ships that tag natively).
 *
 * @example
 * ```edge
 * @island('revenue', { lazy: true })
 *   @placeholder
 *     <div class="animate-pulse">Loading…</div>
 *   @endplaceholder
 *   <div>Revenue: {{ this.revenue }}</div>
 * @endisland
 * ```
 */
export const placeholderTag: TagContract = {
  tagName: 'placeholder',
  block: true,
  seekable: false,
  compile() {},
}

/**
 * Edge tag for `@persist('key')...@endpersist` — PHP parity:
 * Livewire's @persist Blade directive.
 *
 * Purely a markup transform: wraps its content in a `<div
 * x-persist="key">`. All the actual behavior (matching elements by key
 * across a `wire:navigate` page swap and moving the DOM node instead of
 * recreating it) is already implemented client-side in the vendored
 * bundle (`js/plugins/navigate/persist.js` in assets/livewire.js, keyed
 * off the same `x-persist` attribute) — nothing server-side to add
 * beyond emitting that attribute.
 *
 * Only meaningful for content actually reused across `wire:navigate`
 * page loads (an audio player in a shared layout, sidebar scroll state)
 * — typically placed outside any single component's own render output.
 *
 * @example
 * ```edge
 * @persist('audio-player')
 *   <audio src="{{ episode.file }}" controls></audio>
 * @endpersist
 * ```
 */
export const persistTag: TagContract = {
  tagName: 'persist',
  block: true,
  seekable: true,
  compile(parser: ParserContract, buffer: EdgeBufferContract, token: TagTokenContract): void {
    const parsed = parser.utils.transformAst(
      parser.utils.generateAST(token.properties.jsArg, token.loc, token.filename),
      token.filename,
      parser
    )
    const keyExpr = parser.utils.stringify(parsed)

    const contentBuffer = buffer.create(token.filename, { outputVar: 'livewire_persist_content' })
    for (const child of token.children) {
      parser.processToken(child, contentBuffer)
    }
    contentBuffer.wrap('async function () {', '}')

    buffer.outputExpression(
      '`<div x-persist="${' +
        keyExpr +
        '}">${await (' +
        contentBuffer.disableFileAndLineVariables().flush() +
        ')()}</div>`',
      token.filename,
      token.loc.start.line,
      false
    )
  },
}

/**
 * Edge tag for `@teleport('#target')...@endteleport` — PHP parity:
 * Livewire's @teleport Blade directive.
 *
 * Same shape as `@persist` above: a pure markup transform, this time
 * wrapping content in `<template x-teleport="target">`. Alpine's native
 * `x-teleport` (already vendored in assets/livewire.js) does the actual
 * work of moving the rendered content to the target selector, and
 * Livewire's morphing/wire:navigate integration already handles
 * teleported elements without any server-side involvement - this tag is
 * only sugar over writing `<template x-teleport="...">` by hand (see
 * docs/teleport.md, which predates this tag).
 *
 * @example
 * ```edge
 * @teleport('body')
 *   <div class="modal">...</div>
 * @endteleport
 * ```
 */
export const teleportTag: TagContract = {
  tagName: 'teleport',
  block: true,
  seekable: true,
  compile(parser: ParserContract, buffer: EdgeBufferContract, token: TagTokenContract): void {
    const parsed = parser.utils.transformAst(
      parser.utils.generateAST(token.properties.jsArg, token.loc, token.filename),
      token.filename,
      parser
    )
    const targetExpr = parser.utils.stringify(parsed)

    const contentBuffer = buffer.create(token.filename, {
      outputVar: 'livewire_teleport_content',
    })
    for (const child of token.children) {
      parser.processToken(child, contentBuffer)
    }
    contentBuffer.wrap('async function () {', '}')

    buffer.outputExpression(
      '`<template x-teleport="${' +
        targetExpr +
        '}">${await (' +
        contentBuffer.disableFileAndLineVariables().flush() +
        ')()}</template>`',
      token.filename,
      token.loc.start.line,
      false
    )
  },
}
