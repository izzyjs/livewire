declare module '@adonisjs/core/types/http' {
  export type LookupList = { GET: Record<string, unknown> }
  export type RoutesList = LookupList
  export type GetRoutesForMethod<List extends LookupList, Method extends keyof List> = List[Method]
  export type RouteBuilderArguments<Identifier extends string, Route, Options> = [
    identifier: Identifier,
    ...args: unknown[],
  ]
  export type URLOptions = Record<string, unknown>
}

declare module '@japa/browser-client/types' {
  export type VisitOptions = Record<string, unknown>
  export type Decorator = {
    page?: (page: import('playwright').Page, context: unknown, config: unknown) => void
  }
}

declare module '@japa/runner/core' {
  export interface TestContext {}
}

declare module '@japa/runner/types' {
  export type PluginFn = (japa: unknown) => void | Promise<void>
}

declare module '@japa/browser-client' {
  export const decoratorsCollection: {
    register(decorator: import('@japa/browser-client/types').Decorator): unknown
  }
}
