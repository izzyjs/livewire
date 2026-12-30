/// <reference types="@adonisjs/session/session_middleware" />

import type { ApplicationService } from '@adonisjs/core/types'
import fs from 'node:fs'
import { errors, type Route } from '@adonisjs/core/http'
import { SupportLazyLoading } from '../src/features/support_lazy_loading/support_lazy_loading.js'
import edge, { type Edge } from 'edge.js'
import path, { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SupportDecorators } from '../src/features/support_decorators/support_decorators.js'
import { SupportEvents } from '../src/features/support_events/support_events.js'
import { SupportJsEvaluation } from '../src/features/support_js_evaluation/support_js_evaluation.js'
import { SupportRedirects } from '../src/features/support_redirects/support_redirects.js'
import { SupportDownloads } from '../src/features/support_downloads/support_downloads.js'
import { SupportScriptsAndAssets } from '../src/features/support_scripts_and_assets/support_scripts_and_assets.js'
import { SupportValidation } from '../src/features/support_validation/support_validation.js'
import { SupportAutoInjectedAssets } from '../src/features/support_auto_injected_assets/support_auto_injected_assets.js'
import { SupportFormObjects } from '../src/features/support_form_objects/support_form_objects.js'
import { SupportFileUploads } from '../src/features/support_file_uploads/support_file_uploads.js'
import { SupportNestingComponents } from '../src/features/support_nesting_components/support_nesting_components.js'
import { SupportReactiveProps } from '../src/features/support_reactive_props/support_reactive_props.js'
import { SupportSlots } from '../src/features/support_slots/support_slots.js'
import { SupportIslands } from '../src/features/support_islands/support_islands.js'
import { SupportHtmlAttributeForwarding } from '../src/features/support_html_attribute_forwarding/support_html_attribute_forwarding.js'
import { SupportTransition } from '../src/features/support_transition/support_transition.js'
import { SupportStyles } from '../src/features/support_styles/support_styles.js'
import { normalizeRuntimeComponentName } from '../src/codegen/component_name.js'

import { type Config, defaultConfig } from '../src/define_config.js'
import { getStreamWriter } from '../src/features/support_stream/stream_writer.js'
import { MiddlewareInterruptedException } from '../src/request_handler.js'
import type Livewire from '../src/livewire.js'
import { EventBus } from '../src/event_bus.js'
import { ModelSynth } from '../src/synthesizers/model.js'
import { FileUploadSynth } from '../src/synthesizers/file_upload.js'
import { ArraySynth } from '../src/synthesizers/array.js'
import { DateSynth } from '../src/synthesizers/date.js'
import { FormObjectSynth } from '../src/synthesizers/form_object.js'
import debug from '../src/debug.js'
import { type Constructor } from '../src/types.js'
import {
  encodeTmpFilename,
  decodeTmpFilename,
  assertValidTmpFilename,
} from '../src/features/support_file_uploads/tmp_filename.js'
import { PREVIEWABLE_MIME_TYPES } from '../src/features/support_file_uploads/temporary_uploaded_file.js'
import { createUploadDisk } from '../src/features/support_file_uploads/upload_disk.js'

const currentDirname = dirname(fileURLToPath(import.meta.url))

declare module '@adonisjs/core/http' {
  interface LivewireRoute<T extends Constructor<any> = any> extends Route<T> {
    /**
     * Enable lazy loading for full-page component (loads on viewport intersection via x-intersect)
     */
    lazy(options?: { isolate?: boolean }): this

    /**
     * Enable deferred loading for full-page component (loads on page init via x-init)
     */
    defer(options?: { isolate?: boolean }): this
  }

  interface Router {
    livewire: (
      pattern: string,
      component?: string | undefined,
      params?: object | Record<string, any> | undefined
    ) => LivewireRoute
  }
}

declare module '@adonisjs/core/http' {
  interface HttpContext {
    view: ReturnType<Edge['createRenderer']>
  }
}

declare module '@adonisjs/core/types' {
  export interface ContainerBindings {
    livewire: Livewire
  }
}

export default class LivewireProvider {
  constructor(protected app: ApplicationService) {}

  async boot() {
    debug('booting Livewire provider')
    let livewireJs = fs
      .readFileSync(`${currentDirname}/../assets/livewire.js`, 'utf-8')
      .replace('_token', '_csrf')
    let livewireStylesJs = fs.readFileSync(
      `${currentDirname}/../assets/livewire-styles.js`,
      'utf-8'
    )
    let livewireUpdatesJs = fs.readFileSync(
      `${currentDirname}/../assets/livewire-updates.js`,
      'utf-8'
    )
    let livewireTransmitJs = fs.readFileSync(
      `${currentDirname}/../assets/livewire-transmit.js`,
      'utf-8'
    )

    const app = await this.app.container.make('app')
    const router = await this.app.container.make('router')

    app.config.set('app.http.generateRequestId', true)
    app.config.set('app.http.useAsyncLocalStorage', true)

    const Livewire = await import('../src/livewire.js').then((m) => m.default)
    const { edgePluginLivewire } = await import('../src/plugins/edge/plugin.js')

    const config = this.app.config.get<Config>('livewire', defaultConfig)
    const livewire = new Livewire(app, router, config)

    this.app.container.singleton('livewire', () => {
      return livewire
    })

    const packageJsonPath = path.join(fileURLToPath(this.app.appRoot), 'package.json')

    const packageJson: { version: string } = await import(packageJsonPath, {
      with: { type: 'json' },
    })

    /**
     * Register the Livewire Edge.js plugin
     * This registers all tags (@livewire, @livewireStyles, @livewireScripts, @script, @assets)
     * and the processor for <livewire:.../> syntax
     */
    edge.use(edgePluginLivewire(this.app, livewire, packageJson.version))

    /**
     * Share the CSP nonce into Edge state so @livewireScripts / @livewireStyles
     * can add `nonce="..."` to the tags they emit. When `csp.nonce` is a
     * function, the function itself is shared (not its result) so each
     * @livewireScripts/@livewireStyles render calls it fresh — giving a
     * distinct nonce per response, as CSP nonces require. A static string
     * is shared as-is.
     */
    if (config.csp?.nonce) {
      edge.global('livewireCspNonce', config.csp.nonce)
    }

    /**
     * Development checks (Edge tags shown as text, ids that change on every
     * render, @each without wire:key), printed where the dev server runs.
     */
    const { installDevtools } = await import('../src/devtools/install.js')
    await installDevtools(this.app, config)
    const devtoolsOn = this.app.container.hasBinding('livewire.devtools' as any)
    const profiler = devtoolsOn
      ? ((await this.app.container.make('livewire.devtools.profiler' as any)) as {
          for(ctx: unknown): { id: string }
        })
      : null

    debug('Livewire provider booted successfully')

    router.get('/livewire.css', async ({ response }) => {
      response.type('text/css')
      response.header('Cache-Control', 'public, max-age=31536000')

      let progressBarColor = config.navigate.progressBarColor

      return `[wire\\:loading][wire\\:loading], [wire\\:loading\\.delay][wire\\:loading\\.delay], [wire\\:loading\\.inline-block][wire\\:loading\\.inline-block], [wire\\:loading\\.inline][wire\\:loading\\.inline], [wire\\:loading\\.block][wire\\:loading\\.block], [wire\\:loading\\.flex][wire\\:loading\\.flex], [wire\\:loading\\.table][wire\\:loading\\.table], [wire\\:loading\\.grid][wire\\:loading\\.grid], [wire\\:loading\\.inline-flex][wire\\:loading\\.inline-flex] {
    display: none;
}

[wire\\:loading\\.delay\\.none][wire\\:loading\\.delay\\.none], [wire\\:loading\\.delay\\.shortest][wire\\:loading\\.delay\\.shortest], [wire\\:loading\\.delay\\.shorter][wire\\:loading\\.delay\\.shorter], [wire\\:loading\\.delay\\.short][wire\\:loading\\.delay\\.short], [wire\\:loading\\.delay\\.default][wire\\:loading\\.delay\\.default], [wire\\:loading\\.delay\\.long][wire\\:loading\\.delay\\.long], [wire\\:loading\\.delay\\.longer][wire\\:loading\\.delay\\.longer], [wire\\:loading\\.delay\\.longest][wire\\:loading\\.delay\\.longest] {
    display: none;
}

[wire\\:offline][wire\\:offline] {
    display: none;
}

[wire\\:dirty]:not(textarea):not(input):not(select) {
    display: none;
}

:root {
    --livewire-progress-bar-color: ${progressBarColor};
}

[x-cloak], [wire\\:cloak] {
    display: none !important;
}`
    })

    router.get('/livewire.js', async ({ response }) => {
      response.type('text/javascript')
      response.header('Cache-Control', 'public, max-age=31536000')

      return livewireJs
    })

    router.get('/livewire-styles.js', async ({ response }) => {
      response.type('text/javascript')
      response.header('Cache-Control', 'public, max-age=31536000')

      return livewireStylesJs
    })

    router.get('/livewire-updates.js', async ({ response }) => {
      response.type('text/javascript')
      response.header('Cache-Control', 'public, max-age=31536000')

      return livewireUpdatesJs
    })

    router.get('/livewire-transmit.js', async ({ response }) => {
      response.type('text/javascript')
      response.header('Cache-Control', 'public, max-age=31536000')

      return livewireTransmitJs
    })

    router.livewire = (
      pattern: string,
      component?: string | undefined,
      params: any[] | Record<string, any> | undefined = {}
    ) => {
      let isLazy = false
      let isDeferred = false
      let isolate = true

      const route = router.get(pattern, async (ctx) => {
        const resolvedComponent = normalizeRuntimeComponentName(component || pattern)

        let parameters: Record<string, any> = {
          ...ctx.request.params(),
          ...(typeof params === 'object' && !Array.isArray(params) ? params : {}),
        }

        if (isLazy) {
          parameters['lazy'] = true
          if (!isolate) parameters['lazy.bundle'] = true
        } else if (isDeferred) {
          parameters['defer'] = true
          if (!isolate) parameters['defer.bundle'] = true
        }

        return await livewire.mount(ctx, resolvedComponent, parameters, {
          layout: { name: config.layout },
        })
      })

      ;(route as any).lazy = function (options?: { isolate?: boolean }) {
        isLazy = true
        isDeferred = false
        if (options?.isolate !== undefined) isolate = options.isolate
        return this
      }
      ;(route as any).defer = function (options?: { isolate?: boolean }) {
        isDeferred = true
        isLazy = false
        if (options?.isolate !== undefined) isolate = options.isolate
        return this
      }

      return route as any
    }

    router.post('/livewire/update', async (ctx) => {
      // `??`: an explicit `undefined` in the config must not disable the size limit
      const maxSize = config.limits?.maxSize ?? defaultConfig.limits.maxSize
      // Unlimited unless the app sets it
      const maxComponents = config.limits?.maxComponents ?? Infinity
      // Measured on the bytes received: content-length is absent on chunked requests.
      const payload = ctx.request.raw() ?? JSON.stringify(ctx.request.body()) ?? ''
      if (Buffer.byteLength(payload) > maxSize) {
        throw errors.E_HTTP_REQUEST_ABORTED.invoke('Payload too large', 413)
      }

      let components = ctx.request.input('components', [])
      if (!Array.isArray(components) || components.length > maxComponents) {
        throw errors.E_HTTP_REQUEST_ABORTED.invoke('Invalid components payload', 400)
      }
      debug('processing Livewire update request with %d components', components.length)

      let result: any = {
        components: [],
        assets: [],
      }
      let isRedirect = false
      // Server time per component, for the devtools Timeline (development only)
      const timings: string[] | null = devtoolsOn ? [] : null
      const started = performance.now()

      try {
        for (const component of components) {
          const componentStarted = performance.now()
          let snapshot: any
          try {
            snapshot = JSON.parse(component.snapshot)
          } catch (err: any) {
            const raw =
              typeof component.snapshot === 'string'
                ? component.snapshot
                : String(component.snapshot)
            const pos = err.message?.match(/position (\d+)/)?.[1]
            debug(
              'Livewire update: JSON.parse failed on component snapshot. Error: %s. Snapshot length: %d. Around position %s: %s',
              err.message,
              raw.length,
              pos,
              pos ? raw.slice(Math.max(0, Number(pos) - 60), Number(pos) + 60) : raw.slice(0, 200)
            )
            throw err
          }
          // this.stream() calls made during this component's action(s) write
          // straight to the raw HTTP response as they happen (see
          // stream_writer.ts) — genuinely progressive, not buffered here.
          let [newSnapshot, effects] = await livewire.update(
            ctx,
            snapshot,
            component.updates,
            component.calls
          )

          if (effects && effects.redirect) {
            isRedirect = true
          }

          debug('update response effects: %O', effects)
          debug('update response effects.xjs: %O', effects?.xjs)

          result.components.push({
            snapshot: JSON.stringify(newSnapshot),
            effects,
          })
          timings?.push(
            `c${timings.length};desc=${JSON.stringify(String(snapshot?.memo?.name ?? 'component'))};dur=${(performance.now() - componentStarted).toFixed(1)}`
          )
        }

        if (timings && !ctx.response.response.headersSent) {
          timings.push(`livewire;dur=${(performance.now() - started).toFixed(1)}`)
          ctx.response.header('Server-Timing', timings.join(', '))
          if (profiler) ctx.response.header('X-Livewire-Devtools-Request', profiler.for(ctx).id)
        }

        // @ts-ignore
        if (ctx.session && !isRedirect) {
          // @ts-ignore
          ctx.session.responseFlashMessages.clear()
          // @ts-ignore
          ctx.session.flashMessages.clear()
        }

        // If any component called this.stream() during this request, the
        // response's headers/status are already committed and chunks
        // already sent — finish() writes this normal response as the final
        // NDJSON line and ends the raw connection ourselves. Nothing to
        // return: the response is already over, and returning `result` here
        // would either be ignored or throw (headers already sent).
        const writer = getStreamWriter(ctx)
        if (writer.used) {
          writer.finish(result)
          return
        }

        return result
      } catch (error) {
        // Stream headers are already sent, so Adonis cannot answer anymore:
        // close the connection here or the client waits forever.
        if (getStreamWriter(ctx).used && !ctx.response.response.writableEnded) {
          ctx.response.response.end()
        }
        // A route middleware already wrote the response (redirect, 204,
        // 401/403, custom body, or bare early return). Leave `ctx.response`
        // untouched and preserve session flash messages.
        if (error instanceof MiddlewareInterruptedException) return
        throw error
      } finally {
        SupportStyles.clearRequest(ctx.request.id())
      }
    })

    router
      .post('/livewire/upload-file', async (ctx) => {
        if (!ctx.request.hasValidSignature('livewire-upload')) {
          return ctx.response.status(403).send({ error: 'Invalid or expired upload URL.' })
        }

        const allFilesMap = ctx.request.allFiles()
        const files: any[] = []
        for (const key of Object.keys(allFilesMap)) {
          const val = allFilesMap[key]
          if (Array.isArray(val)) {
            files.push(...val)
          } else if (val) {
            files.push(val)
          }
        }

        if (files.length === 0) {
          return ctx.response.status(422).send({ error: 'No files were uploaded.' })
        }

        const currentConfig = this.app.config.get<Config>('livewire', defaultConfig)
        const totalSize = files.reduce((sum, file) => sum + file.size, 0)
        if (totalSize > currentConfig.temporaryFileUpload.maxSize) {
          const fsPromises = await import('node:fs/promises')
          for (const f of files) {
            if (f.tmpPath) {
              try {
                await fsPromises.unlink(f.tmpPath)
              } catch {}
            }
          }
          return ctx.response
            .status(422)
            .send({ error: 'Upload exceeds the maximum allowed size.' })
        }

        const paths: string[] = []
        const tmpDir = currentConfig.temporaryFileUpload.location(this.app)

        const fsPromises = await import('node:fs/promises')
        await fsPromises.mkdir(tmpDir, { recursive: true })

        for (const file of files) {
          const tmpName = encodeTmpFilename(file.clientName)
          await file.move(tmpDir, { name: tmpName })
          paths.push(tmpName)
        }

        return { paths }
      })
      .as('livewire.upload-file')

    router
      .get('/livewire/preview-file', async (ctx) => {
        if (!ctx.request.hasValidSignature()) {
          return ctx.response.status(403).send({ error: 'Invalid or expired preview URL.' })
        }

        const tmpName = ctx.request.qs().file
        if (typeof tmpName !== 'string') {
          return ctx.response.status(422).send({ error: 'Missing file parameter.' })
        }

        try {
          assertValidTmpFilename(tmpName)
        } catch {
          return ctx.response.status(400).send({ error: 'Invalid file parameter.' })
        }

        const { extension } = decodeTmpFilename(tmpName)
        const mimeType = PREVIEWABLE_MIME_TYPES[extension.toLowerCase()]

        if (!mimeType) {
          return ctx.response.status(403).send({ error: 'File type is not previewable.' })
        }

        const currentConfig = this.app.config.get<Config>('livewire', defaultConfig)
        const disk = createUploadDisk(this.app, currentConfig.temporaryFileUpload)

        if (!(await disk.exists(tmpName))) {
          return ctx.response.status(404).send({ error: 'File not found.' })
        }

        const stream = await disk.getStream(tmpName)
        ctx.response.header('Content-Type', mimeType)
        ctx.response.header('X-Content-Type-Options', 'nosniff')
        return ctx.response.stream(stream)
      })
      .as('livewire.preview-file')
  }

  async register() {
    debug('registering Livewire provider')
    const Livewire = await import('../src/livewire.js').then((m) => m.default)

    /**
     * Bound before the features' provide() below: they resolve the bus to
     * register their listeners (nesting, slots, reactive props), and the
     * request handler triggers events on this same instance. Bound any later,
     * provide() got a throwaway instance and the listeners never fired.
     */
    this.app.container.singleton(EventBus, () => new EventBus())

    const FEATURES = [
      SupportDecorators,
      SupportEvents,
      SupportJsEvaluation,
      SupportRedirects,
      SupportDownloads,
      SupportScriptsAndAssets,
      SupportAutoInjectedAssets,
      SupportLazyLoading,
      SupportValidation,
      SupportFormObjects,
      SupportFileUploads,
      SupportNestingComponents,
      SupportReactiveProps,
      SupportSlots,
      SupportIslands,
      SupportHtmlAttributeForwarding,
      SupportTransition,
      SupportStyles,
    ]

    for (const feature of FEATURES) {
      debug('registering feature: %s', feature.name)
      Livewire.componentHook(feature)

      //@ts-ignore
      if (feature['provide']) {
        //@ts-ignore
        await feature['provide'](this.app)
      }
    }

    debug(
      'registering property synthesizers: ModelSynth, FileUploadSynth, ArraySynth, DateSynth, FormObjectSynth'
    )
    Livewire.registerPropertySynthesizer([
      ModelSynth,
      FileUploadSynth,
      ArraySynth,
      DateSynth,
      FormObjectSynth,
    ])
  }
}
