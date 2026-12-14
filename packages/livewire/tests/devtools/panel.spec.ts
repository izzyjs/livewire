import { test } from '@japa/runner'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DevtoolsPanel, commandArgv } from '../../src/devtools/panel.js'
import { CommandRunner, stripAnsi } from '../../src/devtools/commands.js'
import {
  doctorCoverage,
  doctorUrls,
  matchesPattern,
  resolveAlias,
} from '../../src/devtools/routes.js'
import { createAccessCheck } from '../../src/devtools/install.js'
import { devtoolsPanel } from '../../src/devtools/main.js'

test.group('Devtools panel registry', () => {
  test('lists built-in and package tabs by order', ({ assert }) => {
    const panel = new DevtoolsPanel()
    panel.registerBuiltinTab({ id: 'issues', title: 'Issues', order: 20 })
    panel.registerTab({ id: 'izzy-ui', title: 'Izzy UI', source: '@izzyjs/ui', script: '/x.js' })
    panel.registerBuiltinTab({ id: 'overview', title: 'Overview', order: 10 })

    assert.deepEqual(panel.tabs(), [
      { id: 'overview', title: 'Overview', order: 10, source: 'adonisjs-livewire', builtin: true },
      { id: 'issues', title: 'Issues', order: 20, source: 'adonisjs-livewire', builtin: true },
      { id: 'izzy-ui', title: 'Izzy UI', order: 100, source: '@izzyjs/ui', builtin: false },
    ])
    assert.equal(panel.tabScript('izzy-ui'), '/x.js')
    assert.isUndefined(panel.tabScript('issues'))
  })

  test('refuses ids that could escape a URL', ({ assert }) => {
    const panel = new DevtoolsPanel()
    assert.throws(() => panel.registerTab({ id: '../x', title: 'x' }), /Invalid devtools tab id/)
    assert.throws(() => panel.rpc('a b', () => 1), /Invalid devtools RPC name/)
  })

  test('tells open panels when a tab is added', ({ assert }) => {
    const panel = new DevtoolsPanel()
    const events: string[] = []
    const off = panel.subscribe((event) => events.push(event))
    panel.registerTab({ id: 'a', title: 'A' })
    off()
    panel.registerTab({ id: 'b', title: 'B' })
    assert.deepEqual(events, ['tabs'])
  })

  test('calls server functions', async ({ assert }) => {
    const panel = new DevtoolsPanel()
    panel.rpc('pkg:double', (input: any) => input.n * 2)
    assert.equal(await panel.call('pkg:double', { n: 4 }, {} as any), 8)
    await assert.rejects(() => panel.call('pkg:none', null, {} as any), /Unknown devtools RPC/)
  })

  test('loads overview sections, and shows a failing one as an error', async ({ assert }) => {
    const panel = new DevtoolsPanel()
    panel.addOverviewSection({
      id: 'ok',
      title: 'Fine',
      order: 2,
      load: () => ({ items: [{ level: 'ok', text: 'All good' }] }),
    })
    panel.addOverviewSection({
      id: 'broken',
      title: 'Broken',
      order: 1,
      load: async () => {
        throw new Error('boom')
      },
    })
    const sections = await panel.overviewSections()
    assert.deepEqual(
      sections.map((s) => s.id),
      ['broken', 'ok']
    )
    assert.equal(sections[0].items[0].level, 'error')
    assert.match(sections[0].items[0].text, /boom/)
    assert.deepEqual(sections[1].actions, [])
  })
})

test.group('Devtools commands', () => {
  const add = {
    name: 'ui:add',
    description: 'Adds a component',
    args: [{ name: 'component', required: true }],
    variants: [
      { label: 'Dry run', flags: ['--dry-run'] },
      { label: 'Apply', flags: [], writes: true },
    ],
  }

  test('builds argv from registered flags and checked arguments', ({ assert }) => {
    // no variant picked: the first one (the safe one) runs
    assert.deepEqual(commandArgv(add, ['slider']), ['ui:add', 'slider', '--dry-run'])
    assert.deepEqual(commandArgv(add, ['slider'], 0), ['ui:add', 'slider', '--dry-run'])
    assert.deepEqual(commandArgv(add, ['slider'], 1), ['ui:add', 'slider'])
    assert.deepEqual(commandArgv({ name: 'x', description: '' }, []), ['x'])
    assert.equal(commandArgv(add, []), 'component is required')
    assert.match(commandArgv(add, ['a; rm -rf /']) as string, /does not accept/)
    assert.match(commandArgv(add, ['--force']) as string, /does not accept/)
    assert.equal(commandArgv(add, ['x'], 4), 'Unknown variant')
  })

  test('refuses flags that are not flags', ({ assert }) => {
    const panel = new DevtoolsPanel()
    assert.throws(
      () => panel.registerCommand({ name: 'x', description: '', flags: ['; ls'] }),
      /Invalid flag/
    )
  })

  test('runs one command at a time and streams its output', async ({ assert }) => {
    const root = mkdtempSync(join(tmpdir(), 'lw-cmd-'))
    writeFileSync(join(root, 'ace.js'), '')
    const panel = new DevtoolsPanel()
    const events: Array<[string, any]> = []
    panel.subscribe((event, data) => events.push([event, data]))

    const spawned: any[] = []
    const fake: any = (command: string, args: string[], options: any) => {
      const child: any = new EventEmitter()
      child.stdout = new EventEmitter()
      child.stderr = new EventEmitter()
      child.kill = () => child.emit('close', 143)
      spawned.push({ command, args, options, child })
      return child
    }
    const runner = new CommandRunner(root, panel, true, fake)
    const ended: string[] = []
    runner.onExit((run) => ended.push(run.name))

    const run = runner.start(['livewire:doctor'])
    assert.notTypeOf(run, 'string')
    assert.equal(spawned[0].command, process.execPath)
    assert.deepEqual(spawned[0].args, [join(root, 'ace.js'), 'livewire:doctor'])
    assert.equal(spawned[0].options.cwd, root)
    assert.equal(runner.start(['ui:add', 'x']), 'livewire:doctor is still running')

    spawned[0].child.stdout.emit('data', 'Rendering 3 pages…\n')
    spawned[0].child.emit('close', 1)

    const finished = runner.runs()[0]
    assert.equal(finished.output, 'Rendering 3 pages…\n')
    assert.equal(finished.exitCode, 1)
    assert.isUndefined(runner.running)
    assert.deepEqual(ended, ['livewire:doctor'])
    assert.deepEqual(
      events.map(([event]) => event),
      ['command:start', 'command:output', 'command:exit']
    )
  })

  test('does nothing when commands are off or there is no ace.js', ({ assert }) => {
    const root = mkdtempSync(join(tmpdir(), 'lw-cmd-'))
    const panel = new DevtoolsPanel()
    assert.match(new CommandRunner(root, panel, false).start(['x']) as string, /turned off/)
    assert.equal(new CommandRunner(root, panel, true).start(['x']), 'No ace.js at the app root')
  })
})

test.group('Devtools routes', () => {
  const doctor = { skip: ['/admin'], visit: ['/posts/1'] }

  test('says whether livewire:doctor visits a route', ({ assert }) => {
    assert.deepEqual(doctorCoverage({ pattern: '/', methods: ['GET'] }, doctor), {
      visited: true,
      reason: '',
    })
    assert.equal(doctorCoverage({ pattern: '/login', methods: ['POST'] }, doctor).reason, 'not GET')
    assert.equal(
      doctorCoverage({ pattern: '/users/:id', methods: ['GET'] }, doctor).reason,
      'has parameters'
    )
    assert.isTrue(doctorCoverage({ pattern: '/posts/:id', methods: ['GET'] }, doctor).visited)
    assert.equal(
      doctorCoverage({ pattern: '/admin/users', methods: ['GET'] }, doctor).reason,
      'in doctor.skip'
    )
    assert.equal(
      doctorCoverage({ pattern: '/livewire.js', methods: ['GET'] }, doctor).reason,
      'internal'
    )
    assert.equal(
      doctorCoverage({ pattern: '/robots.txt', methods: ['GET'] }, doctor).reason,
      'file'
    )
  })

  test('picks the URLs livewire:doctor renders', ({ assert }) => {
    const routes = [
      { pattern: '/', methods: ['GET', 'HEAD'] },
      { pattern: '/admin', methods: ['GET'] },
      { pattern: '/users/:id', methods: ['GET'] },
      { pattern: '/login', methods: ['POST'] },
      { pattern: '/__livewire/devtools.js', methods: ['GET'] },
    ]
    assert.deepEqual(doctorUrls(routes, doctor), ['/', '/posts/1'])
    assert.isTrue(matchesPattern('/admin/x', '/admin'))
    assert.isTrue(matchesPattern('/a/b/c', '/a/*'))
  })

  test('finds the TypeScript file of a controller alias', ({ assert }) => {
    const root = mkdtempSync(join(tmpdir(), 'lw-routes-'))
    mkdirSync(join(root, 'app/controllers'), { recursive: true })
    writeFileSync(join(root, 'app/controllers/users_controller.ts'), '')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ imports: { '#controllers/*': './app/controllers/*.js' } })
    )
    assert.equal(
      resolveAlias(root, '#controllers/users_controller'),
      'app/controllers/users_controller.ts'
    )
    assert.isNull(resolveAlias(root, '#controllers/missing'))
    assert.isNull(resolveAlias(root, './x.js'))
  })
})

test.group('Devtools access', () => {
  const ctx = (ip: string, token?: string) =>
    ({
      request: {
        ip: () => ip,
        header: (name: string) => (name === 'x-livewire-devtools-token' ? token : undefined),
      },
    }) as any

  test('allows this machine, or another one with the token', ({ assert }) => {
    const printed: string[] = []
    const allowed = createAccessCheck('secret', (text) => printed.push(text))
    assert.isTrue(allowed(ctx('127.0.0.1')))
    assert.isTrue(allowed(ctx('::1')))
    assert.isFalse(allowed(ctx('192.168.0.9')))
    assert.isFalse(allowed(ctx('192.168.0.9', 'wrong')))
    assert.isTrue(allowed(ctx('192.168.0.9', 'secret')))
    assert.lengthOf(printed, 1)
    assert.include(printed[0], 'secret')
  })

  test('devtoolsPanel() is null when the panel is off', async ({ assert }) => {
    const app: any = { container: { hasBinding: () => false } }
    assert.isNull(await devtoolsPanel(app))
    const panel = new DevtoolsPanel()
    const on: any = { container: { hasBinding: () => true, make: async () => panel } }
    assert.strictEqual(await devtoolsPanel(on), panel)
  })
})

test.group('Devtools command output', () => {
  test('drops color codes', ({ assert }) => {
    assert.equal(
      stripAnsi(
        '\u001b[90m"sqlite" \u001b[39mCompany \u001b[32mSELECT\u001b[0m * \u001b[1m\u001b[36mIN\u001b[0m'
      ),
      '"sqlite" Company SELECT * IN'
    )
  })
})
