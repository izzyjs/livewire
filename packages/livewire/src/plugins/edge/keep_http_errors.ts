import { Template } from 'edge.js'
import { getLivewireContext } from '../../store.js'

/**
 * Edge rethrows whatever a template throws as a new error with the message
 * only, so a 403 or 404 would answer 500. While a component renders, client
 * errors leave the template as they are; anything else keeps Edge's wrapper,
 * which points at the template line.
 */
const kept = new WeakSet<object>()

const isClientError = (error: any): error is Error =>
  typeof error?.status === 'number' && error.status >= 400 && error.status < 500

/** Lets the error also pass through templates outside the component (the page embedding it) */
export function keepHttpError(error: unknown) {
  if (isClientError(error)) kept.add(error)
  return error
}

let installed = false

export function installHttpErrorPassthrough() {
  if (installed) return
  installed = true

  const prototype = Template.prototype as unknown as {
    reThrow(error: unknown, filename: string, lineNumber: number): void
  }
  const reThrow = prototype.reThrow

  prototype.reThrow = function (error, filename, lineNumber) {
    if (isClientError(error) && (kept.has(error) || getLivewireContext())) {
      throw keepHttpError(error)
    }
    return reThrow.call(this, error, filename, lineNumber)
  }
}
