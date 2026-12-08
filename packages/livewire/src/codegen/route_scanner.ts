import { readFile } from 'node:fs/promises'
import ts from 'typescript'
import { normalizeRuntimeComponentName } from './component_name.js'

/**
 * Finds statically declared Livewire routes. Dynamic route definitions are
 * deliberately omitted because they cannot provide a sound component type.
 */
export async function scanLivewireRoutes(file: string): Promise<Record<string, string>> {
  const source = await readFile(file, 'utf8')
  const unit = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const routes = new Map<string, string>()

  const visit = (node: ts.Node) => {
    const route = livewireRoute(node)
    if (route) {
      routes.set(route.name, route.component)
    }
    ts.forEachChild(node, visit)
  }

  visit(unit)
  return Object.fromEntries(
    [...routes.entries()].sort(([left], [right]) => left.localeCompare(right))
  )
}

function livewireRoute(node: ts.Node): { name: string; component: string } | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) {
    return
  }

  if (node.expression.name.text !== 'as' || node.arguments.length !== 1) {
    return
  }

  const name = stringLiteral(node.arguments[0])
  const livewire = node.expression.expression
  if (
    !name ||
    !ts.isCallExpression(livewire) ||
    !ts.isPropertyAccessExpression(livewire.expression)
  ) {
    return
  }

  if (
    livewire.expression.name.text !== 'livewire' ||
    !ts.isIdentifier(livewire.expression.expression) ||
    livewire.expression.expression.text !== 'router'
  ) {
    return
  }

  const path = stringLiteral(livewire.arguments[0])
  if (!path) {
    return
  }

  const component = livewire.arguments[1]
    ? stringLiteral(livewire.arguments[1])
    : componentNameFromPath(path)

  return component ? { name, component: normalizeRuntimeComponentName(component) } : undefined
}

function stringLiteral(node: ts.Expression | undefined): string | undefined {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : undefined
}

function componentNameFromPath(path: string): string | undefined {
  const segments = path.split('/').filter(Boolean)
  return segments.length ? segments.join('.') : undefined
}
