/*
 * Extending the browser panel from another package: register tabs, server
 * functions, Overview cards and commands. See docs/guides/devtools.md.
 */
import type { ApplicationService } from '@adonisjs/core/types'
import type { DevtoolsPanel } from './panel.js'

export {
  DevtoolsPanel,
  type DevtoolsTab,
  type DevtoolsTabInfo,
  type DevtoolsCommand,
  type DevtoolsCommandArg,
  type OverviewSection,
  type OverviewItem,
  type OverviewAction,
  type RpcHandler,
} from './panel.js'

/**
 * The panel registry when the devtools panel is on (development), else null.
 * Call it from a provider's `ready()`.
 */
export async function devtoolsPanel(app: ApplicationService): Promise<DevtoolsPanel | null> {
  if (!app.container.hasBinding('livewire.devtools.panel' as any)) return null
  return (await app.container.make('livewire.devtools.panel' as any)) as DevtoolsPanel
}
