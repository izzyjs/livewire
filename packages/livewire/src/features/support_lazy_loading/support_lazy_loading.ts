import { callWithDependencies } from '../../utils/invoke.js'
import { Secret } from '@adonisjs/core/helpers'
import { errors } from '@adonisjs/core/http'
import string from '@adonisjs/core/helpers/string'
import { Checksum } from '../../checksum.js'
import ComponentHook from '../../component_hook.js'
import { store } from '../../store.js'
import Lazy from './lazy.js'
import Defer from './defer.js'
import { base64 } from '../../utils/encoding.js'

// Session data, not the session id: it survives `session.regenerate()` (login)
const SESSION_KEY = 'livewire.lazy_key'
const LAZY_TOKEN_VERSION = 1

function isPlainObject(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function getActiveSession(ctx: any) {
  const session = ctx?.session
  if (!session) return null
  if ('initiated' in session && !session.initiated) return null
  return session
}

export class SupportLazyLoading extends ComponentHook {
  static disableWhileTesting = false

  static disableForTesting() {
    SupportLazyLoading.disableWhileTesting = true
  }

  async mount(params) {
    const args = params ?? {}

    let shouldBeLazy = false
    let isDeferred = false
    let isolate = true

    // Check for lazy param variations
    if (args['lazy'] && args['lazy'] !== false) shouldBeLazy = true
    if (args['lazy.bundle']) shouldBeLazy = true
    if (args['defer']) shouldBeLazy = true
    if (args['defer.bundle']) shouldBeLazy = true

    // Check for deferred mode
    if (args['lazy'] === 'on-load') isDeferred = true
    if (args['lazy.bundle'] === 'on-load') isDeferred = true
    if (args['defer']) isDeferred = true
    if (args['defer.bundle']) isDeferred = true

    // Check for bundle mode (non-isolated)
    if (args['lazy.bundle']) isolate = false
    if (args['defer.bundle']) isolate = false

    // Check for decorators
    const lazyDecorator = this.component
      .getDecorators()
      .find((decorator) => decorator instanceof Lazy) as Lazy | undefined

    const deferDecorator = this.component
      .getDecorators()
      .find((decorator) => decorator instanceof Defer) as Defer | undefined

    // Apply decorators only if the corresponding param is not explicitly false
    const lazyDisabled = args.hasOwnProperty('lazy') && args['lazy'] === false
    const deferDisabled = args.hasOwnProperty('defer') && args['defer'] === false

    if (lazyDecorator && !lazyDisabled) shouldBeLazy = true
    if (deferDecorator && !deferDisabled) {
      shouldBeLazy = true
      isDeferred = true
    }

    // If disabled during testing, return early
    if (SupportLazyLoading.disableWhileTesting) return

    // If no lazy loading is included at all, return
    if (!shouldBeLazy) return

    // Apply decorator settings for isolate/bundle
    if (lazyDecorator) {
      if (lazyDecorator.bundle !== undefined) isolate = !lazyDecorator.bundle
      if (lazyDecorator.isolate !== undefined) isolate = lazyDecorator.isolate
    }

    if (deferDecorator) {
      if (deferDecorator.bundle !== undefined) isolate = !deferDecorator.bundle
      if (deferDecorator.isolate !== undefined) isolate = deferDecorator.isolate
    }

    this.component.skipMount()

    store(this.component).set('isLazyLoadMounting', true)
    store(this.component).set('isLazyIsolated', isolate)
    store(this.component).set('isDeferred', isDeferred)

    this.component.skipRender(await this.generatePlaceholderHtml(params, isDeferred))
  }

  async hydrate(memo) {
    // Check if lazyLoaded is not set in memo
    if (!('lazyLoaded' in memo)) return
    if (memo['lazyLoaded'] === true) {
      store(this.component).set('isAlreadyLazyLoaded', true)
      return
    }
    if (memo['lazyLoaded'] !== false) return

    this.component.skipHydrate()

    store(this.component).set('isLazyLoadHydrating', true)
  }

  async dehydrate(context) {
    const state = store(this.component)
    if (state.get('isLazyLoadMounting') === true) {
      context.addMemo('lazyLoaded', false)
      context.addMemo('lazyIsolated', state.get('isLazyIsolated'))
    } else if (
      state.get('isLazyLoaded') === true ||
      state.get('isAlreadyLazyLoaded') === true ||
      state.get('isLazyLoadHydrating') === true
    ) {
      context.addMemo('lazyLoaded', true)
    }
  }

  async generatePlaceholderHtml(params, isDeferred = false) {
    const Livewire = await this.app.container.make('livewire')
    let placeholder = await this.getPlaceholderHtml(params)

    // Filter out lazy/defer params from mount params
    const mountParams = this.filterLazyParams(params)

    // Binds the token to the session it was issued to without exposing the
    // session key in HTML or dirtying an already-initialized session.
    const session = getActiveSession(this.component.ctx)
    let sessionKey: string | undefined
    if (session) {
      const existingKey = session.get(SESSION_KEY)
      if (typeof existingKey === 'string' && existingKey.length > 0) {
        sessionKey = existingKey
      } else {
        sessionKey = string.generateRandom(32)
        session.put(SESSION_KEY, sessionKey)
      }
    }

    // Domain-separated token payload (not a ComponentSnapshot), so it can
    // never be replayed as a component snapshot on POST /livewire/update and
    // never pollutes the placeholder's own wire:snapshot.
    const tokenPayload: Record<string, any> = {
      __lazyLoadToken: LAZY_TOKEN_VERSION,
      id: this.component.getId(),
      name: this.component.getName(),
      forMount: mountParams,
      sessionBound: sessionKey !== undefined,
    }

    let checksumService = Livewire?.checksum
    if (!checksumService) {
      const appKey = this.app.config.get<string | Secret<string>>('app.appKey', 'appKey')
      checksumService = new Checksum(appKey instanceof Secret ? appKey.release() : appKey)
    }

    const checksum = checksumService.generate(
      sessionKey !== undefined ? { ...tokenPayload, __sessionKey: sessionKey } : tokenPayload
    )
    const encoded = base64.encode(JSON.stringify({ ...tokenPayload, checksum }))

    // Use x-init for deferred loading, x-intersect for lazy loading
    const directive = isDeferred ? 'x-init' : 'x-intersect'

    return Livewire.insertAttributesIntoHtmlRoot(placeholder, {
      [directive]: `$wire.__lazyLoad('${encoded}')`,
    })
  }

  filterLazyParams(params) {
    const filtered = { ...params }
    delete filtered['lazy']
    delete filtered['lazy.bundle']
    delete filtered['defer']
    delete filtered['defer.bundle']
    return filtered
  }

  async getPlaceholderHtml(params) {
    // 1. Check if component has a placeholder() method
    if (this.component['placeholder']) {
      // Output that already went through Edge is not compiled again (see
      // `renderTemplate`): only template source returned as-is is.
      const before = this.component.__edgeRenders()
      const output = await this.component['placeholder'](params)
      if (this.component.__edgeRenders() !== before) return output
      return await this.component.view.renderRaw(output)
    }

    // 2. Check for global componentPlaceholder config
    const componentPlaceholder = this.app.config.get<string | null>('livewire.componentPlaceholder')
    if (componentPlaceholder) {
      return await this.component.view.render(componentPlaceholder, params)
    }

    // 3. Fallback to empty div
    return '<div></div>'
  }

  async call(method, params, returnEarly) {
    if (method !== '__lazyLoad') return

    const state = store(this.component)
    // PHP parity: duplicate __lazyLoad on an already-loaded lazy component
    // (rapid scroll / repeated call in the same request) is an idempotent no-op.
    if (state.get('isLazyLoaded') === true || state.get('isAlreadyLazyLoaded') === true) {
      return returnEarly()
    }

    // Refuse __lazyLoad on non-lazy components rather than mounting or ignoring.
    if (state.get('isLazyLoadHydrating') !== true) {
      throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
    }

    const encoded = Array.isArray(params) ? params[0] : undefined
    const mountParams = state.has('verifiedLazyMountParams')
      ? state.get('verifiedLazyMountParams')
      : await this.resurrectMountParams(encoded)

    state.set('isLazyLoaded', true)
    await this.callMountLifecycleMethod(mountParams)

    returnEarly()
  }

  /**
   * Verifies a `__lazyLoad` token without requiring the component instance to
   * be hydrated yet, so invalid/tampered/cross-session requests are refused
   * with 419 before any property hydration or `hydrate` feature hooks run.
   */
  static verifyToken(
    checksumService: Checksum,
    ctx: any,
    expected: { id: string; name: string },
    encoded: unknown
  ): Record<string, any> {
    if (typeof encoded !== 'string' || encoded.length === 0) {
      throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
    }

    const session = getActiveSession(ctx)

    try {
      const token = JSON.parse(base64.decode(encoded))
      if (
        !isPlainObject(token) ||
        token.__lazyLoadToken !== LAZY_TOKEN_VERSION ||
        '__sessionKey' in token ||
        typeof token.sessionBound !== 'boolean'
      ) {
        throw new Error('Invalid lazy load token structure')
      }

      if (token.sessionBound) {
        const sessionKey = session?.get(SESSION_KEY)
        if (typeof sessionKey !== 'string' || sessionKey.length === 0) {
          throw new Error('Missing session key')
        }
        checksumService.verify({ ...token, __sessionKey: sessionKey })
      } else {
        if (session) {
          throw new Error('Unbound lazy load token used with active session')
        }
        checksumService.verify({ ...token })
      }

      const { id, name, forMount: mountParams } = token
      if (id === expected.id && name === expected.name && isPlainObject(mountParams)) {
        return mountParams
      }
    } catch {
      // Malformed or tampered token: refused below like any other
    }

    throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
  }

  /**
   * The token comes back from the browser: it must be signed by us and issued
   * to this very component (and session). Refused with a 419, so the client
   * offers a page reload.
   */
  async resurrectMountParams(encoded: unknown) {
    const Livewire = await this.app.container.make('livewire')
    return SupportLazyLoading.verifyToken(
      Livewire.checksum,
      this.component.ctx,
      { id: this.component.getId(), name: this.component.getName() },
      encoded
    )
  }

  async callMountLifecycleMethod(params) {
    const component = this.component

    if (typeof component['mount'] === 'function') {
      const resolvedParams = [params]

      const isResourceModel = (value: any) => {
        if (!value) return false
        return (
          typeof value['findForRequest'] === 'function' ||
          typeof value['findOrFail'] === 'function' ||
          typeof value['findRelatedForRequest'] === 'function'
        )
      }

      if (component['bindings'] && component['bindings']['mount']) {
        for (let index = 1; index < component['bindings']['mount'].length; index++) {
          const binding = component['bindings']['mount'][index]

          if (isResourceModel(binding.type)) {
            resolvedParams.push(await binding.type.findOrFail(params[binding.name]))
          } else {
            resolvedParams.push(params[binding.name])
          }
        }
      }

      // @ts-ignore
      await callWithDependencies(component, 'mount', resolvedParams)
    } else {
      // If no mount method, assign params directly to properties
      for (const paramKey in params) {
        if (paramKey in component) {
          component[paramKey] = params[paramKey]
        }
      }
    }
  }
}
