import { isDeepStrictEqual } from 'node:util'
import type { Locator, Page } from 'playwright'

const defaultTimeout = 5_000

type BrowserWire = {
  $call(method: string, ...args: unknown[]): Promise<unknown>
  $set(property: string, value: unknown): Promise<unknown>
  $dispatch(event: string, payload: unknown): unknown
  $refresh(): Promise<unknown>
  $get(property: string): unknown
  $errors: { messages(): Record<string, unknown> }
  $on(event: string, callback: (payload: unknown) => void): (() => void) | void
}

type BrowserComponent = { id: string }

declare const window: {
  Livewire?: {
    find(id: string): BrowserWire | undefined
    hook(
      name: 'commit',
      callback: (commit: {
        component: BrowserComponent
        succeed(callback: () => void): void
      }) => void
    ): () => void
  }
}

type Action = 'call' | 'set' | 'dispatch' | 'refresh'

export async function performAction(
  page: Page,
  id: string,
  action: Action,
  args: unknown[]
): Promise<unknown> {
  try {
    return await page.evaluate(
      async ({ id: targetId, action: targetAction, args: targetArgs, timeout: timeoutMs }) => {
        const wire = window.Livewire?.find(targetId)
        if (!wire) throw new Error(`Unable to find Livewire component with id ${targetId}`)

        return new Promise<unknown>((resolve, reject) => {
          let settled = false
          let actionFinished = false
          let commitFinished = false
          let actionResult: unknown
          let timer: ReturnType<typeof setTimeout> | undefined
          let unhook: (() => void) | undefined

          const cleanup = () => {
            if (timer !== undefined) clearTimeout(timer)
            unhook?.()
          }
          const finish = (callback: () => void) => {
            if (settled) return
            settled = true
            cleanup()
            callback()
          }
          const resolveWhenFinished = () => {
            if (actionFinished && commitFinished) finish(() => resolve(actionResult))
          }

          unhook = window.Livewire!.hook(
            'commit',
            ({ component: committingComponent, succeed }) => {
              if (committingComponent.id !== targetId) return
              succeed(() => {
                commitFinished = true
                resolveWhenFinished()
              })
            }
          )
          timer = setTimeout(
            () =>
              finish(() =>
                reject(new Error(`Timed out waiting for Livewire component ${targetId} commit`))
              ),
            timeoutMs
          )

          Promise.resolve()
            .then(() => {
              switch (targetAction) {
                case 'call':
                  return wire.$call(targetArgs[0] as string, ...targetArgs.slice(1))
                case 'set':
                  return wire.$set(targetArgs[0] as string, targetArgs[1])
                case 'dispatch':
                  return wire.$dispatch(targetArgs[0] as string, targetArgs[1])
                case 'refresh':
                  return wire.$refresh()
              }
            })
            .then((result) => {
              actionFinished = true
              actionResult = result
              resolveWhenFinished()
            })
            .catch((error) => finish(() => reject(error)))
        })
      },
      { id, action, args, timeout: defaultTimeout }
    )
  } catch (cause) {
    const target = `[wire:id=${JSON.stringify(id)}]`
    const subject = action === 'refresh' ? 'refresh()' : `${action}(${JSON.stringify(args[0])})`
    const details = cause instanceof Error ? cause.message : String(cause)
    throw new Error(`Livewire action ${subject} failed for ${target}: ${details}`, { cause })
  }
}

export async function getComponentState(
  page: Page,
  id: string,
  property: string
): Promise<unknown> {
  return page.evaluate(
    ({ id: targetId, property: targetProperty }) => {
      const wire = window.Livewire?.find(targetId)
      if (!wire) throw new Error(`Unable to find Livewire component with id ${targetId}`)
      return wire.$get(targetProperty)
    },
    { id, property }
  )
}

export async function getComponentErrors(page: Page, id: string): Promise<Record<string, unknown>> {
  return page.evaluate(
    ({ id: targetId }) => {
      const wire = window.Livewire?.find(targetId)
      if (!wire) throw new Error(`Unable to find Livewire component with id ${targetId}`)
      return wire.$errors.messages()
    },
    { id }
  )
}

export async function waitForDispatchedEvent(
  page: Page,
  id: string,
  event: string,
  expectedPayload: unknown
): Promise<void> {
  await page.evaluate(
    async ({
      id: targetId,
      event: targetEvent,
      expectedPayload: targetExpectedPayload,
      timeout: timeoutMs,
    }) => {
      const wire = window.Livewire?.find(targetId)
      if (!wire) throw new Error(`Unable to find Livewire component with id ${targetId}`)

      await new Promise<void>((resolve, reject) => {
        const isDeepEqual = (actual: unknown, expected: unknown): boolean => {
          if (Object.is(actual, expected)) return true
          if (
            actual === null ||
            expected === null ||
            typeof actual !== 'object' ||
            typeof expected !== 'object'
          ) {
            return false
          }
          if (Array.isArray(actual) !== Array.isArray(expected)) return false

          const actualRecord = actual as Record<string, unknown>
          const expectedRecord = expected as Record<string, unknown>
          const actualKeys = Object.keys(actualRecord)
          const expectedKeys = Object.keys(expectedRecord)
          return (
            actualKeys.length === expectedKeys.length &&
            actualKeys.every(
              (key) =>
                Object.prototype.hasOwnProperty.call(expectedRecord, key) &&
                isDeepEqual(actualRecord[key], expectedRecord[key])
            )
          )
        }
        let settled = false
        let timer: ReturnType<typeof setTimeout> | undefined
        let removeListener: (() => void) | undefined
        const cleanup = () => {
          if (timer !== undefined) clearTimeout(timer)
          removeListener?.()
        }
        const finish = (callback: () => void) => {
          if (settled) return
          settled = true
          cleanup()
          callback()
        }

        const result = wire.$on(targetEvent, (payload) => {
          if (targetExpectedPayload === undefined || isDeepEqual(payload, targetExpectedPayload)) {
            finish(resolve)
          }
        })
        if (typeof result === 'function') removeListener = result
        timer = setTimeout(
          () =>
            finish(() => reject(new Error(`Timed out waiting for Livewire event ${targetEvent}`))),
          timeoutMs
        )
      })
    },
    { id, event, expectedPayload, timeout: defaultTimeout }
  )
}

export function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (!isDeepStrictEqual(actual, expected)) throw new Error(message)
}

export function assertNotEqual(actual: unknown, expected: unknown, message: string): void {
  if (isDeepStrictEqual(actual, expected)) throw new Error(message)
}

export async function assertSee(root: Locator, value: string): Promise<void> {
  if ((await root.getByText(value).count()) === 0) {
    throw new Error(`Component root does not contain "${value}"`)
  }
}

export async function assertDontSee(root: Locator, value: string): Promise<void> {
  if ((await root.getByText(value).count()) !== 0) {
    throw new Error(`Component root should not contain "${value}"`)
  }
}

export function assertHasError(errors: Record<string, unknown>, key?: string): void {
  if (key === undefined && Object.keys(errors).length === 0) {
    throw new Error('Component has no validation errors')
  }
  if (key !== undefined && !(key in errors)) {
    throw new Error(`Component has no validation error for "${key}"`)
  }
}

export function assertNoErrors(errors: Record<string, unknown>): void {
  if (Object.keys(errors).length !== 0) throw new Error('Component has validation errors')
}

export async function isLoading(root: Locator): Promise<boolean> {
  if ((await root.getAttribute('wire:loading')) !== null && (await root.isVisible())) return true

  const indicators = root.locator('[wire\\:loading]')
  for (let index = 0; index < (await indicators.count()); index++) {
    if (await indicators.nth(index).isVisible()) return true
  }
  return false
}
