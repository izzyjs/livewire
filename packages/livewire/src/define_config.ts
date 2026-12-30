import type { ApplicationService } from '@adonisjs/core/types'

export const defaultConfig = {
  class_namespace: 'app/livewire',
  models_namespace: 'app/models',
  /**
   * Directory single-file `.edge` components (a `<script server>` block +
   * template in one file, no separate class) are looked up under.
   */
  view_namespace: 'resources/views/livewire',
  layout: 'components.layouts.main',
  injectAssets: true,
  injectMorphMarkers: true,
  renderOnRedirect: false,
  /**
   * CSP (Content Security Policy) configuration.
   *
   * When `nonce` is set, Livewire will add the nonce attribute to all
   * `<script>` and `<style>` tags it emits, and pass it to the client
   * bundle so dynamically-created elements also carry it.
   *
   * Note: Alpine's expression evaluator uses `new Function()` which
   * still requires `unsafe-eval` in `script-src`. The nonce handles
   * `unsafe-inline` only.
   */
  csp: {
    nonce: undefined as string | (() => string) | undefined,
  },
  /**
   * Default theme for the bundled pagination partial a paginator's
   * `.links()` renders when no explicit view name/`paginationView()`
   * override is given. PHP parity: config('livewire.pagination_theme')
   */
  pagination_theme: 'tailwind' as 'tailwind' | 'bootstrap',
  /**
   * Default placeholder view for lazy loaded components
   * Example: 'placeholders/skeleton' or null for default <div></div>
   */
  componentPlaceholder: null as string | null,
  navigate: {
    showProgressBar: true,
    progressBarColor: '#5A67D8',
  },
  /**
   * Payload limits for security (PHP parity)
   */
  limits: {
    /**
     * Maximum number of method calls per request
     */
    maxCalls: 10,
    /**
     * Maximum payload size in bytes (1MB default)
     */
    maxSize: 1024 * 1024,
    /**
     * Maximum number of components per request. No limit unless set: the
     * client bundles every non-isolated component into one request.
     */
    maxComponents: undefined as number | undefined,
    /**
     * Highest length the browser may grow an array to by writing one of its
     * indexes or its `length`
     */
    maxArrayLength: 10_000,
  },
  /**
   * Temporary local storage for wire:model="file" uploads before they're
   * committed to permanent storage via TemporaryUploadedFile#store()
   * PHP parity: config('livewire.temporary_file_upload')
   */
  temporaryFileUpload: {
    /**
     * Where uploaded files are temporarily stored, relative to nothing —
     * this returns an absolute path. Defaults to a directory under the
     * app's own tmp path.
     */
    location: (app: ApplicationService) => app.tmpPath('livewire-file-uploads'),
    /**
     * How long (in minutes) a signed upload URL stays valid after
     * _startUpload generates it.
     */
    maxUploadTime: 5,
    /**
     * Whether the `livewire:clear-uploads` ace command's sweep is enabled.
     */
    cleanup: true,
    /**
     * Post-parse sanity check: reject the upload if total file size exceeds
     * this many bytes. Note: AdonisJS bodyparser absorbs multipart files up
     * to config/bodyparser.ts limit before this check fires.
     */
    maxSize: 12 * 1024 * 1024,
    /**
     * How old (in hours) a temporary file must be before `livewire:clear-uploads` sweeps it.
     */
    cleanupRetentionHours: 24,
  },
  /**
   * Development checks: problems in rendered pages and Livewire updates
   * (an Edge tag shown as text, an element Livewire replaces on every update
   * because its id changes, an @each without wire:key) are printed where the
   * dev server runs and kept in `reportFile` for agents. Also used by
   * `node ace livewire:doctor`.
   */
  devtools: {
    /**
     * `undefined` turns the checks on in development only.
     */
    enabled: undefined as boolean | undefined,
    /**
     * JSON report, relative to the app root. `false` writes none.
     */
    reportFile: 'tmp/livewire-devtools.json' as string | false,
    /**
     * The panel shown on pages with `@livewireScripts` while the checks are on.
     */
    panel: true,
    /**
     * Editor that "Open in editor" links open: vscode, cursor, windsurf, zed,
     * phpstorm, webstorm, sublime, or a URL with `{file}` and `{line}`, e.g.
     * `'idea://open?file={file}&line={line}'`. `false` shows no link.
     */
    editor: 'vscode' as string | false,
    /**
     * Lets the panel run the commands packages register (livewire:doctor,
     * ui:add…) as `node ace` in a child process. Never in production.
     */
    commands: true,
    /**
     * MCP server for coding agents at `/__livewire/mcp`: the issues, routes,
     * components, requests and `livewire:doctor`, as tools. From this machine
     * only, unless the client sends the devtools token. Never in production.
     */
    mcp: true,
    /**
     * Requests kept across restarts of the dev server, for the History tab and
     * the `search_history` MCP tool: one JSON line per request in `file`
     * (relative to the app root), the newest `keep` of them. `false` keeps
     * requests in memory only.
     */
    history: { file: 'tmp/livewire-devtools/history.jsonl', keep: 1000 } as
      | { file: string; keep: number }
      | false,
    /**
     * Lucid queries in the Timeline. They are reported when the connection has
     * `debug: true` and the app uses AsyncLocalStorage (`useAsyncLocalStorage`
     * in config/app.ts). `slow` flags queries slower than this many ms,
     * `repeated` flags a query run this many times in one request (N+1), and
     * `bindings` keeps the values bound to each query (they can hold personal data).
     */
    queries: { slow: 100, repeated: 5, bindings: false } as {
      slow: number
      repeated: number
      bindings: boolean
    },
    doctor: {
      /**
       * Logs in before visiting pages behind authentication: the doctor
       * opens `path`, fills `fields` and submits the form, with its CSRF
       * token. Use a local demo account.
       */
      login: undefined as { path: string; fields: Record<string, string> } | undefined,
      /**
       * Signs in as this user without a login form: return a user of your auth
       * provider, e.g. `() => User.findByOrFail('email', 'demo@example.com')`.
       * The doctor logs them in with `auth.use(guard).login(user)`, through a
       * route that only exists in its own process. Takes precedence over `login`.
       */
      user: undefined as (() => unknown) | undefined,
      /**
       * Auth guard `user` is logged in with. The default guard when not set.
       */
      guard: undefined as string | undefined,
      /**
       * Extra URLs to visit (e.g. routes with parameters), and patterns of
       * URLs to skip. GET routes without parameters are visited anyway.
       */
      visit: [] as string[],
      skip: [] as string[],
    },
  },
}

export type Config = typeof defaultConfig

export type PartialConfig = {
  class_namespace?: string
  models_namespace?: string
  view_namespace?: string
  layout?: string
  injectAssets?: boolean
  injectMorphMarkers?: boolean
  renderOnRedirect?: boolean
  pagination_theme?: 'tailwind' | 'bootstrap'
  componentPlaceholder?: string | null
  navigate?: Partial<Config['navigate']>
  limits?: Partial<Config['limits']>
  temporaryFileUpload?: Partial<Config['temporaryFileUpload']>
  csp?: {
    nonce?: string | (() => string)
  }
  devtools?: Partial<Omit<Config['devtools'], 'doctor'>> & {
    doctor?: Partial<Config['devtools']['doctor']>
  }
}

export function defineConfig(config: PartialConfig): Config {
  return {
    ...defaultConfig,
    ...config,
    csp: {
      ...defaultConfig.csp,
      ...(config.csp || {}),
    },
    navigate: {
      ...defaultConfig.navigate,
      ...(config.navigate || {}),
    },
    limits: {
      ...defaultConfig.limits,
      ...(config.limits || {}),
    },
    temporaryFileUpload: {
      ...defaultConfig.temporaryFileUpload,
      ...(config.temporaryFileUpload || {}),
    },
    devtools: {
      ...defaultConfig.devtools,
      ...(config.devtools || {}),
      doctor: {
        ...defaultConfig.devtools.doctor,
        ...(config.devtools?.doctor || {}),
      },
    },
  }
}

/**
 * Resolve the CSP nonce from config. Returns the nonce string or undefined.
 */
export function resolveCspNonce(config: Config): string | undefined {
  const nonce = config.csp?.nonce
  if (!nonce) return undefined
  return typeof nonce === 'function' ? nonce() : nonce
}
