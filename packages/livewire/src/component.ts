import type { HttpContext } from '@adonisjs/core/http'
import { BaseComponent } from './base_component.js'
import { HandlesJsEvaluation } from './features/support_js_evaluation/handles_js_evaluation.js'
import { HandlesDecorators } from './features/support_decorators/handles_decorators.js'
import { HandlesRedirects } from './features/support_redirects/handles_redirects.js'
import { HandlesDownloads } from './features/support_downloads/handles_downloads.js'
import { HandlesEvents } from './features/support_events/handles_events.js'
import { HandlesValidation } from './features/support_validation/handles_validation.js'
import { HandlesSlots } from './features/support_slots/handles_slots.js'
import { HandlesHtmlAttributeForwarding } from './features/support_html_attribute_forwarding/handles_html_attribute_forwarding.js'
import { HandlesStream } from './features/support_stream/handles_stream.js'
import { HandlesState } from './features/support_state/handles_state.js'
import { HandlesComputed } from './features/support_computed/handles_computed.js'
import type { ApplicationService, HttpRouterService } from '@adonisjs/core/types'
import { compose } from '@poppinss/utils'
import { type InferValidationReturnType } from './features/support_validation/types.js'

interface ComponentOptions {
  ctx: HttpContext
  app: ApplicationService
  router: HttpRouterService
  id: string
  name: string
}

const ComponentBase = compose(
  BaseComponent,
  HandlesEvents,
  HandlesRedirects,
  HandlesDownloads,
  HandlesDecorators,
  HandlesJsEvaluation,
  HandlesValidation,
  HandlesSlots,
  HandlesHtmlAttributeForwarding,
  HandlesStream
)

const ComponentWithState = compose(ComponentBase, HandlesState, HandlesComputed)

export class Component extends ComponentWithState {
  constructor({ ctx, app, router, id, name }: ComponentOptions) {
    super()

    // Use setters instead of direct property assignment
    this.__id = id
    this.__name = name
    this.app = app
    this.ctx = ctx
    this.__setRouter(router)
  }

  override validate(data?: Record<string, any>): Promise<InferValidationReturnType<this>> {
    return super.validate(data)
  }
}
