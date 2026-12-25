/**
 * The messages of the request's i18n, when the app has `@adonisjs/i18n`, so
 * that component and form validation speak the same language as
 * `request.validateUsing`.
 */
export function validationOptions(ctx: any) {
  const messagesProvider = ctx?.i18n?.createMessagesProvider?.()
  return messagesProvider ? { messagesProvider } : {}
}

/**
 * Errors `validate()` and Form Objects already put in the error bag, under
 * names only they know (a form's prefix). The rest is recorded when an action
 * throws it.
 */
export const recordedValidationErrors = new WeakSet<object>()

/**
 * PHP parity: a `ValidationException` thrown anywhere in an action, by a
 * service for instance, reaches the error bag of the same render.
 */
export function recordThrownValidationErrors(component: any, error: any) {
  if (recordedValidationErrors.has(error) || !Array.isArray(error.messages)) return

  const bag: Record<string, string[]> = {}
  for (const { field, message } of error.messages) {
    bag[field] ??= []
    bag[field].push(message)
  }
  component.setErrorBag?.(bag)
}
