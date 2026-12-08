import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from '@japa/runner'

const packagePath = fileURLToPath(new URL('..', import.meta.url))

function runPackageScript(script: string) {
  return new Promise<{ exitCode: number | null; stderr: string }>((resolve, reject) => {
    const command = spawn('pnpm', ['run', script], {
      cwd: packagePath,
      env: process.env,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let stderr = ''

    command.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    command.on('error', reject)
    command.on('close', (exitCode) => resolve({ exitCode, stderr }))
  })
}

test('source typecheck has no implicit receiver or global redeclaration diagnostics', async ({
  assert,
}) => {
  const build = await runPackageScript('build')
  assert.equal(build.exitCode, 0, build.stderr)

  const result = await runPackageScript('typecheck')
  assert.equal(result.exitCode, 0, result.stderr)
  assert.notInclude(result.stderr, "'this' implicitly has type 'any'")
  assert.notInclude(result.stderr, "Cannot redeclare block-scoped variable '$wire'")
  assert.notInclude(result.stderr, "Cannot redeclare block-scoped variable '$js'")
}).timeout(180_000)
