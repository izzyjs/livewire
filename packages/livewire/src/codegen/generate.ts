import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, rename, writeFile } from 'node:fs/promises'
import { basename, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { renderDeclarations } from './declaration_writer.js'
import { serializeManifest } from './manifest.js'
import { scanComponent } from './component_scanner.js'
import { scanLivewireRoutes } from './route_scanner.js'
import type { ComponentContract, LivewireManifest } from './types.js'
import string from '@adonisjs/core/helpers/string'
import { componentLookupKey, componentNameFromSource } from './component_name.js'

const COMPONENT_EXTENSIONS = new Set(['.edge', '.js', '.ts', '.tsx'])

export async function generateLivewireContract(options: {
  appRoot: URL
  classNamespace: string
  viewNamespace: string
  routesFile: string
}): Promise<{ manifestPath: string; declarationsPath: string }> {
  const appRoot = fileURLToPath(options.appRoot)
  const scannedComponents = await scanComponents(
    appRoot,
    options.classNamespace,
    options.viewNamespace
  )
  const routes = await scanLivewireRoutes(options.routesFile)
  const components = addRuntimeComponentAliases(
    scannedComponents,
    routes,
    relative(appRoot, resolve(appRoot, options.classNamespace)).split(sep).join('/'),
    relative(appRoot, resolve(appRoot, options.viewNamespace)).split(sep).join('/')
  )
  const viewRoot = relative(appRoot, resolve(appRoot, options.viewNamespace)).split(sep).join('/')
  const manifest: LivewireManifest = {
    schemaVersion: 1,
    components: withViews(appRoot, components, viewRoot),
    routes,
  }
  const outputDirectory = join(appRoot, '.adonisjs', 'livewire')
  const manifestPath = join(outputDirectory, 'components.json')
  const declarationsPath = join(outputDirectory, 'components.d.ts')

  await Promise.all([
    writeAtomically(manifestPath, serializeManifest(manifest)),
    writeAtomically(declarationsPath, renderDeclarations(manifest)),
    writeAtomically(
      join(outputDirectory, 'index.d.ts'),
      '/// <reference path="./components.d.ts" />\n'
    ),
  ])

  warnLocalConflicts(manifest)

  return { manifestPath, declarationsPath }
}

/** A local named like a component member, with another type: it wins at runtime, the template is typed by the member */
function warnLocalConflicts(manifest: LivewireManifest) {
  // runtime aliases repeat a component: warn once per source
  const warned = new Set<string>()
  for (const component of Object.values(manifest.components)) {
    for (const [name, conflict] of Object.entries(component.localConflicts ?? {})) {
      const key = `${component.source}:${name}`
      if (warned.has(key)) continue
      warned.add(key)
      console.warn(
        `[livewire] ${component.source}:${conflict.line}:${conflict.column} render() passes "${name}" as ${conflict.localType}, ` +
          `but ${component.name} has a member "${name}" (${conflict.memberType}): the template is typed by the member. ` +
          'Rename one of them.'
      )
    }
  }
}

async function scanComponents(
  appRoot: string,
  classNamespace: string,
  viewNamespace: string
): Promise<Record<string, ComponentContract>> {
  const components = new Map<string, ComponentContract>()

  for (const namespace of [classNamespace, viewNamespace]) {
    const root = resolve(appRoot, namespace)
    const files = await componentFiles(root)
    const program = namespace === classNamespace ? createConsumerProgram(appRoot, files) : undefined
    for (const file of files) {
      const name = componentName(root, file)
      if (!name || components.has(name)) {
        continue
      }
      components.set(name, await scanComponent(file, name, { appRoot, program }))
    }
  }

  return Object.fromEntries(
    [...components.entries()].sort(([left], [right]) => left.localeCompare(right))
  )
}

function createConsumerProgram(appRoot: string, files: string[]): ts.Program | undefined {
  const configPath = resolve(appRoot, 'tsconfig.json')
  if (!ts.sys.fileExists(configPath)) {
    return ts.createProgram(files, {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      experimentalDecorators: true,
      skipLibCheck: true,
    })
  }
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    ts.sys as unknown as ts.ParseConfigFileHost
  )
  return parsed
    ? ts.createProgram([...new Set([...parsed.fileNames, ...files])], parsed.options)
    : undefined
}

async function componentFiles(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    const files = await Promise.all(
      entries.map(async (entry) => {
        const path = join(root, entry.name)
        if (entry.isDirectory()) {
          return componentFiles(path)
        }
        return entry.isFile() && COMPONENT_EXTENSIONS.has(extname(entry.name)) ? [path] : []
      })
    )
    return files.flat().sort((left, right) => left.localeCompare(right))
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return []
    }
    throw error
  }
}

function componentName(root: string, file: string): string | undefined {
  const path = relative(root, file).split(sep).join('/')
  const withoutExtension = path.slice(0, -extname(path).length)
  return withoutExtension ? componentNameFromSource(withoutExtension) : undefined
}

function addRuntimeComponentAliases(
  components: Record<string, ComponentContract>,
  routes: Record<string, string>,
  classNamespace: string,
  viewNamespace: string
): Record<string, ComponentContract> {
  const reconciled = new Map(Object.entries(components))
  const bySource = new Map<string, ComponentContract>()
  for (const component of Object.values(components)) {
    bySource.set(component.source, component)
  }

  for (const runtimeName of Object.values(routes)) {
    if (reconciled.has(runtimeName)) continue
    const component = runtimeComponent(bySource, runtimeName, classNamespace, viewNamespace)
    if (component) reconciled.set(runtimeName, { ...component, name: runtimeName })
  }

  return Object.fromEntries(
    [...reconciled.entries()].sort(([left], [right]) => left.localeCompare(right))
  )
}

function runtimeComponent(
  bySource: Map<string, ComponentContract>,
  runtimeName: string,
  classNamespace: string,
  viewNamespace: string
): ComponentContract | undefined {
  const lookupPath = componentLookupKey(runtimeName).replace(/\./g, '/')
  const candidates = [
    `${classNamespace}/${lookupPath}.js`,
    `${classNamespace}/${lookupPath}/index.js`,
    `${classNamespace}/${lookupPath}.ts`,
    `${classNamespace}/${lookupPath}.tsx`,
    `${classNamespace}/${lookupPath}/index.ts`,
    `${classNamespace}/${lookupPath}/index.tsx`,
    `${viewNamespace}/${lookupPath}.edge`,
    `${viewNamespace}/${lookupPath}/index.edge`,
  ]

  return candidates.map((candidate) => bySource.get(candidate)).find(Boolean)
}

/** Records the template each component renders, so tooling (the Edge language server) maps a view to its class. */
function withViews(
  appRoot: string,
  components: Record<string, ComponentContract>,
  viewNamespace: string
): Record<string, ComponentContract> {
  return Object.fromEntries(
    Object.entries(components).map(([name, component]) => {
      const view = componentView(appRoot, component, viewNamespace)
      return [name, view ? { ...component, view } : component]
    })
  )
}

function componentView(
  appRoot: string,
  component: ComponentContract,
  viewNamespace: string
): string | undefined {
  if (component.source.endsWith('.edge')) {
    return component.source
  }

  // a class component renders `livewire/<dash-case name>` from the Edge views root (request_handler), and the
  // registry looks single-file views up under view_namespace in snake_case
  const dashPath = component.name
    .split('.')
    .map((segment) => string.dashCase(segment))
    .join('/')
  const snakePath = componentLookupKey(component.name).replace(/\./g, '/')
  const candidates = [
    `resources/views/livewire/${dashPath}.edge`,
    `${viewNamespace}/${dashPath}.edge`,
    `${viewNamespace}/${snakePath}.edge`,
    `${viewNamespace}/${snakePath}/index.edge`,
  ]

  return candidates.find((candidate) => existsSync(join(appRoot, candidate)))
}

async function writeAtomically(path: string, contents: string): Promise<void> {
  await mkdir(resolve(path, '..'), { recursive: true })
  const temporaryPath = join(resolve(path, '..'), `.${basename(path)}.${randomUUID()}.tmp`)
  await writeFile(temporaryPath, contents)
  await rename(temporaryPath, path)
}
