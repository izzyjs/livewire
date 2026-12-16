import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from '@japa/runner'
import { isLucidAvailable, ModelSynth } from '../src/synthesizers/model.js'

const packagePath = fileURLToPath(new URL('..', import.meta.url))

/**
 * Runs `script` in a fresh Node process where `@adonisjs/lucid` cannot be
 * resolved, as in an app that never installed it.
 */
function runWithoutLucid(dir: string, script: string) {
  const hooks = join(dir, 'hooks.mjs')
  writeFileSync(
    hooks,
    `export async function resolve(specifier, context, next) {
      if (specifier === '@adonisjs/lucid' || specifier.startsWith('@adonisjs/lucid/')) {
        const error = new Error('Cannot find package ' + specifier)
        error.code = 'ERR_MODULE_NOT_FOUND'
        throw error
      }
      return next(specifier, context)
    }`
  )
  const register = join(dir, 'register.mjs')
  writeFileSync(
    register,
    `import { register } from 'node:module'\nregister(${JSON.stringify(pathToFileURL(hooks).href)})`
  )
  const entry = join(dir, 'entry.mjs')
  writeFileSync(entry, script)

  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(
      process.execPath,
      ['--import', register, '--import', '@poppinss/ts-exec', entry],
      { cwd: packagePath }
    )
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('close', (code) => resolve({ code, stdout, stderr }))
  })
}

test.group('without @adonisjs/lucid', () => {
  test('Lucid is detected when it is installed', ({ assert }) => {
    assert.isTrue(isLucidAvailable())
    assert.isFalse(ModelSynth.match({ id: 1 }))
  })

  test('the package, its provider and decorators load without Lucid', async ({
    assert,
    cleanup,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'lw-no-lucid-'))
    cleanup(() => rmSync(dir, { recursive: true, force: true }))
    const src = (path: string) => JSON.stringify(pathToFileURL(join(packagePath, path)).href)

    const { code, stdout, stderr } = await runWithoutLucid(
      dir,
      `
      let lucidResolves = true
      try { await import('@adonisjs/lucid/orm') } catch { lucidResolves = false }
      await import(${src('index.ts')})
      await import(${src('providers/livewire_provider.ts')})
      await import(${src('src/decorators/index.ts')})
      const { isLucidAvailable, ModelSynth } = await import(${src('src/synthesizers/model.ts')})
      console.log(JSON.stringify({
        lucidResolves,
        available: isLucidAvailable(),
        matchesRow: ModelSynth.match({ id: 1 }),
      }))
      `
    )

    assert.equal(code, 0, stderr)
    assert.deepEqual(JSON.parse(stdout.trim().split('\n').pop()!), {
      lucidResolves: false,
      available: false,
      matchesRow: false,
    })
  }).timeout(60_000)
})
