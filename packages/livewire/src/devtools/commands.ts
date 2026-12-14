import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { DevtoolsPanel } from './panel.js'

export interface CommandRun {
  id: string
  name: string
  argv: string[]
  startedAt: string
  endedAt: string | null
  exitCode: number | null
  output: string
}

const MAX_OUTPUT = 200_000
const KEEP = 5

/**
 * Runs the commands the panel asks for, one at a time, as `node ace …` in a
 * child process of the dev server, and streams their output to open panels
 * (`command:output`, then `command:exit`).
 */
/** Color codes: some loggers print them whatever NO_COLOR says, and the panel shows plain text. */
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -\/]*[@-~]|\u001b\][^\u0007]*\u0007/g
export const stripAnsi = (text: string) => text.replace(ANSI, '')

export class CommandRunner {
  #runs: CommandRun[] = []
  #child?: ChildProcess
  #exitListeners = new Set<(run: CommandRun) => void>()

  constructor(
    private appRoot: string,
    private panel: DevtoolsPanel,
    private enabled = true,
    private spawnProcess: typeof spawn = spawn
  ) {}

  get running(): CommandRun | undefined {
    return this.#child ? this.#runs[0] : undefined
  }

  runs(): CommandRun[] {
    return this.#runs
  }

  /** Called with each run when it ends. */
  onExit(listener: (run: CommandRun) => void) {
    this.#exitListeners.add(listener)
    return () => this.#exitListeners.delete(listener)
  }

  /** Starts `node ace <argv>`; returns the run, or why it did not start. */
  start(argv: string[]): CommandRun | string {
    if (!this.enabled) return 'Commands are turned off (devtools.commands)'
    if (this.#child) return `${this.#runs[0].name} is still running`
    const ace = join(this.appRoot, 'ace.js')
    if (!existsSync(ace)) return 'No ace.js at the app root'

    const run: CommandRun = {
      id: randomUUID(),
      name: argv[0],
      argv,
      startedAt: new Date().toISOString(),
      endedAt: null,
      exitCode: null,
      output: '',
    }
    this.#runs.unshift(run)
    this.#runs.length = Math.min(this.#runs.length, KEEP)

    const child = this.spawnProcess(process.execPath, [ace, ...argv], {
      cwd: this.appRoot,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.#child = child
    this.panel.broadcast('command:start', { id: run.id, name: run.name, argv })

    const write = (chunk: Buffer | string) => {
      const text = stripAnsi(String(chunk))
      if (run.output.length < MAX_OUTPUT)
        run.output += text.slice(0, MAX_OUTPUT - run.output.length)
      this.panel.broadcast('command:output', { id: run.id, text })
    }
    child.stdout?.on('data', write)
    child.stderr?.on('data', write)

    const finish = (code: number | null) => {
      if (run.endedAt) return
      run.endedAt = new Date().toISOString()
      run.exitCode = code ?? 1
      this.#child = undefined
      this.panel.broadcast('command:exit', { id: run.id, exitCode: run.exitCode })
      for (const listener of this.#exitListeners) {
        try {
          listener(run)
        } catch {}
      }
    }
    child.on('error', (error) => {
      write(`\n${error.message}\n`)
      finish(1)
    })
    child.on('close', (code) => finish(code))
    return run
  }

  /** Stops the running command, if any. */
  stop() {
    this.#child?.kill('SIGTERM')
  }
}
