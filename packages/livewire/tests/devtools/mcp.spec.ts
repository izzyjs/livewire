import { test } from '@japa/runner'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DevtoolsPanel } from '../../src/devtools/panel.js'
import { McpServer, hostName, mcpAllowed } from '../../src/devtools/mcp.js'
import { readSource } from '../../src/devtools/core.js'
import { mergeMcpJson } from '../../commands/livewire_mcp.js'

function server() {
  const panel = new DevtoolsPanel()
  panel.rpc('demo:echo', (input) => ({ got: input }), {
    mcp: {
      description: 'Echoes',
      inputSchema: { type: 'object', properties: { x: { type: 'number' } } },
    },
  })
  panel.rpc(
    'demo:fail',
    () => {
      throw new Error('Nope')
    },
    { mcp: { name: 'fail', description: 'Fails' } }
  )
  panel.rpc('demo:hidden', () => 1)
  return new McpServer(panel, { version: '9.9.9', token: 'secret' })
}

const ctx = {} as any

test.group('Devtools MCP · protocol', () => {
  test('answers the handshake with a version it speaks', async ({ assert }) => {
    const mcp = server()
    const answer: any = await mcp.message(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      ctx
    )
    assert.equal(answer.result.protocolVersion, '2025-06-18')
    assert.deepEqual(answer.result.serverInfo, { name: 'adonisjs-livewire', version: '9.9.9' })
    assert.property(answer.result.capabilities, 'tools')

    const unknown: any = await mcp.message(
      { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } },
      ctx
    )
    assert.equal(unknown.result.protocolVersion, '2025-11-25')
  })

  test('lists only functions registered as tools', async ({ assert }) => {
    const answer: any = await server().message({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, ctx)
    assert.deepEqual(
      answer.result.tools.map((tool: any) => tool.name),
      ['demo_echo', 'fail']
    )
    assert.deepEqual(answer.result.tools[0], {
      name: 'demo_echo',
      description: 'Echoes',
      inputSchema: { type: 'object', properties: { x: { type: 'number' } } },
      annotations: { readOnlyHint: true },
    })
  })

  test('calls a tool and returns its result as text and structured content', async ({ assert }) => {
    const answer: any = await server().message(
      {
        jsonrpc: '2.0',
        id: 'a',
        method: 'tools/call',
        params: { name: 'demo_echo', arguments: { x: 1 } },
      },
      ctx
    )
    assert.equal(answer.id, 'a')
    assert.deepEqual(answer.result.structuredContent, { got: { x: 1 } })
    assert.deepEqual(JSON.parse(answer.result.content[0].text), { got: { x: 1 } })
  })

  test('a failing tool is a result with isError, an unknown one a protocol error', async ({
    assert,
  }) => {
    const mcp = server()
    const failed: any = await mcp.message(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fail' } },
      ctx
    )
    assert.isTrue(failed.result.isError)
    assert.equal(failed.result.content[0].text, 'Nope')

    const unknown: any = await mcp.message(
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'demo_hidden' } },
      ctx
    )
    assert.equal(unknown.error.code, -32602)
  })

  test('notifications get no answer; unknown methods and bad messages do', async ({ assert }) => {
    const mcp = server()
    assert.isNull(await mcp.message({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx))
    const unknown: any = await mcp.message({ jsonrpc: '2.0', id: 3, method: 'resources/list' }, ctx)
    assert.equal(unknown.error.code, -32601)
    const bad: any = await mcp.message({ id: 4, method: 'ping' } as any, ctx)
    assert.equal(bad.error.code, -32600)
    const ping: any = await mcp.message({ jsonrpc: '2.0', id: 5, method: 'ping' }, ctx)
    assert.deepEqual(ping.result, {})
  })

  test('re-registering a function replaces its tool', ({ assert }) => {
    const panel = new DevtoolsPanel()
    panel.rpc('demo:x', () => 1, { mcp: { description: 'one' } })
    panel.rpc('demo:x', () => 2)
    assert.deepEqual(panel.mcpTools(), [])
    assert.throws(() =>
      panel.rpc('demo:y', () => 1, { mcp: { name: 'bad name', description: '' } })
    )
  })
})

test.group('Devtools MCP · access', () => {
  test('reads host names from Host headers and origins', ({ assert }) => {
    assert.equal(hostName('localhost:3333'), 'localhost')
    assert.equal(hostName('http://127.0.0.1:3333'), '127.0.0.1')
    assert.equal(hostName('[::1]:3333'), '[::1]')
    assert.equal(hostName('https://evil.example'), 'evil.example')
  })

  test('this machine, by this machine’s name, from no page or a local one', ({ assert }) => {
    const local = { ip: '127.0.0.1', host: 'localhost:3333' }
    assert.isTrue(mcpAllowed(local, 't'))
    assert.isTrue(mcpAllowed({ ...local, origin: 'http://localhost:3333' }, 't'))
    // DNS rebinding: a page of another site that resolves to 127.0.0.1
    assert.isFalse(mcpAllowed({ ...local, host: 'evil.example:3333' }, 't'))
    assert.isFalse(mcpAllowed({ ...local, origin: 'https://evil.example' }, 't'))
    // Another machine
    assert.isFalse(mcpAllowed({ ip: '192.168.0.9', host: '192.168.0.2:3333' }, 't'))
  })

  test('the token lets another machine in, not another site', ({ assert }) => {
    const remote = { ip: '192.168.0.9', host: '192.168.0.2:3333', authorization: 'Bearer t' }
    assert.isTrue(mcpAllowed(remote, 't'))
    assert.isFalse(mcpAllowed({ ...remote, authorization: 'Bearer nope' }, 't'))
    assert.isFalse(mcpAllowed({ ...remote, origin: 'https://evil.example' }, 't'))
    assert.isTrue(mcpAllowed({ ...remote, origin: 'http://192.168.0.2:3333' }, 't'))
  })
})

test.group('Devtools MCP · tools', () => {
  test('get_template_source reads numbered lines inside the app only', ({ assert }) => {
    const root = mkdtempSync(join(tmpdir(), 'lw-src-'))
    mkdirSync(join(root, 'resources/views'), { recursive: true })
    writeFileSync(
      join(root, 'resources/views/a.edge'),
      Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n')
    )
    writeFileSync(join(root, '.env'), 'APP_KEY=x')

    const source = readSource(root, 'resources/views/a.edge', 12, 2)
    assert.equal(source.file, 'resources/views/a.edge')
    assert.equal(source.totalLines, 30)
    assert.equal(source.text, '10  line 10\n11  line 11\n12> line 12\n13  line 13\n14  line 14')

    assert.throws(() => readSource(root, '.env'), /inside the app/)
    assert.throws(() => readSource(root, '../../etc/passwd'), /No file|inside the app/)
    assert.throws(() => readSource(root, 'missing.edge'), /No file/)
  })

  test('livewire:mcp --write adds the server to .mcp.json and keeps the others', ({ assert }) => {
    const created = JSON.parse(mergeMcpJson(null, 'http://localhost:3333/__livewire/mcp'))
    assert.deepEqual(created, {
      mcpServers: {
        'adonisjs-livewire': { type: 'http', url: 'http://localhost:3333/__livewire/mcp' },
      },
    })
    const merged = JSON.parse(
      mergeMcpJson(
        JSON.stringify({ mcpServers: { other: { command: 'x' } } }),
        'http://localhost:4000/__livewire/mcp'
      )
    )
    assert.deepEqual(Object.keys(merged.mcpServers), ['other', 'adonisjs-livewire'])
    assert.throws(() => mergeMcpJson('[1]', 'x'), /not a JSON object/)
  })
})
