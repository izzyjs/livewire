/// <reference types="@adonisjs/session/session_middleware" />

import { type BaseComponent } from '../../base_component.js'
import { type Config } from '../../define_config.js'
import { store } from '../../store.js'
import { type Constructor } from '../../types.js'

/** PHP parity: set (last wins), skipRender by default, redirectRoute/redirectIntended/redirectAction when router/session available */
export function HandlesRedirects<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    redirect(url: string, navigate: boolean = false) {
      store(this).set('redirect', url)

      if (navigate) store(this).set('redirectUsingNavigate', true)

      const livewireConfig = this.app.config.get<Config>('livewire', {})

      !livewireConfig.renderOnRedirect && this.skipRender()
    }

    redirectRoute(
      name: string,
      paramsOrNavigate?: Record<string, any> | boolean,
      navigate: boolean = false
    ) {
      let params: Record<string, any> | undefined
      let shouldNavigate = navigate

      if (typeof paramsOrNavigate === 'boolean') {
        shouldNavigate = paramsOrNavigate
        params = undefined
      } else {
        params = paramsOrNavigate
      }

      const router = this.__getRouter()
      if (!router.commited) router.commit()

      const url = router.makeUrl(name, params)

      this.redirect(url, shouldNavigate)
    }

    redirectAction(
      action: any,
      paramsOrNavigate?: Record<string, any> | any[] | boolean,
      navigate: boolean = false
    ) {
      let params: Record<string, any> | any[] | undefined
      let shouldNavigate = navigate

      if (typeof paramsOrNavigate === 'boolean') {
        shouldNavigate = paramsOrNavigate
        params = undefined
      } else {
        params = paramsOrNavigate
      }

      const router = this.__getRouter()
      if (!router.commited) router.commit()

      let resolvedIdentifier = action
      if (Array.isArray(action)) {
        const allRoutes = Object.values(router.toJSON()).flat() as any[]
        const matched = allRoutes.find((route: any) => {
          if (route.handler && typeof route.handler === 'object' && 'reference' in route.handler) {
            const ref = route.handler.reference
            if (Array.isArray(ref)) {
              return ref[0] === action[0] && (ref[1] ?? 'handle') === (action[1] ?? 'handle')
            }
          }
          return false
        })
        if (matched?.name || matched?.pattern) {
          resolvedIdentifier = matched.name || matched.pattern
        }
      }

      let builder = router.builder()
      if (params) {
        builder = builder.params(params as any)
      }
      const url = builder.make(resolvedIdentifier)

      this.redirect(url, shouldNavigate)
    }

    redirectIntended(defaultUrl: string = '/', navigate: boolean = false) {
      let url = defaultUrl

      if (this.ctx?.session) url = this.ctx.session.pull('url.intended', defaultUrl)

      this.redirect(url, navigate)
    }
  }
}
