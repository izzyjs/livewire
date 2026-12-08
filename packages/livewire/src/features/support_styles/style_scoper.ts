import postcss, { type Rule } from 'postcss'
import selectorParser from 'postcss-selector-parser'

/**
 * CSS selector scoping utility.
 *
 * Adds a scope selector to the element targeted by each selector
 * (e.g. `.button[data-lw-scope="abc123"]`) so styles are confined to a single
 * Livewire component instance.
 */

const LEGACY_PSEUDO_ELEMENTS = new Set([':before', ':after', ':first-line', ':first-letter'])
type SelectorNode = selectorParser.Selector['nodes'][number]

/**
 * Scope a CSS string by adding the given marker to each selector's final
 * compound selector. PostCSS owns the stylesheet grammar and
 * postcss-selector-parser owns selector escapes, comments, and quoted values.
 */
export function scopeCss(css: string, scopeSelector: string): string {
  if (!css.trim()) return css

  const root = postcss.parse(css)
  const scopeNodes = selectorParser().astSync(scopeSelector).first.nodes

  root.walkRules((rule) => {
    if (isKeyframeRule(rule)) return
    rule.selector = scopeRuleSelector(rule.selector, scopeNodes)
  })

  return root.toString()
}

function scopeRuleSelector(selector: string, scopeNodes: SelectorNode[]): string {
  return selectorParser((root) => {
    const unscopedSelectors = new Set<selectorParser.Selector>()

    root.each((currentSelector) => {
      if (unscopedSelectors.has(currentSelector)) return
      if (unwrapGlobalSelector(currentSelector, unscopedSelectors)) return

      if (isDocumentRootSelector(currentSelector)) {
        currentSelector.removeAll()
        for (const scopeNode of scopeNodes) currentSelector.append(scopeNode.clone())
        return
      }

      const finalCompoundStart = findFinalCompoundStart(currentSelector)
      const pseudoElement = currentSelector.nodes.slice(finalCompoundStart).find(isPseudoElement)

      for (const scopeNode of scopeNodes) {
        const clone = scopeNode.clone()
        if (pseudoElement) currentSelector.insertBefore(pseudoElement, clone)
        else currentSelector.append(clone)
      }
    })
  }).processSync(selector)
}

function unwrapGlobalSelector(
  selector: selectorParser.Selector,
  unscopedSelectors: Set<selectorParser.Selector>
): boolean {
  if (selector.nodes.length !== 1) return false

  const [node] = selector.nodes
  if (node.type !== 'pseudo' || node.value.toLowerCase() !== '::v-global') return false

  const globalSelectors = node.nodes
  if (!globalSelectors?.length) return false

  selector.removeAll()
  for (const globalNode of globalSelectors[0].nodes) selector.append(globalNode.clone())

  let previousSelector = selector
  for (const globalSelector of globalSelectors.slice(1)) {
    const unscopedSelector = globalSelector.clone()
    unscopedSelectors.add(unscopedSelector)
    selector.parent?.insertAfter(previousSelector, unscopedSelector)
    previousSelector = unscopedSelector
  }

  return true
}

function isDocumentRootSelector(selector: selectorParser.Selector): boolean {
  if (selector.nodes.length !== 1) return false

  const [node] = selector.nodes
  return (
    (node.type === 'pseudo' && node.value.toLowerCase() === ':root') ||
    (node.type === 'tag' && node.value.toLowerCase() === 'html')
  )
}

function findFinalCompoundStart(selector: selectorParser.Selector): number {
  for (let i = selector.nodes.length - 1; i >= 0; i--) {
    if (selector.nodes[i].type === 'combinator') return i + 1
  }

  return 0
}

function isPseudoElement(node: SelectorNode): boolean {
  if (node.type !== 'pseudo') return false

  const value = node.value.toLowerCase()
  return value.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.has(value)
}

function isKeyframeRule(rule: Rule): boolean {
  return rule.parent?.type === 'atrule' && rule.parent.name.toLowerCase().endsWith('keyframes')
}
