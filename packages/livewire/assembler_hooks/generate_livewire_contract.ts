import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { generateLivewireContract } from '../src/codegen/generate.js'
import { defineConfig, type PartialConfig } from '../src/define_config.js'

export default async function generateLivewireContractHook(parent: { cwd: URL }) {
  const config = await resolveLivewireConfig(parent.cwd)

  await generateLivewireContract({
    appRoot: parent.cwd,
    classNamespace: config.class_namespace,
    viewNamespace: config.view_namespace,
    routesFile: fileURLToPath(new URL('./start/routes.ts', parent.cwd)),
  })
}

async function resolveLivewireConfig(appRoot: URL) {
  const configFile = new URL('./config/livewire.ts', appRoot)
  const consumerConfig = existsSync(configFile) ? await import(configFile.href) : undefined

  return defineConfig((consumerConfig?.default ?? {}) as PartialConfig)
}
