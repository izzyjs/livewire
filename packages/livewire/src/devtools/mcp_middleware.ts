import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { mcpState } from './mcp.js'

/**
 * Serves `/__livewire/mcp` before the router, so the app's router middleware (CSRF in
 * particular, which an agent cannot pass) never sees it. Registered only while the
 * devtools are on; every other request goes straight on.
 */
export default class LivewireMcpMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const server = mcpState.server
    if (!server || ctx.request.url() !== mcpState.path) return next()
    await server.handle(ctx)
  }
}
