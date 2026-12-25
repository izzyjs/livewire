/**
 * The messages of the request's i18n, when the app has `@adonisjs/i18n`, so
 * that component and form validation speak the same language as
 * `request.validateUsing`.
 */
export function validationOptions(ctx: any) {
  const messagesProvider = ctx?.i18n?.createMessagesProvider?.()
  return messagesProvider ? { messagesProvider } : {}
}
