import { readFile } from 'node:fs/promises'
import { dirname, extname, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { extractComponentParts } from '../utils/component.js'
import type { ComponentContract, LivewireType } from './types.js'

const LIFECYCLE_METHODS = new Set(['mount', 'render', 'hydrate', 'dehydrate'])
const MEMBER_VISIBILITY =
  ts.ModifierFlags.Private | ts.ModifierFlags.Protected | ts.ModifierFlags.Static

export async function scanComponent(
  sourceFile: string,
  name: string,
  options: { appRoot?: string; program?: ts.Program } = {}
): Promise<ComponentContract> {
  const source = await readFile(sourceFile, 'utf8')
  const serverCode =
    extname(sourceFile) === '.edge' ? extractComponentParts(source).serverCode : source

  if (!serverCode.trim()) {
    return emptyContract(sourceFile, name, options.appRoot)
  }

  const sourceToScan = extname(sourceFile) === '.edge' ? `${sourceFile}.ts` : sourceFile
  const program =
    extname(sourceFile) === '.edge' || !options.program
      ? createProgram(sourceToScan, serverCode, options.appRoot)
      : options.program
  const sourceUnit = program.getSourceFile(sourceToScan)
  const component = sourceUnit && findDefaultExport(sourceUnit)

  if (!sourceUnit || !component) {
    return emptyContract(sourceFile, name, options.appRoot)
  }

  const checker = program.getTypeChecker()
  const props: Record<string, LivewireType> = {}
  const methods: Record<string, LivewireType[]> = {}
  const events: Record<string, LivewireType> = {}
  let renderData: Record<string, LivewireType> = {}
  let renderDataSource: Record<string, { line: number; column: number }> = {}

  for (const member of component.members) {
    if (!isPublicInstanceMember(member)) {
      continue
    }

    if (ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name)) {
      props[member.name.text] = typeAt(member.name, checker, sourceUnit)
      continue
    }

    if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name)) {
      continue
    }

    const methodName = member.name.text
    if (methodName === 'render') {
      ;({ data: renderData, sources: renderDataSource } = scanRenderData(
        member,
        checker,
        sourceUnit
      ))
    }

    if (LIFECYCLE_METHODS.has(methodName)) {
      continue
    }

    methods[methodName] = member.parameters.map((parameter) =>
      typeAt(parameter.name, checker, sourceUnit)
    )

    const eventName = listenerEventName(member)
    if (eventName) {
      events[eventName] = member.parameters[0]
        ? typeAt(member.parameters[0].name, checker, sourceUnit)
        : unknownType()
    }
  }

  const contract: ComponentContract = {
    name,
    source: normalizedSource(sourceFile, options.appRoot),
    props: sortRecord(props),
    methods: sortRecord(methods),
    events: sortRecord(events),
  }

  if (Object.keys(renderData).length > 0) {
    contract.renderData = sortRecord(renderData)
    if (Object.keys(renderDataSource).length > 0) {
      contract.renderDataSource = sortRecord(renderDataSource)
    }
  }

  return contract
}

function createProgram(sourceFile: string, source: string, appRoot?: string): ts.Program {
  const fallbackOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    experimentalDecorators: true,
    skipLibCheck: true,
  }
  const configPath = appRoot ? resolve(appRoot, 'tsconfig.json') : undefined
  const parsed = configPath
    ? ts.sys.fileExists(configPath)
      ? ts.getParsedCommandLineOfConfigFile(
          configPath,
          {},
          ts.sys as unknown as ts.ParseConfigFileHost
        )
      : undefined
    : undefined
  const compilerOptions = parsed?.options ?? fallbackOptions
  const rootNames = [...(parsed?.fileNames ?? []), sourceFile]
  const host = ts.createCompilerHost(compilerOptions)
  const originalFileExists = host.fileExists.bind(host)
  const originalReadFile = host.readFile.bind(host)

  host.fileExists = (fileName) => fileName === sourceFile || originalFileExists(fileName)
  host.readFile = (fileName) => (fileName === sourceFile ? source : originalReadFile(fileName))

  return ts.createProgram([...new Set(rootNames)], compilerOptions, host)
}

function findDefaultExport(source: ts.SourceFile): ts.ClassDeclaration | undefined {
  return source.statements.find(
    (statement): statement is ts.ClassDeclaration =>
      ts.isClassDeclaration(statement) &&
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) ===
        true
  )
}

function isPublicInstanceMember(member: ts.ClassElement): boolean {
  return (ts.getCombinedModifierFlags(member) & MEMBER_VISIBILITY) === 0
}

function listenerEventName(method: ts.MethodDeclaration): string | undefined {
  for (const decorator of ts.getDecorators(method) ?? []) {
    if (
      !ts.isCallExpression(decorator.expression) ||
      !ts.isIdentifier(decorator.expression.expression)
    ) {
      continue
    }

    if (decorator.expression.expression.text !== 'on') {
      continue
    }

    const eventName = decorator.expression.arguments[0]
    if (!eventName) {
      return ts.isIdentifier(method.name) ? method.name.text : undefined
    }

    if (ts.isStringLiteral(eventName) || ts.isNoSubstitutionTemplateLiteral(eventName)) {
      return eventName.text
    }
  }
}

function typeAt(node: ts.Node, checker: ts.TypeChecker, sourceFile: ts.SourceFile): LivewireType {
  const type = checker.getTypeAtLocation(node)
  if (type.flags & ts.TypeFlags.Any || type.flags & ts.TypeFlags.Unknown) {
    return unknownType()
  }

  const declaredType = declaredTypeNode(node)
  const portableType = declaredType && printPortableType(declaredType, sourceFile)
  const inferredType = portableImportedType(type, checker, sourceFile)

  return {
    text: normalizeTypeText(
      portableType ??
        inferredType ??
        checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)
    ),
    kind: 'known',
  }
}

function declaredTypeNode(node: ts.Node): ts.TypeNode | undefined {
  if (ts.isIdentifier(node)) {
    const parent = node.parent
    if (ts.isPropertyDeclaration(parent) || ts.isParameter(parent)) return parent.type
  }
}

function printPortableType(
  typeNode: ts.TypeNode,
  sourceFile: ts.SourceFile,
  options: { sanitizeUnresolved?: boolean } = {}
): string {
  const imports = importedTypes(sourceFile)
  const aliases = new Map(
    sourceFile.statements
      .filter(ts.isTypeAliasDeclaration)
      .map((declaration) => [declaration.name.text, declaration])
  )
  const interfaces = new Map(
    sourceFile.statements
      .filter(ts.isInterfaceDeclaration)
      .map((declaration) => [declaration.name.text, declaration])
  )
  const transformed = ts.transform(typeNode, [
    (context) => {
      const visitType = (
        node: ts.Node,
        substitutions = new Map<string, ts.TypeNode>(),
        expanding = new Set<string>()
      ): ts.VisitResult<ts.Node> => {
        if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
          const name = node.typeName.text
          const substitution = substitutions.get(name)
          if (substitution) {
            const remainingSubstitutions = new Map(substitutions)
            remainingSubstitutions.delete(name)
            return visitTypeNode(substitution, remainingSubstitutions, expanding)
          }

          const imported = imports.named.get(name)
          if (imported) {
            return ts.factory.createImportTypeNode(
              ts.factory.createLiteralTypeNode(ts.factory.createStringLiteral(imported.module)),
              undefined,
              ts.factory.createIdentifier(imported.name),
              visitTypeArguments(node.typeArguments, substitutions, expanding),
              false
            )
          }

          const alias = aliases.get(name)
          if (alias && !expanding.has(name)) {
            const aliasSubstitutions = new Map(substitutions)
            alias.typeParameters?.forEach((parameter, index) => {
              const argument = node.typeArguments?.[index] ?? parameter.default
              if (argument) {
                aliasSubstitutions.set(
                  parameter.name.text,
                  visitTypeNode(argument, substitutions, expanding)
                )
              }
            })
            const nextExpanding = new Set(expanding).add(name)
            return visitTypeNode(alias.type, aliasSubstitutions, nextExpanding)
          }

          const iface = interfaces.get(name)
          if (options.sanitizeUnresolved && iface && !expanding.has(name)) {
            const nextExpanding = new Set(expanding).add(name)
            const members = iface.members.map(
              (m) => visitType(m, substitutions, nextExpanding) as ts.TypeElement
            )
            return ts.factory.createTypeLiteralNode(members)
          }

          if (options.sanitizeUnresolved && !BUILTIN_TYPE_NAMES.has(name)) {
            return ts.factory.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)
          }
        }

        if (ts.isTypeReferenceNode(node) && ts.isQualifiedName(node.typeName)) {
          const namespaceType = importedNamespaceType(node.typeName, imports.namespaces)
          if (namespaceType) {
            return ts.factory.createImportTypeNode(
              ts.factory.createLiteralTypeNode(
                ts.factory.createStringLiteral(namespaceType.module)
              ),
              undefined,
              namespaceType.name,
              visitTypeArguments(node.typeArguments, substitutions, expanding),
              false
            )
          }
        }

        return ts.visitEachChild(
          node,
          (child) => visitType(child, substitutions, expanding),
          context
        )
      }

      const visitTypeNode = (
        node: ts.TypeNode,
        substitutions: Map<string, ts.TypeNode>,
        expanding: Set<string>
      ): ts.TypeNode =>
        ts.visitNode(node, (child) => visitType(child, substitutions, expanding)) as ts.TypeNode

      const visitTypeArguments = (
        nodes: ts.NodeArray<ts.TypeNode> | undefined,
        substitutions: Map<string, ts.TypeNode>,
        expanding: Set<string>
      ): ts.TypeNode[] | undefined =>
        nodes?.map((node) => visitTypeNode(node, substitutions, expanding))

      return (node) => ts.visitNode(node, (child) => visitType(child)) as ts.TypeNode
    },
  ])

  try {
    return ts
      .createPrinter()
      .printNode(ts.EmitHint.Unspecified, transformed.transformed[0], sourceFile)
  } finally {
    transformed.dispose()
  }
}

function portableImportedType(
  type: ts.Type,
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile
): string | undefined {
  const symbol = type.aliasSymbol ?? type.getSymbol()
  if (!symbol) return

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue
    const clause = statement.importClause
    if (!clause) continue
    const candidates = [
      clause.name && { node: clause.name, name: 'default' },
      ...(clause.namedBindings && ts.isNamedImports(clause.namedBindings)
        ? clause.namedBindings.elements.map((element) => ({
            node: element.name,
            name: element.propertyName?.text ?? element.name.text,
          }))
        : []),
    ].filter((candidate): candidate is { node: ts.Identifier; name: string } => Boolean(candidate))

    for (const candidate of candidates) {
      const local = checker.getSymbolAtLocation(candidate.node)
      if (!local) continue
      const target = local.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(local) : local
      if (target === symbol) {
        return `import(${JSON.stringify(statement.moduleSpecifier.text)}).${candidate.name}`
      }
    }
  }
}

function importedTypes(sourceFile: ts.SourceFile): {
  named: Map<string, { module: string; name: string }>
  namespaces: Map<string, string>
} {
  const named = new Map<string, { module: string; name: string }>()
  const namespaces = new Map<string, string>()
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue
    const clause = statement.importClause
    if (!clause) continue
    const module = statement.moduleSpecifier.text
    if (clause.name) named.set(clause.name.text, { module, name: 'default' })
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const element of clause.namedBindings.elements) {
        named.set(element.name.text, {
          module,
          name: element.propertyName?.text ?? element.name.text,
        })
      }
    }
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      namespaces.set(clause.namedBindings.name.text, module)
    }
  }
  return { named, namespaces }
}

function importedNamespaceType(
  name: ts.QualifiedName,
  namespaces: Map<string, string>
): { module: string; name: ts.EntityName } | undefined {
  const segments: string[] = []
  let current: ts.EntityName = name
  while (ts.isQualifiedName(current)) {
    segments.unshift(current.right.text)
    current = current.left
  }

  const module = namespaces.get(current.text)
  if (!module || !segments.length) return

  return {
    module,
    name: segments
      .slice(1)
      .reduce<ts.EntityName>(
        (left, segment) => ts.factory.createQualifiedName(left, segment),
        ts.factory.createIdentifier(segments[0])
      ),
  }
}

function unknownType(): LivewireType {
  return { text: 'unknown', kind: 'unknown' }
}

function normalizeTypeText(type: string): string {
  return type.replace(/\s+/g, ' ').replace(/;\s*}/g, ' }').trim()
}

function normalizedSource(sourceFile: string, appRoot?: string): string {
  return relative(appRoot ? resolve(appRoot) : process.cwd(), sourceFile)
    .split(sep)
    .join('/')
}

function emptyContract(sourceFile: string, name: string, appRoot?: string): ComponentContract {
  return { name, source: normalizedSource(sourceFile, appRoot), props: {}, methods: {}, events: {} }
}

/**
 * Extracts template variables passed to `this.view.render(view, data)` inside a component's `render()` method.
 * When `render()` has multiple return branches, each property's types are merged across branches.
 */
function scanRenderData(
  method: ts.MethodDeclaration,
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile
): {
  data: Record<string, LivewireType>
  sources: Record<string, { line: number; column: number }>
} {
  const sources: Record<string, { line: number; column: number }> = {}
  if (!method.body) return { data: {}, sources }

  const collected = new Map<string, LivewireType[]>()

  const visit = (node: ts.Node) => {
    // `this.view.render(view, data)` / `view.render(view, data)`: another object's render() is not the template's data
    const callee = ts.isCallExpression(node) ? node.expression : undefined
    const isViewRender =
      callee !== undefined &&
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'render' &&
      ((ts.isPropertyAccessExpression(callee.expression) &&
        callee.expression.name.text === 'view') ||
        (ts.isIdentifier(callee.expression) && callee.expression.text === 'view'))
    if (isViewRender && ts.isCallExpression(node) && node.arguments.length >= 2) {
      const dataArg = node.arguments[1]
      const dataType = checker.getTypeAtLocation(dataArg)
      for (const prop of checker.getPropertiesOfType(dataType)) {
        const propType = checker.getTypeOfSymbolAtLocation(prop, dataArg)
        const serialized = serializeType(propType, checker, sourceFile)
        // where the key is written: an object literal property in this file (a single-file component's code is a
        // virtual file, so its positions would not match the .edge)
        const declaration = prop.valueDeclaration ?? prop.declarations?.[0]
        if (
          !(prop.name in sources) &&
          declaration?.getSourceFile() === sourceFile &&
          !sourceFile.fileName.endsWith('.edge.ts')
        ) {
          const at = sourceFile.getLineAndCharacterOfPosition(declaration.getStart(sourceFile))
          sources[prop.name] = { line: at.line + 1, column: at.character + 1 }
        }
        const list = collected.get(prop.name) ?? []
        list.push(serialized)
        collected.set(prop.name, list)
      }
    }

    if (ts.isFunctionLike(node) || ts.isClassLike(node)) {
      return
    }
    ts.forEachChild(node, visit)
  }

  ts.forEachChild(method.body, visit)

  // A key only some branches pass stays typed as present: templates guard those keys with a discriminant the
  // branches also pass (`screen: 'ok'` vs `screen: 'missing'`), and the hoisted bindings of the generated code
  // (one `const { key } = __state` per name) cannot narrow on it, so `| undefined` reported every guarded use.
  const result: Record<string, LivewireType> = {}
  for (const [name, types] of collected) {
    result[name] = mergeLivewireTypes(types)
  }
  return { data: result, sources }
}

const BUILTIN_TYPE_NAMES = new Set([
  'Array',
  'ReadonlyArray',
  'Record',
  'Partial',
  'Required',
  'Readonly',
  'Pick',
  'Omit',
  'Exclude',
  'Extract',
  'NonNullable',
  'Parameters',
  'ConstructorParameters',
  'ReturnType',
  'InstanceType',
  'Awaited',
  'Promise',
  'PromiseLike',
  'Iterable',
  'AsyncIterable',
  'Iterator',
  'AsyncIterator',
  'Map',
  'ReadonlyMap',
  'Set',
  'ReadonlySet',
  'WeakMap',
  'WeakSet',
  'Date',
  'RegExp',
  'Error',
  'URL',
  'URLSearchParams',
  'Uint8Array',
  'Int8Array',
  'Uint16Array',
  'Int16Array',
  'Uint32Array',
  'Int32Array',
  'Float32Array',
  'Float64Array',
  'ArrayBuffer',
  'SharedArrayBuffer',
  'Buffer',
  'Blob',
  'File',
  'FormData',
  'Headers',
  'Request',
  'Response',
  'Function',
  'Object',
  'Symbol',
  'BigInt',
  'PropertyKey',
  'Uppercase',
  'Lowercase',
  'Capitalize',
  'Uncapitalize',
])

function serializeType(
  type: ts.Type,
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile
): LivewireType {
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
    return unknownType()
  }

  const imported = portableImportedType(type, checker, sourceFile)
  if (imported) {
    return { text: normalizeTypeText(imported), kind: 'known' }
  }

  const node = checker.typeToTypeNode(type, undefined, ts.NodeBuilderFlags.NoTruncation)
  const raw = node
    ? printPortableType(node, sourceFile, { sanitizeUnresolved: true })
    : checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)
  const normalized = normalizeTypeText(rebaseAbsoluteImports(raw, sourceFile))

  if (!normalized || normalized === 'any' || normalized === 'unknown') {
    return unknownType()
  }

  return { text: normalized, kind: 'known' }
}

/** Rewrites absolute paths emitted by TypeScript's typeToTypeNode inside `import("...")` to relative specifiers. */
function rebaseAbsoluteImports(text: string, sourceFile: ts.SourceFile): string {
  const fromDir = dirname(sourceFile.fileName)
  return text.replace(/import\((["'])([^"']+)\1\)/g, (full, quote: string, spec: string) => {
    if (!spec.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(spec)) {
      return full
    }
    let rel = relative(fromDir, spec).split(sep).join('/')
    if (!rel.startsWith('.')) rel = `./${rel}`
    if (!/\.(?:[cm]?js|json)$/.test(rel)) {
      rel = rel.replace(/\.d\.ts$/, '').replace(/\.(?:tsx?)$/, '') + '.js'
    }
    return `import(${quote}${rel}${quote})`
  })
}

function mergeLivewireTypes(types: LivewireType[]): LivewireType {
  const known = [...new Set(types.filter((t) => t.kind === 'known').map((t) => t.text))]
  if (known.length === 0) return unknownType()
  const nonEmpty = known.filter((t) => t !== 'never[]')
  const final = nonEmpty.length > 0 ? nonEmpty : known
  return { text: final.join(' | '), kind: 'known' }
}

function sortRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).sort(([left], [right]) => left.localeCompare(right))
  )
}
