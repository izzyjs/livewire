import { BaseCommand, flags } from '@adonisjs/core/ace'
import { type CommandOptions } from '@adonisjs/core/types/ace'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SERVER_NAME = 'adonisjs-livewire'

/** The `.mcp.json` entry of the dev server's MCP endpoint. */
export function mcpEntry(url: string) {
  return { type: 'http', url }
}

/** `.mcp.json` with the entry added, keeping every other server. */
export function mergeMcpJson(current: string | null, url: string): string {
  let config: any = {}
  if (current?.trim()) {
    config = JSON.parse(current)
    if (!config || typeof config !== 'object' || Array.isArray(config))
      throw new Error('.mcp.json is not a JSON object')
  }
  config.mcpServers = { ...(config.mcpServers ?? {}), [SERVER_NAME]: mcpEntry(url) }
  return JSON.stringify(config, null, 2) + '\n'
}

export default class LivewireMcp extends BaseCommand {
  static commandName = 'livewire:mcp'
  static description =
    'Show how to connect a coding agent to the devtools MCP server of the dev server'

  static options: CommandOptions = {
    startApp: false,
    allowUnknownFlags: false,
    staysAlive: false,
  }

  @flags.string({ description: 'URL of the dev server (default: from HOST and PORT)' })
  declare url?: string

  @flags.boolean({ description: 'Add the server to .mcp.json at the app root' })
  declare write: boolean

  async run() {
    const host = process.env.HOST && process.env.HOST !== '0.0.0.0' ? process.env.HOST : 'localhost'
    const base = (this.url ?? `http://${host}:${process.env.PORT ?? 3333}`).replace(/\/+$/, '')
    const url = `${base}/__livewire/mcp`

    if (this.write) {
      const file = join(fileURLToPath(this.app.appRoot), '.mcp.json')
      const current = existsSync(file) ? readFileSync(file, 'utf-8') : null
      try {
        writeFileSync(file, mergeMcpJson(current, url))
      } catch (error: any) {
        this.logger.error(`Could not update .mcp.json: ${error.message}`)
        this.exitCode = 1
        return
      }
      this.logger.success(`${current === null ? 'Created' : 'Updated'} .mcp.json (${url})`)
      return
    }

    this.logger.log(`The dev server (node ace serve) answers MCP at ${this.colors.cyan(url)}`)
    this.logger.log('')
    this.logger.log('Add it to .mcp.json (or run this command with --write):')
    this.logger.log(JSON.stringify({ mcpServers: { [SERVER_NAME]: mcpEntry(url) } }, null, 2))
    this.logger.log('')
    this.logger.log('Or, with Claude Code:')
    this.logger.log(`  claude mcp add --transport http ${SERVER_NAME} ${url}`)
  }
}
