import type { HttpContext } from '@adonisjs/core/http'

/**
 * A tab of the browser panel.
 *
 * Built-in tabs are drawn by the panel itself. A tab from another package
 * gives `script`: an absolute path (or `file:` URL) to an ES module that the
 * panel imports the first time the tab is opened. The module exports
 * `mount(el, api)`, called once with an empty element inside the panel's
 * shadow root; it may return a function that is called when the panel goes
 * away. See `docs/guides/devtools.md` for `api`.
 */
export interface DevtoolsTab {
  /** Unique, e.g. `izzy-ui`. Letters, digits, `-` and `_`. */
  id: string
  title: string
  /** Lower comes first. Built-in tabs use 10 to 60. */
  order?: number
  /** Package that registered it, shown next to its title. */
  source?: string
  /** ES module with `export function mount(el, api)`. */
  script?: string | URL
}

/** What `GET /__livewire/devtools/tabs` lists for each tab. */
export interface DevtoolsTabInfo {
  id: string
  title: string
  order: number
  source: string
  builtin: boolean
}

/** One line of an Overview section. */
export interface OverviewItem {
  level: 'ok' | 'info' | 'warning' | 'error'
  text: string
}

/** A button under an Overview section: opens a tab or runs a registered command. */
export interface OverviewAction {
  label: string
  tab?: string
  command?: string
  args?: string[]
}

/** A card on the Overview tab, filled each time the tab is opened. */
export interface OverviewSection {
  id: string
  title: string
  source?: string
  order?: number
  load: () =>
    | Promise<{ items: OverviewItem[]; actions?: OverviewAction[] }>
    | { items: OverviewItem[]; actions?: OverviewAction[] }
}

/** An argument a command takes from the panel, always passed as a separate argv entry. */
export interface DevtoolsCommandArg {
  name: string
  placeholder?: string
  /** Values the panel accepts. Defaults to letters, digits and `.`, `-`, `_`, `/`, `:`. */
  pattern?: RegExp
  required?: boolean
}

/**
 * An Ace command the panel may run. Only registered commands run, with the
 * flags given here and the arguments that pass their `pattern`.
 */
export interface DevtoolsCommand {
  /** Ace command name, e.g. `livewire:doctor`. */
  name: string
  title?: string
  description: string
  source?: string
  /** Flags always passed, e.g. `['--dry-run']`. */
  flags?: string[]
  args?: DevtoolsCommandArg[]
  /** Changes files: the panel asks before running it. */
  writes?: boolean
  /** Variants shown as extra buttons, e.g. a dry run and the real run. */
  variants?: Array<{ label: string; flags: string[]; writes?: boolean }>
}

export type RpcHandler = (input: any, ctx: HttpContext) => unknown

/**
 * Makes a server function an MCP tool too, for coding agents (`/__livewire/mcp`).
 * The tool receives the same input object as the panel sends.
 */
export interface McpToolOptions {
  /** Tool name, e.g. `izzy_outdated`. Defaults to the function name with `_` for `:` and `.`. */
  name?: string
  /** What the tool returns and when an agent should call it. */
  description: string
  /** JSON Schema of the input. Defaults to an object with no properties. */
  inputSchema?: Record<string, unknown>
  /** Whether the tool changes nothing (the default). */
  readOnly?: boolean
}

/** What `tools/list` returns for a tool. */
export interface McpToolInfo {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations: { readOnlyHint: boolean }
}

type Listener = (event: string, data: unknown) => void

const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i
const RPC = /^[a-z0-9][a-z0-9_.:-]{0,127}$/i
const TOOL = /^[a-z0-9_-]{1,64}$/i

/**
 * What other packages extend the browser panel with: tabs, server functions
 * the tabs call (RPC), events pushed to open panels, Overview cards and
 * commands. Available in development only, as the `livewire.devtools.panel`
 * container binding:
 *
 * ```ts
 * // in a provider's ready()
 * if (this.app.container.hasBinding('livewire.devtools.panel')) {
 *   const panel = await this.app.container.make('livewire.devtools.panel')
 *   panel.registerTab({ id: 'my-tab', title: 'Mine', source: 'my-package', script: new URL('./tab.js', import.meta.url) })
 *   panel.rpc('my-package:stats', async () => ({ ... }))
 * }
 * ```
 */
export class DevtoolsPanel {
  #tabs = new Map<string, DevtoolsTab & { builtin: boolean }>()
  #rpc = new Map<string, RpcHandler>()
  #tools = new Map<string, McpToolInfo & { rpc: string }>()
  #sections = new Map<string, OverviewSection>()
  #commands = new Map<string, DevtoolsCommand>()
  #listeners = new Set<Listener>()

  /** Adds a tab, or replaces the one with the same id. */
  registerTab(tab: DevtoolsTab): this {
    if (!ID.test(tab.id)) throw new Error(`Invalid devtools tab id "${tab.id}"`)
    this.#tabs.set(tab.id, { ...tab, builtin: false })
    this.broadcast('tabs', this.tabs())
    return this
  }

  /** @internal Tabs drawn by the panel script itself. */
  registerBuiltinTab(tab: Omit<DevtoolsTab, 'script'>): this {
    this.#tabs.set(tab.id, { ...tab, source: tab.source ?? 'adonisjs-livewire', builtin: true })
    return this
  }

  removeTab(id: string): this {
    this.#tabs.delete(id)
    this.broadcast('tabs', this.tabs())
    return this
  }

  tabs(): DevtoolsTabInfo[] {
    return [...this.#tabs.values()]
      .map((tab) => ({
        id: tab.id,
        title: tab.title,
        order: tab.order ?? 100,
        source: tab.source ?? '',
        builtin: tab.builtin,
      }))
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
  }

  /** The module of a tab from another package, or undefined. */
  tabScript(id: string): string | URL | undefined {
    const tab = this.#tabs.get(id)
    return tab && !tab.builtin ? tab.script : undefined
  }

  /**
   * A server function the panel can call with `api.rpc(name, input)`.
   * Prefix names with your package, e.g. `izzy-ui:status`.
   */
  rpc(name: string, handler: RpcHandler, options: { mcp?: McpToolOptions } = {}): this {
    if (!RPC.test(name)) throw new Error(`Invalid devtools RPC name "${name}"`)
    this.#rpc.set(name, handler)
    for (const [tool, entry] of this.#tools) if (entry.rpc === name) this.#tools.delete(tool)
    if (options.mcp) {
      const tool = options.mcp.name ?? name.replace(/[:.]/g, '_')
      if (!TOOL.test(tool)) throw new Error(`Invalid MCP tool name "${tool}"`)
      this.#tools.set(tool, {
        rpc: name,
        name: tool,
        description: options.mcp.description,
        inputSchema: options.mcp.inputSchema ?? { type: 'object', properties: {} },
        annotations: { readOnlyHint: options.mcp.readOnly ?? true },
      })
    }
    return this
  }

  /** The MCP tools, as `tools/list` returns them. */
  mcpTools(): McpToolInfo[] {
    return [...this.#tools.values()]
      .map(({ rpc, ...tool }) => tool)
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** @internal The tool with this name, and the function it calls. */
  mcpTool(name: string) {
    return this.#tools.get(name)
  }

  hasRpc(name: string) {
    return this.#rpc.has(name)
  }

  async call(name: string, input: unknown, ctx: HttpContext): Promise<unknown> {
    const handler = this.#rpc.get(name)
    if (!handler) throw new Error(`Unknown devtools RPC "${name}"`)
    return handler(input, ctx)
  }

  /** Pushes an event to every open panel; tabs receive it with `api.on(event, fn)`. */
  broadcast(event: string, data?: unknown) {
    for (const listener of this.#listeners) {
      try {
        listener(event, data)
      } catch {}
    }
  }

  /** @internal Used by the events stream. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Adds a card to the Overview tab. */
  addOverviewSection(section: OverviewSection): this {
    if (!ID.test(section.id)) throw new Error(`Invalid overview section id "${section.id}"`)
    this.#sections.set(section.id, section)
    return this
  }

  async overviewSections() {
    const sections = [...this.#sections.values()].sort(
      (a, b) => (a.order ?? 100) - (b.order ?? 100)
    )
    return Promise.all(
      sections.map(async (section) => {
        try {
          const { items, actions = [] } = await section.load()
          return {
            id: section.id,
            title: section.title,
            source: section.source ?? '',
            items,
            actions,
          }
        } catch (error: any) {
          return {
            id: section.id,
            title: section.title,
            source: section.source ?? '',
            items: [
              { level: 'error' as const, text: `Could not load: ${error?.message ?? error}` },
            ],
            actions: [],
          }
        }
      })
    )
  }

  /**
   * Lets the panel run an Ace command. With `variants`, the panel shows one button per
   * variant and the first one runs when none is picked (an Overview action, say), so list
   * the variant that writes nothing first.
   */
  registerCommand(command: DevtoolsCommand): this {
    if (!/^[a-z0-9][a-z0-9:_-]*$/i.test(command.name))
      throw new Error(`Invalid devtools command "${command.name}"`)
    for (const flag of [
      ...(command.flags ?? []),
      ...(command.variants ?? []).flatMap((v) => v.flags),
    ])
      if (!/^--?[a-z0-9][a-z0-9=_.:/-]*$/i.test(flag))
        throw new Error(`Invalid flag "${flag}" for devtools command "${command.name}"`)
    this.#commands.set(command.name, command)
    return this
  }

  command(name: string): DevtoolsCommand | undefined {
    return this.#commands.get(name)
  }

  commands() {
    return [...this.#commands.values()].map((command) => ({
      name: command.name,
      title: command.title ?? command.name,
      description: command.description,
      source: command.source ?? '',
      writes: command.writes ?? false,
      args: (command.args ?? []).map((arg) => ({
        name: arg.name,
        placeholder: arg.placeholder ?? '',
        required: arg.required ?? false,
      })),
      variants: (command.variants ?? []).map((variant, index) => ({
        index,
        label: variant.label,
        writes: variant.writes ?? command.writes ?? false,
      })),
    }))
  }
}

const DEFAULT_ARG = /^[a-z0-9._\/:-]{1,200}$/i

/**
 * The argv of a registered command, or an error message. Arguments never go
 * through a shell, and must match their pattern.
 */
export function commandArgv(
  command: DevtoolsCommand,
  args: unknown,
  variant?: number
): string[] | string {
  const values = Array.isArray(args) ? args.map((value) => String(value ?? '').trim()) : []
  const argv: string[] = [command.name]
  for (const [index, spec] of (command.args ?? []).entries()) {
    const value = values[index] ?? ''
    if (!value) {
      if (spec.required) return `${spec.name} is required`
      continue
    }
    if (!(spec.pattern ?? DEFAULT_ARG).test(value) || value.startsWith('-'))
      return `${spec.name} has characters this command does not accept`
    argv.push(value)
  }
  /* With variants and none picked, the first one runs: list the safe one first. */
  const picked = variant ?? (command.variants?.length ? 0 : undefined)
  const chosen = picked === undefined ? undefined : command.variants?.[picked]
  if (picked !== undefined && !chosen) return 'Unknown variant'
  argv.push(...(command.flags ?? []), ...(chosen?.flags ?? []))
  return argv
}
