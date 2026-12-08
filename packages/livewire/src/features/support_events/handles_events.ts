import { type BaseComponent } from '../../base_component.js'
import { store } from '../../store.js'
import { type Constructor } from '../../types.js'

export class DispatchedEvent {
  constructor(
    public component: BaseComponent,
    public name: string,
    public params?: any,
    public to?: string,
    public self?: boolean
  ) {}

  async toTransmit(channel: string): Promise<this> {
    try {
      const app = (this.component as any).app
      let transmitService: any

      if (app && app.container) {
        try {
          transmitService = app.container.make('transmit')
          if (transmitService && typeof transmitService.then === 'function') {
            transmitService = await transmitService
          }
        } catch {}

        if (!transmitService && typeof app.container.use === 'function') {
          try {
            transmitService = app.container.use('transmit')
            if (transmitService && typeof transmitService.then === 'function') {
              transmitService = await transmitService
            }
          } catch {}
        }
      }

      if (transmitService && typeof transmitService.broadcast === 'function') {
        transmitService.broadcast(channel, {
          event: this.name,
          payload: this.params,
        })
      } else if (process.env.NODE_ENV === 'development') {
        console.warn(
          `[adonisjs-livewire] Transmit service (@adonisjs/transmit) not found in IoC container. Broadcast to channel "${channel}" skipped.`
        )
      }
    } catch {
      // Graceful fallback
    }

    store(this.component).push('transmitted', {
      name: this.name,
      params: this.params,
      channel,
    })

    return this
  }
}

export function HandlesEvents<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    getListeners(): { [key: string]: string } {
      return {}
    }

    dispatch(name: string, params?: any, to?: string, self?: boolean): DispatchedEvent {
      store(this).push('dispatched', {
        name,
        params,
        to,
        self,
      })

      return new DispatchedEvent(this, name, params, to, self)
    }
  }
}
