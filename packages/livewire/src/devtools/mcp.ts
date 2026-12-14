/*
 * The devtools as an MCP server, for coding agents: `POST /__livewire/mcp`.
 *
 * Speaks the Streamable HTTP transport of the Model Context Protocol with plain JSON
 * responses (no SSE stream, no sessions): each request is a JSON-RPC message, or a batch,
 * and gets its answer in the response body. The tools are the panel's server functions
 * that were registered with an `mcp` description, so a package that adds functions to
 * the panel can give them to agents too.
 */
import type { HttpContext } from '@adonisjs/core/http'
import type { DevtoolsPanel } from './panel.js'

/** Versions of the protocol this server answers with; the first is the newest. */
export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

/** Largest request body read, in bytes. */
const MAX_BODY = 1024 * 1024

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

interface JsonRpcMessage {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: any
}

const rpcError = (id: JsonRpcMessage['id'], code: number, message: string) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
})

/** The host name of a `Host` header or of an origin URL, lower case, without the port. */
export function hostName(value: string): string {
  let host = value.trim().toLowerCase()
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) host = new URL(host).host
  } catch {
    return ''
  }
  if (host.startsWith('[')) return host.slice(0, host.indexOf(']') + 1)
  return host.split(':')[0]
}

/**
 * Whether a request may use the MCP server. From this machine, the `Host` and any
 * `Origin` must name this machine too: a web page elsewhere could otherwise reach the
 * server through DNS rebinding. From anywhere else it needs the devtools token, sent as
 * `Authorization: Bearer <token>`.
 */
export function mcpAllowed(
  request: { ip: string; host: string; origin?: string; authorization?: string },
  token: string
): boolean {
  const bearer = /^Bearer\s+(.+)$/i.exec(request.authorization ?? '')?.[1]?.trim()
  if (bearer && bearer === token) {
    // With the token, a browser page may only reach it from its own origin
    return !request.origin || hostName(request.origin) === hostName(request.host)
  }
  if (!LOOPBACK_IPS.has(request.ip)) return false
  if (!LOOPBACK_HOSTS.has(hostName(request.host))) return false
  return !request.origin || LOOPBACK_HOSTS.has(hostName(request.origin))
}

export class McpServer {
  #warned = false

  constructor(
    protected panel: DevtoolsPanel,
    protected info: { version: string; token: string },
    protected write: (text: string) => unknown = (text) => process.stderr.write(text)
  ) {}

  /** Answers one JSON-RPC message; null for a notification. */
  async message(message: JsonRpcMessage, ctx: HttpContext): Promise<object | null> {
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0')
      return rpcError(message?.id, -32600, 'Invalid request')
    const isNotification = message.id === undefined || message.id === null
    if (typeof message.method !== 'string') {
      // A response to something we never ask: nothing to do
      return isNotification ? null : rpcError(message.id, -32600, 'Invalid request')
    }
    if (isNotification) return null

    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: message.id, result })
    switch (message.method) {
      case 'initialize': {
        const asked = message.params?.protocolVersion
        return ok({
          protocolVersion: MCP_PROTOCOL_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'adonisjs-livewire', version: this.info.version },
          instructions:
            'Devtools of an AdonisJS app that uses Livewire, running in development. ' +
            'get_issues lists what is wrong in the pages and templates the dev server saw; ' +
            'run_doctor checks every page. Fix errors before warnings, then check again.',
        })
      }
      case 'ping':
        return ok({})
      case 'tools/list':
        return ok({ tools: this.panel.mcpTools() })
      case 'tools/call': {
        const name = message.params?.name
        const tool = typeof name === 'string' ? this.panel.mcpTool(name) : undefined
        if (!tool) return rpcError(message.id, -32602, `Unknown tool: ${name}`)
        try {
          const result = await this.panel.call(tool.rpc, message.params?.arguments ?? {}, ctx)
          const text = typeof result === 'string' ? result : JSON.stringify(result ?? null, null, 2)
          return ok({
            content: [{ type: 'text', text }],
            ...(result && typeof result === 'object' && !Array.isArray(result)
              ? { structuredContent: result }
              : {}),
          })
        } catch (error: any) {
          // A tool that failed is a result the agent should read, not a protocol error
          return ok({
            content: [{ type: 'text', text: error?.message ?? String(error) }],
            isError: true,
          })
        }
      }
      default:
        return rpcError(message.id, -32601, `Method not found: ${message.method}`)
    }
  }

  /** Handles `/__livewire/mcp`. */
  async handle(ctx: HttpContext) {
    const { request, response } = ctx
    const allowed = mcpAllowed(
      {
        ip: request.ip(),
        host: String(request.header('host') ?? ''),
        origin: request.header('origin') ?? undefined,
        authorization: request.header('authorization') ?? undefined,
      },
      this.info.token
    )
    if (!allowed) {
      if (!this.#warned && !LOOPBACK_IPS.has(request.ip())) {
        this.#warned = true
        this.write(
          `\n  Livewire MCP: ${request.ip()} is not this machine. To connect from there, send the header "Authorization: Bearer ${this.info.token}"\n`
        )
      }
      response.status(403).json(rpcError(null, -32001, 'Forbidden: use the devtools token'))
      return
    }
    if (request.method() !== 'POST') {
      // No server-to-client stream: everything comes back in the POST response
      response.header('Allow', 'POST')
      response.status(405).send('')
      return
    }

    let body: unknown
    try {
      body = JSON.parse(await readBody(request.request))
    } catch (error: any) {
      const tooLarge = error?.message === 'too large'
      response
        .status(tooLarge ? 413 : 400)
        .json(rpcError(null, -32700, tooLarge ? 'Request too large' : 'Parse error'))
      return
    }

    const batch = Array.isArray(body)
    const messages = (batch ? body : [body]) as JsonRpcMessage[]
    if (!messages.length) {
      response.status(400).json(rpcError(null, -32600, 'Invalid request'))
      return
    }
    const all = await Promise.all(messages.map((message) => this.message(message, ctx)))
    const answers = all.filter(Boolean)
    if (!answers.length) {
      response.status(202).send('')
      return
    }
    response.header('Cache-Control', 'no-store')
    response.json(batch ? answers : answers[0])
  }
}

function readBody(stream: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('too large'))
        return
      }
      chunks.push(chunk)
    })
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    stream.on('error', reject)
  })
}

/** Set while the devtools are on; read by the server middleware. */
export const mcpState = { server: null as McpServer | null, path: '/__livewire/mcp' }
