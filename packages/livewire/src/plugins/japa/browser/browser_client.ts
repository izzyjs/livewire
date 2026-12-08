import type { Decorator } from '@japa/browser-client/types'

type BrowserClientModule = {
  decoratorsCollection: { register(decorator: Decorator): unknown }
}

export async function loadBrowserClient(
  importer: () => Promise<BrowserClientModule> = () => import('@japa/browser-client')
): Promise<BrowserClientModule> {
  try {
    return await importer()
  } catch (cause) {
    const details = cause instanceof Error ? cause.message : String(cause)
    throw new Error(
      `Unable to load optional @japa/browser-client. Install @japa/browser-client before using livewireBrowser(): ${details}`,
      { cause }
    )
  }
}
