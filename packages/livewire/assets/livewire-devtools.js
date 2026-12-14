/*
 * adonisjs-livewire devtools panel.
 *
 * Loaded by @livewireScripts in development only. Its tabs come from the
 * server (GET /__livewire/devtools/tabs): the built-in ones are drawn here,
 * tabs other packages register are ES modules imported on first use, each
 * given an element and an `api` (server functions, events, highlighting,
 * editor links). Lives in a shadow root, so the page's CSS does not reach it.
 */
;(() => {
  if (window.__livewireDevtools) {
    window.__livewireDevtools.mount()
    return
  }

  const STORE = 'livewire-devtools'
  const TIMELINE_STORE = 'livewire-devtools-timeline'
  const TOKEN_STORE = 'livewire-devtools-token'
  const saved = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(STORE) || '{}')
    } catch {
      return {}
    }
  })()

  const BUILTIN = [
    { id: 'overview', title: 'Overview', order: 10, source: 'adonisjs-livewire', builtin: true },
    { id: 'issues', title: 'Issues', order: 20, source: 'adonisjs-livewire', builtin: true },
    { id: 'timeline', title: 'Timeline', order: 30, source: 'adonisjs-livewire', builtin: true },
    {
      id: 'components',
      title: 'Components',
      order: 40,
      source: 'adonisjs-livewire',
      builtin: true,
    },
    { id: 'routes', title: 'Routes', order: 50, source: 'adonisjs-livewire', builtin: true },
    { id: 'commands', title: 'Commands', order: 60, source: 'adonisjs-livewire', builtin: true },
  ]
  const CORE_SOURCE = 'adonisjs-livewire'

  const state = {
    open: saved.open ?? false,
    tab: saved.tab === 'updates' ? 'timeline' : (saved.tab ?? 'issues'),
    scope: saved.scope ?? 'page',
    picked: null,
    pickedComponent: null,
    pickedEntry: null,
    report: { summary: { errors: 0, warnings: 0 }, issues: [], appRoot: '', editor: null },
    connected: false,
    tabs: BUILTIN,
    badges: {},
    timeline: restoreTimeline(),
    seen: new Set(),
    pulse: false,
    overview: null,
    overviewError: null,
    routes: null,
    routesError: null,
    routeFilter: '',
    showInternal: false,
    commands: null,
    commandsError: null,
    commandArgs: {},
    pickedRun: null,
  }

  const persist = () =>
    sessionStorage.setItem(
      STORE,
      JSON.stringify({ open: state.open, tab: state.tab, scope: state.scope })
    )

  function restoreTimeline() {
    try {
      return JSON.parse(sessionStorage.getItem(TIMELINE_STORE) || '[]').map((entry) => ({
        ...entry,
        at: new Date(entry.at),
        restored: true,
        replaced: (entry.replaced || []).map((item) => ({ ...item, el: null })),
      }))
    } catch {
      return []
    }
  }
  let timelineTimer
  function persistTimeline() {
    clearTimeout(timelineTimer)
    timelineTimer = setTimeout(() => {
      try {
        const plain = state.timeline
          .filter((entry) => entry.status !== 'pending')
          .map(({ before, replaced, ...entry }) => ({
            ...entry,
            replaced: (replaced || []).map(({ el, ...item }) => item),
          }))
        sessionStorage.setItem(TIMELINE_STORE, JSON.stringify(plain))
      } catch {}
    }, 200)
  }

  // ---------------------------------------------------------------- helpers

  function h(tag, props, ...children) {
    const el = document.createElement(tag)
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue
      if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value)
      else if (key === 'class') el.className = value
      else if (key === 'value') el.value = value
      else el.setAttribute(key, value === true ? '' : value)
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue
      el.append(child instanceof Node ? child : String(child))
    }
    return el
  }

  const csrf = () =>
    document.querySelector('script[data-csrf]')?.dataset.csrf ||
    document.querySelector('meta[name="csrf-token"]')?.content ||
    ''
  const path = () => location.pathname
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
  const time = (date) => date.toTimeString().slice(0, 8)
  const kb = (bytes) =>
    bytes === undefined || bytes === null
      ? '—'
      : bytes < 1024
        ? `${bytes} B`
        : `${(bytes / 1024).toFixed(1)} KB`
  const ago = (iso) => {
    const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
    if (!Number.isFinite(seconds)) return ''
    if (seconds < 60) return 'just now'
    if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
    if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`
    return new Date(iso).toLocaleDateString()
  }

  /** An "Open in editor" URL for a file relative to the app root, or null. */
  function editorUrl(file, line) {
    const { editor, appRoot } = state.report
    if (!editor || !file) return null
    const absolute = /^([a-z]:)?[\\/]/i.test(file) ? file : `${appRoot}/${file}`
    return editor
      .replace('{file}', editor.includes('?') ? encodeURIComponent(absolute) : absolute)
      .replace('{line}', String(line || 1))
  }
  const editorLink = (issue) => editorUrl(issue.file, issue.line)

  function where(issue) {
    const at = issue.file ? `${issue.file}${issue.line ? `:${issue.line}` : ''}` : ''
    return [at, issue.url, issue.component, issue.action].filter(Boolean).join(' · ')
  }

  /** The issue as text, to paste into a coding agent. */
  function asText(issue) {
    return [
      `[${issue.level}] ${issue.message} (${issue.rule})`,
      where(issue) && `Where: ${where(issue)}`,
      issue.found && `Found: ${issue.found}`,
      `Why: ${issue.why}`,
      `Fix: ${issue.fix}`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  /** Whether an issue concerns the current page. */
  function onThisPage(issue) {
    if (issue.url) return issue.url === path()
    if (!issue.file) return false
    const names = components().map((c) => c.name.replace(/\./g, '/').replace(/-/g, '_'))
    return names.some((name) => issue.file.endsWith(`/${name}.edge`))
  }

  function components() {
    try {
      return (window.Livewire?.all?.() || []).filter((c) => c && c.el && c.el.isConnected)
    } catch {
      return []
    }
  }

  // ------------------------------------------------------------ server calls

  class RpcError extends Error {}

  /** Calls a server function registered with `panel.rpc(name, handler)`. */
  async function rpc(name, input, retried) {
    const headers = {
      'content-type': 'application/json',
      'accept': 'application/json',
      'x-csrf-token': csrf(),
    }
    const token = sessionStorage.getItem(TOKEN_STORE)
    if (token) headers['x-livewire-devtools-token'] = token
    const response = await fetch(`/__livewire/devtools/rpc/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ input: input ?? null }),
    })
    let body = null
    try {
      body = await response.json()
    } catch {}
    if (response.status === 403 && body?.error === 'token' && !retried) {
      const entered = prompt(
        'This page is not on the machine that runs the dev server. Enter the devtools token it printed in its terminal:'
      )
      if (entered) {
        sessionStorage.setItem(TOKEN_STORE, entered.trim())
        return rpc(name, input, true)
      }
    }
    if (!response.ok) throw new RpcError(body?.message || `${name} failed (${response.status})`)
    return body?.result ?? null
  }

  const listeners = new Map() // event -> Set<fn>
  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set())
    listeners.get(event).add(fn)
    return () => listeners.get(event)?.delete(fn)
  }
  function emit(event, data) {
    for (const fn of listeners.get(event) || []) {
      try {
        fn(data)
      } catch (error) {
        console.error(error)
      }
    }
  }

  // ----------------------------------------------------------- highlighting

  let overlay = null
  function highlight(el, label) {
    clearHighlight()
    if (!el || !el.isConnected) return false
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const place = () => {
      const r = el.getBoundingClientRect()
      Object.assign(overlay.style, {
        top: `${r.top - 3}px`,
        left: `${r.left - 3}px`,
        width: `${r.width + 6}px`,
        height: `${r.height + 6}px`,
      })
    }
    overlay = h('div', { class: 'highlight' }, h('span', {}, label || ''))
    root.append(overlay)
    place()
    const timer = setInterval(place, 50)
    setTimeout(() => {
      clearInterval(timer)
      clearHighlight()
    }, 2500)
    return true
  }
  function clearHighlight() {
    overlay?.remove()
    overlay = null
  }

  /** Finds the page element an issue is about, when there is one. */
  function elementFor(issue) {
    if (issue.rule === 'edge/tag-as-text' || issue.rule === 'edge/mustache-as-text') {
      const needle = (issue.found || '').slice(0, 30)
      if (!needle) return null
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        if (walker.currentNode.textContent.includes(needle)) return walker.currentNode.parentElement
      }
      return null
    }
    if (issue.rule === 'livewire/unstable-id') {
      const name = /name="([^"]+)"/.exec(issue.message)?.[1]
      if (name) return document.querySelector(`[name="${CSS.escape(name)}"]`)
      const prefix = /ids (\S+)…/.exec(issue.message)?.[1]
      if (prefix) return document.querySelector(`[id^="${CSS.escape(prefix)}"]`)
      const id = /id="([^"]+)"$/.exec(issue.found || '')?.[1]
      return id ? document.getElementById(id) : null
    }
    if (issue.rule === 'html/duplicate-id') {
      const id = /"([^"]+)"/.exec(issue.message)?.[1]
      return id ? document.getElementById(id) : null
    }
    return null
  }

  // --------------------------------------------------------- snapshot diffs

  const clone = (value) => {
    try {
      return JSON.parse(JSON.stringify(value ?? {}))
    } catch {
      return {}
    }
  }
  const show = (value) => {
    if (value === undefined) return '(none)'
    const text = JSON.stringify(value)
    return text.length > 80 ? `${text.slice(0, 77)}…` : text
  }

  /** What changed between two snapshots, by path: `{ path, from, to }`, at most 50. */
  function diff(before, after, prefix = '', out = [], depth = 0) {
    if (out.length >= 50) return out
    const isObject = (v) => v && typeof v === 'object'
    if (isObject(before) && isObject(after) && depth < 4) {
      const keys = new Set([...Object.keys(before), ...Object.keys(after)])
      for (const key of keys) {
        const at = prefix ? `${prefix}.${key}` : key
        diff(before[key], after[key], at, out, depth + 1)
        if (out.length >= 50) break
      }
      return out
    }
    if (JSON.stringify(before) !== JSON.stringify(after))
      out.push({ path: prefix || '(root)', from: show(before), to: show(after) })
    return out
  }

  // --------------------------------------------------------- update tracking

  // Elements with an id before a component's morph, and elements the morph added
  const before = new Map() // component id -> Element[]
  const added = new Map() // component id -> Element[]
  const signature = (el) =>
    [
      el.tagName,
      el.getAttribute?.('name'),
      el.getAttribute?.('aria-label'),
      el.getAttribute?.('role'),
      el.getAttribute?.('data-izzy-part'),
    ].join('|')

  /**
   * Elements thrown away and created again with the same shape. Livewire pairs
   * elements by wire:key, then id: when the id changes, the old element is
   * dropped (with any state the browser gave it) and a new one is inserted.
   */
  function replacedIn(id) {
    const gone = (before.get(id) || []).filter((el) => !el.isConnected)
    const pool = [...(added.get(id) || [])]
    before.delete(id)
    added.delete(id)
    const replaced = []
    for (const old of gone) {
      const index = pool.findIndex((el) => signature(el) === signature(old))
      if (index === -1) continue
      const fresh = pool.splice(index, 1)[0]
      replaced.push({ tag: old.tagName.toLowerCase(), from: old.id, to: fresh.id, el: fresh })
    }
    return replaced
  }

  /** `Server-Timing` of a Livewire update: `{ total, components: [ms…] }`. */
  function parseServerTiming(header) {
    const result = { total: null, components: [] }
    for (const part of String(header || '').split(',')) {
      const name = part.trim().split(';')[0]
      const dur = /dur=([\d.]+)/.exec(part)?.[1]
      if (dur === undefined) continue
      if (name === 'livewire') result.total = Number(dur)
      else if (/^c\d+$/.test(name)) result.components[Number(name.slice(1))] = Number(dur)
    }
    return result
  }

  let entrySeq = 0
  function trackLivewire() {
    const Livewire = window.Livewire
    if (!Livewire?.hook || trackLivewire.done) return
    trackLivewire.done = true

    // The panel may sit inside a component's modal dialog: it is not the component's
    Livewire.hook('morph.removing', ({ el, skip }) => {
      if (el === host) skip()
    })
    Livewire.hook('morph', ({ el, component }) => {
      if (component) before.set(component.id, [...el.querySelectorAll('[id]')])
    })
    Livewire.hook('morph.added', ({ el }) => {
      if (el.nodeType !== 1 || !el.id) return
      const owner = el.parentElement?.closest('[wire\\:id]')
      if (!owner) return
      const id = owner.getAttribute('wire:id')
      if (!added.has(id)) added.set(id, [])
      added.get(id).push(el)
    })

    // Sizes and server time of each request, matched to its commits by component id
    Livewire.hook('request', ({ payload, respond, succeed }) => {
      let ids = []
      try {
        ids = JSON.parse(payload).components.map((c) => JSON.parse(c.snapshot).memo.id)
      } catch {}
      const request = { up: typeof payload === 'string' ? payload.length : null }
      const claim = () =>
        ids.map((id) =>
          state.timeline.find(
            (entry) => entry.id === id && entry.status === 'pending' && !entry.request
          )
        )
      let entries = []
      respond(({ response }) => {
        entries = claim()
        const timing = parseServerTiming(response?.headers?.get?.('server-timing'))
        const length = Number(response?.headers?.get?.('content-length'))
        if (Number.isFinite(length) && length > 0) request.down = length
        request.serverMs = timing.total
        entries.forEach((entry, index) => {
          if (!entry) return
          entry.request = request
          entry.serverMs = timing.components[index] ?? null
        })
      })
      succeed(({ json }) => {
        if (request.down === undefined) {
          try {
            request.down = JSON.stringify(json).length
          } catch {}
        }
        render()
      })
    })

    Livewire.hook('commit', ({ component, commit, succeed, fail }) => {
      const updates = Object.entries(commit.updates || {}).map(
        ([key, value]) => `${key} = ${JSON.stringify(value)}`
      )
      const calls = (commit.calls || []).map((call) => `${call.method}()`)
      const entry = {
        key: `${Date.now()}-${entrySeq++}`,
        at: new Date(),
        started: performance.now(),
        component: component.name,
        id: component.id,
        action: [...updates, ...calls].join(', ') || '$refresh',
        status: 'pending',
        before: clone(component.canonical ?? component.snapshot?.data),
      }
      state.timeline.unshift(entry)
      state.timeline.length = Math.min(state.timeline.length, 50)
      render()
      succeed(({ effects }) => {
        entry.ms = Math.round(performance.now() - entry.started)
        entry.status = 'ok'
        entry.bytes = effects?.html?.length || 0
        entry.rendered = typeof effects?.html === 'string'
        // Morphing runs right after: look once it is done
        setTimeout(() => {
          entry.replaced = replacedIn(component.id)
          if (entry.replaced.length) entry.status = 'replaced'
          entry.diff = diff(entry.before, clone(component.canonical ?? component.snapshot?.data))
          delete entry.before
          persistTimeline()
          render()
        }, 0)
      })
      fail(() => {
        entry.ms = Math.round(performance.now() - entry.started)
        entry.status = 'failed'
        delete entry.before
        persistTimeline()
        render()
      })
    })
  }

  // ---------------------------------------------------------------- server

  let source = null
  function connect() {
    if (source) return
    source = new EventSource('/__livewire/devtools/events')
    source.addEventListener('issues', (event) => {
      state.connected = true
      const report = JSON.parse(event.data)
      const fresh = report.issues.filter((issue) => !state.seen.has(issue.id))
      for (const issue of report.issues) state.seen.add(issue.id)
      if (fresh.some((issue) => issue.level === 'error') && !state.open) state.pulse = true
      state.report = report
      render()
    })
    source.addEventListener('broadcast', (event) => {
      let message = null
      try {
        message = JSON.parse(event.data)
      } catch {
        return
      }
      emit(message.event, message.data)
    })
    source.addEventListener('error', () => {
      state.connected = false
      render()
    })
  }

  async function loadTabs() {
    try {
      const response = await fetch('/__livewire/devtools/tabs', {
        headers: { accept: 'application/json' },
      })
      if (!response.ok) return
      const { tabs } = await response.json()
      if (Array.isArray(tabs) && tabs.length) state.tabs = tabs
      if (!state.tabs.some((tab) => tab.id === state.tab)) state.tab = state.tabs[0].id
      render()
      refreshTab()
    } catch {}
  }
  on('tabs', (tabs) => {
    if (Array.isArray(tabs)) state.tabs = tabs
    render()
  })

  async function clearIssues() {
    const response = await fetch('/__livewire/devtools/clear', {
      method: 'POST',
      headers: { 'x-csrf-token': csrf(), 'accept': 'application/json' },
    })
    if (response.ok) {
      state.report = await response.json()
      state.picked = null
      render()
    }
  }

  // ------------------------------------------------- data of built-in tabs

  async function loadOverview() {
    try {
      state.overview = await rpc('livewire:overview', { path: path() })
      state.overviewError = null
    } catch (error) {
      state.overviewError = error.message
    }
    render()
  }

  async function loadRoutes() {
    try {
      state.routes = await rpc('livewire:routes')
      state.routesError = null
    } catch (error) {
      state.routesError = error.message
    }
    render()
  }

  async function loadCommands() {
    try {
      state.commands = await rpc('livewire:commands')
      state.commandsError = null
      if (!state.pickedRun && state.commands.runs[0]) state.pickedRun = state.commands.runs[0].id
    } catch (error) {
      state.commandsError = error.message
    }
    render()
  }

  /**
   * Runs a registered command. Commands that write files ask first, whoever calls this
   * (a command card, an Overview action or another package's tab). `args` defaults to
   * what was typed in the command's card.
   */
  async function runCommand(command, variant, args) {
    if (typeof variant === 'number') variant = command.variants?.[variant]
    if (!variant && command.variants?.length) variant = command.variants[0]
    const writes = variant ? variant.writes : command.writes
    const label = variant ? `${command.name} (${variant.label})` : command.name
    if (writes && !confirm(`${label} changes files in this project. Run it?`)) return null
    args ??= (command.args || []).map(
      (arg) => state.commandArgs[`${command.name}:${arg.name}`] || ''
    )
    const run = await rpc('livewire:commands.run', {
      name: command.name,
      args,
      variant: variant ? variant.index : null,
    })
    state.tab = 'commands'
    persist()
    state.pickedRun = run.id
    await loadCommands()
    return run
  }

  /** Same as runCommand, by name (loads the command list when needed). */
  async function runCommandByName(name, args, variant) {
    if (!state.commands?.commands?.some((item) => item.name === name)) await loadCommands()
    const command = state.commands?.commands?.find((item) => item.name === name)
    if (!command) throw new Error(`No devtools command named ${name}`)
    return runCommand(command, variant ?? undefined, args)
  }

  const runFromPanel = (command, variant) =>
    runCommand(command, variant).catch((error) => toast(error.message))

  on('command:start', () => loadCommands())
  on('command:output', ({ id, text }) => {
    const run = state.commands?.runs.find((item) => item.id === id)
    if (run) {
      run.output += text
      if (state.open && state.tab === 'commands') render()
    }
  })
  on('command:exit', ({ id, exitCode }) => {
    const run = state.commands?.runs.find((item) => item.id === id)
    if (run) {
      run.exitCode = exitCode
      run.endedAt = new Date().toISOString()
    }
    if (state.commands) state.commands.running = null
    toast(`${run?.name || 'Command'} finished · exit code ${exitCode}`)
    if (state.tab === 'overview') loadOverview()
    render()
  })

  /** Reloads what the open tab shows. */
  function refreshTab() {
    if (!state.open) return
    if (state.tab === 'overview') loadOverview()
    else if (state.tab === 'routes') loadRoutes()
    else if (state.tab === 'commands') loadCommands()
  }

  function pickTab(id) {
    state.tab = id
    persist()
    render()
    refreshTab()
  }

  // ------------------------------------------------- tabs of other packages

  const external = new Map() // tab id -> { el, cleanup, error }

  /** What a tab's `mount(el, api)` receives. */
  function tabApi(tab) {
    return {
      tab: { id: tab.id, title: tab.title, source: tab.source },
      h,
      rpc,
      on,
      highlight,
      editorUrl,
      openInEditor: (file, line) => {
        const url = editorUrl(file, line)
        if (url) location.href = url
        return Boolean(url)
      },
      copy: (text, message) => copy(text, message || 'Copied'),
      toast,
      components,
      setBadge: (value) => {
        state.badges[tab.id] = value
        render()
      },
      css: (text) => {
        const el = external.get(tab.id)?.el
        if (el) el.prepend(h('style', {}, text))
      },
      openTab: pickTab,
      runCommand: (name, args = [], variant = null) => runCommandByName(name, args, variant),
    }
  }

  function externalView(tab) {
    let entry = external.get(tab.id)
    if (!entry) {
      entry = { el: h('div', { class: 'external' }, h('div', { class: 'empty' }, 'Loading…')) }
      external.set(tab.id, entry)
      import(`/__livewire/devtools/tabs/${encodeURIComponent(tab.id)}.js`)
        .then(async (module) => {
          const mount = module.mount || module.default?.mount || module.default
          if (typeof mount !== 'function')
            throw new Error('The tab module exports no mount(el, api)')
          entry.el.replaceChildren()
          entry.cleanup = await mount(entry.el, tabApi(tab))
        })
        .catch((error) => {
          entry.el.replaceChildren(
            h(
              'div',
              { class: 'empty' },
              h('strong', {}, `Could not load the ${tab.title} tab`),
              h('span', { class: 'mono' }, String(error?.message || error))
            )
          )
        })
    }
    return entry.el
  }

  // ----------------------------------------------------------------- render

  const host = document.createElement('livewire-devtools')
  host.setAttribute('wire:ignore', '')
  host.setAttribute('data-turbo-permanent', '')
  const root = host.attachShadow({ mode: 'open' })
  const style = h('style', {}, CSS_TEXT())
  const view = h('div')
  root.append(style, view)

  function visibleIssues() {
    const issues = [...state.report.issues]
    const filtered = state.scope === 'page' ? issues.filter(onThisPage) : issues
    return filtered.sort(
      (a, b) =>
        (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1) ||
        Number(onThisPage(b)) - Number(onThisPage(a))
    )
  }

  function badge(level) {
    return h('span', { class: `level ${level}` }, level === 'error' ? 'error' : 'warn')
  }

  function counts() {
    const { errors, warnings } = state.report.summary
    return [
      errors ? h('span', { class: 'count error' }, errors) : null,
      warnings ? h('span', { class: 'count warning' }, warnings) : null,
      !errors && !warnings ? h('span', { class: 'count ok' }, '✓') : null,
    ]
  }

  const bolt = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    svg.innerHTML = '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>'
    return svg
  }

  function pill() {
    return h(
      'button',
      {
        class: `pill${state.pulse ? ' pulse' : ''}`,
        title: 'Livewire devtools (Alt+Shift+L)',
        onclick: () => toggle(true),
      },
      bolt(),
      'Livewire',
      counts()
    )
  }

  function tabCount(id) {
    if (id === 'issues') return state.report.issues.length
    if (id === 'timeline') return state.timeline.length
    if (id === 'components') return components().length
    if (id === 'routes') return state.routes ? state.routes.filter((r) => !r.internal).length : null
    if (id === 'commands') return state.commands?.running ? '…' : null
    return state.badges[id] ?? null
  }

  function tabs() {
    const list = []
    let separated = false
    for (const tab of state.tabs) {
      const fromPackage = tab.source && tab.source !== CORE_SOURCE
      if (fromPackage && !separated) {
        separated = true
        list.push(h('span', { 'class': 'tab-sep', 'aria-hidden': 'true' }))
      }
      const n = tabCount(tab.id)
      list.push(
        h(
          'button',
          {
            'class': `tab${state.tab === tab.id ? ' active' : ''}`,
            'aria-pressed': String(state.tab === tab.id),
            'title': fromPackage ? `Registered by ${tab.source}` : null,
            'onclick': () => pickTab(tab.id),
          },
          tab.title,
          n !== null && n !== undefined && n !== '' ? h('span', { class: 'tab-count' }, n) : null,
          fromPackage ? h('span', { class: 'tab-source mono' }, tab.source) : null
        )
      )
    }
    return list
  }

  // ---- Overview

  const MARK = { ok: '✓', info: 'i', warning: '!', error: '✖' }

  function overviewView() {
    const data = state.overview
    if (!data) {
      return h(
        'div',
        { class: 'empty' },
        state.overviewError ? h('strong', {}, state.overviewError) : 'Loading…'
      )
    }
    const doctorCommand = state.commands?.commands?.find((c) => c.name === 'livewire:doctor') || {
      name: 'livewire:doctor',
      args: [],
    }
    const request = data.request
    const cards = [
      h(
        'section',
        { class: 'card' },
        h('h3', {}, 'Versions'),
        data.versions.map((v) =>
          h(
            'div',
            { class: 'kv' },
            h('span', {}, v.label),
            h('span', { class: 'mono strong' }, v.version)
          )
        )
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, 'This app'),
        h(
          'div',
          { class: 'stats' },
          h('div', {}, h('b', {}, data.counts.components), h('span', {}, 'Livewire components')),
          h('div', {}, h('b', {}, data.counts.routes), h('span', {}, 'routes')),
          h(
            'div',
            {},
            h('b', {}, data.counts.issues.errors + data.counts.issues.warnings),
            h('span', {}, 'open issues')
          )
        ),
        h(
          'div',
          { class: 'card-foot' },
          data.doctor
            ? [
                h('div', { class: 'dim small' }, `Last livewire:doctor · ${ago(data.doctor.at)}`),
                h(
                  'div',
                  {},
                  h(
                    'span',
                    { class: data.doctor.summary.errors ? 'bad strong' : 'good strong' },
                    plural(data.doctor.summary.errors, 'error')
                  ),
                  ' · ',
                  h(
                    'span',
                    { class: data.doctor.summary.warnings ? 'warn strong' : '' },
                    plural(data.doctor.summary.warnings, 'warning')
                  ),
                  data.doctor.pages !== null
                    ? ` · ${plural(data.doctor.pages, 'page')} visited`
                    : ''
                ),
              ]
            : h('div', { class: 'dim small' }, 'livewire:doctor has not run yet'),
          h(
            'div',
            { class: 'actions' },
            h(
              'button',
              { onclick: () => runFromPanel(doctorCommand) },
              data.doctor ? 'Run again' : 'Run livewire:doctor'
            )
          )
        )
      ),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, 'This request'),
        request
          ? h(
              'div',
              { class: 'mono lines' },
              h('div', {}, `GET ${request.pattern}`),
              request.name
                ? h('div', {}, h('span', { class: 'dim' }, 'name '), request.name)
                : null,
              h('div', {}, h('span', { class: 'dim' }, 'handler '), request.handler),
              request.middleware.length
                ? h(
                    'div',
                    {},
                    h('span', { class: 'dim' }, 'middleware '),
                    request.middleware.join(', ')
                  )
                : null,
              h('div', {}, h('span', { class: 'dim' }, 'components '), components().length)
            )
          : h('div', { class: 'dim' }, `No route matches ${path()}`),
        h(
          'div',
          { class: 'actions' },
          request?.file ? h('a', { href: editorUrl(request.file, 1) }, 'Open handler') : null,
          h('button', { onclick: () => pickTab('routes') }, 'All routes')
        )
      ),
      ...data.sections.map((section) =>
        h(
          'section',
          { class: 'card' },
          h(
            'div',
            { class: 'card-head' },
            h('h3', {}, section.title),
            section.source ? h('span', { class: 'tab-source mono' }, section.source) : null
          ),
          section.items.map((item) =>
            h(
              'div',
              { class: `item ${item.level}` },
              h('span', { class: 'mark' }, MARK[item.level] || '·'),
              h('span', {}, item.text)
            )
          ),
          section.actions.length
            ? h(
                'div',
                { class: 'actions' },
                section.actions.map((action) =>
                  h(
                    'button',
                    {
                      onclick: () => {
                        if (action.tab) pickTab(action.tab)
                        else if (action.command) {
                          runCommandByName(action.command, action.args || []).catch((error) =>
                            toast(error.message)
                          )
                        }
                      },
                    },
                    action.label
                  )
                )
              )
            : null
        )
      ),
    ]
    return h(
      'div',
      { class: 'scroll' },
      h(
        'div',
        { class: 'toolbar' },
        h('span', { class: 'dim small' }, 'Updated when the tab opens'),
        h('div', { class: 'grow' }),
        h('button', { class: 'ghost', onclick: loadOverview }, 'Refresh')
      ),
      h('div', { class: 'cards' }, cards)
    )
  }

  // ---- Issues

  function issuesView() {
    const issues = visibleIssues()
    if (state.picked && !issues.some((issue) => issue.id === state.picked)) state.picked = null
    const current = issues.find((issue) => issue.id === state.picked) || issues[0]

    const toolbar = h(
      'div',
      { class: 'toolbar' },
      h(
        'div',
        { class: 'segmented' },
        ['page', 'all'].map((scope) =>
          h(
            'button',
            {
              class: state.scope === scope ? 'active' : '',
              onclick: () => {
                state.scope = scope
                persist()
                render()
              },
            },
            scope === 'page' ? 'This page' : 'All'
          )
        )
      ),
      h('div', { class: 'grow' }),
      issues.length
        ? h(
            'button',
            {
              class: 'ghost',
              onclick: () => copy(issues.map(asText).join('\n\n'), 'Copied all'),
            },
            'Copy all'
          )
        : null,
      h(
        'button',
        { class: 'ghost', onclick: clearIssues, title: 'Forget and check again' },
        'Clear'
      )
    )

    if (!issues.length) {
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h(
          'div',
          { class: 'empty' },
          h('strong', {}, state.scope === 'page' ? 'Nothing found on this page' : 'Nothing found'),
          h(
            'span',
            {},
            state.scope === 'page' && state.report.issues.length
              ? `${plural(state.report.issues.length, 'issue')} on other pages.`
              : 'Pages, updates and templates are checked as you use the app.'
          )
        )
      )
    }

    const list = h(
      'div',
      { class: 'list' },
      issues.map((issue) =>
        h(
          'button',
          {
            class: `row${issue === current ? ' active' : ''}`,
            onclick: () => {
              state.picked = issue.id
              render()
            },
          },
          badge(issue.level),
          h(
            'span',
            { class: 'row-text' },
            h('span', { class: 'row-title' }, issue.message),
            h('span', { class: 'row-where mono' }, where(issue) || issue.rule)
          ),
          issue.count > 1 ? h('span', { class: 'times' }, `×${issue.count}`) : null
        )
      )
    )

    const link = editorLink(current)
    const element = elementFor(current)
    const detail = h(
      'div',
      { class: 'detail' },
      h('div', { class: 'detail-head' }, badge(current.level), h('h2', {}, current.message)),
      h('div', { class: 'mono dim' }, current.rule, where(current) ? ` · ${where(current)}` : ''),
      h('p', {}, current.why),
      current.found ? h('pre', { class: 'mono' }, current.found) : null,
      h('div', { class: 'fix' }, h('strong', {}, 'Fix'), h('span', {}, current.fix)),
      h(
        'div',
        { class: 'actions' },
        link ? h('a', { class: 'primary', href: link }, 'Open in editor') : null,
        element
          ? h(
              'button',
              { onclick: () => highlight(element, current.message.slice(0, 60)) },
              'Highlight on page'
            )
          : null,
        h('button', { onclick: () => copy(asText(current), 'Copied') }, 'Copy for agent')
      )
    )

    return h('div', { class: 'issues' }, toolbar, h('div', { class: 'split' }, list, detail))
  }

  // ---- Timeline

  function resultOf(entry) {
    if (entry.status === 'pending') return h('span', { class: 'dim' }, '…')
    if (entry.status === 'failed') return h('span', { class: 'bad' }, 'failed')
    if (entry.status === 'replaced')
      return h('span', { class: 'warn' }, `${plural(entry.replaced.length, 'element')} replaced`)
    return h('span', { class: 'good' }, entry.rendered ? 'morphed' : 'no render')
  }

  function timelineView() {
    if (!state.timeline.length) {
      return h(
        'div',
        { class: 'empty' },
        h('strong', {}, 'No updates yet'),
        h('span', {}, 'Click, type or submit in a Livewire component to see its updates here.')
      )
    }
    const current =
      state.timeline.find((entry) => entry.key === state.pickedEntry) || state.timeline[0]
    const list = h(
      'div',
      { class: 'list' },
      state.timeline.map((entry) =>
        h(
          'button',
          {
            class: `row${entry === current ? ' active' : ''}`,
            onclick: () => {
              state.pickedEntry = entry.key
              render()
            },
          },
          h('span', { class: 'mono dim small when' }, time(entry.at)),
          h(
            'span',
            { class: 'row-text' },
            h('span', { class: 'row-title mono' }, entry.action),
            h('span', { class: 'row-where' }, entry.component, ' · ', resultOf(entry))
          ),
          h('span', { class: 'mono dim small' }, entry.ms !== undefined ? `${entry.ms} ms` : '')
        )
      )
    )

    const request = current.request || {}
    const changes = current.diff || []
    const replaced = current.replaced || []
    const detail = h(
      'div',
      { class: 'detail' },
      h('div', { class: 'detail-head' }, h('h2', { class: 'mono' }, current.action)),
      h(
        'div',
        { class: 'mono dim' },
        `${current.component} · wire:id ${current.id} · ${time(current.at)}`,
        current.restored ? ' · from before the reload' : ''
      ),
      h(
        'div',
        { class: 'metrics' },
        metric('Round trip', current.ms !== undefined ? `${current.ms} ms` : '…'),
        metric('Server', current.serverMs != null ? `${Math.round(current.serverMs)} ms` : '—'),
        metric('Sent', kb(request.up)),
        metric('Received', kb(request.down)),
        metric('HTML', current.rendered ? kb(current.bytes) : 'none')
      ),
      h('h4', {}, 'Snapshot changes'),
      changes.length
        ? h(
            'div',
            { class: 'diff mono' },
            changes.map((change) =>
              h(
                'div',
                {},
                h('span', { class: 'strong' }, change.path),
                '  ',
                h('span', { class: 'bad' }, change.from),
                ' → ',
                h('span', { class: 'good' }, change.to)
              )
            )
          )
        : h('div', { class: 'dim' }, current.status === 'pending' ? '…' : 'Nothing changed'),
      replaced.length
        ? [
            h('h4', {}, 'Elements replaced instead of updated'),
            h(
              'div',
              { class: 'diff mono' },
              replaced.map((item) =>
                h(
                  'div',
                  {},
                  `<${item.tag}> ${item.from} → ${item.to} `,
                  item.el
                    ? h(
                        'button',
                        { class: 'link', onclick: () => highlight(item.el, `<${item.tag}>`) },
                        'highlight'
                      )
                    : null
                )
              )
            ),
          ]
        : null
    )
    return h(
      'div',
      { class: 'issues' },
      h(
        'div',
        { class: 'toolbar' },
        h(
          'span',
          { class: 'dim small' },
          `${plural(state.timeline.length, 'update')} · kept for this tab`
        ),
        h('div', { class: 'grow' }),
        h(
          'button',
          {
            class: 'ghost',
            onclick: () => {
              state.timeline = []
              persistTimeline()
              render()
            },
          },
          'Clear'
        )
      ),
      h('div', { class: 'split' }, list, detail)
    )
  }

  function metric(label, value) {
    return h(
      'div',
      { class: 'metric' },
      h('span', { class: 'dim small' }, label),
      h('b', { class: 'mono' }, value)
    )
  }

  // ---- Components

  function componentsView() {
    const list = components()
    if (!list.length) {
      return h('div', { class: 'empty' }, h('strong', {}, 'No Livewire components on this page'))
    }
    const current = list.find((c) => c.id === state.pickedComponent) || list[0]
    let data = ''
    try {
      data = JSON.stringify(current.canonical ?? current.snapshot?.data ?? {}, null, 2)
    } catch {
      data = '(not serializable)'
    }
    const ids = current.el.querySelectorAll('[id]').length
    return h(
      'div',
      { class: 'split' },
      h(
        'div',
        { class: 'list' },
        list.map((c) =>
          h(
            'button',
            {
              class: `row${c === current ? ' active' : ''}`,
              onclick: () => {
                state.pickedComponent = c.id
                render()
              },
              onmouseenter: () => highlight(c.el, c.name),
            },
            h(
              'span',
              { class: 'row-text' },
              h('span', { class: 'row-title' }, c.name),
              h('span', { class: 'row-where mono' }, c.id)
            )
          )
        )
      ),
      h(
        'div',
        { class: 'detail' },
        h('div', { class: 'detail-head' }, h('h2', {}, current.name)),
        h(
          'div',
          { class: 'mono dim' },
          `wire:id ${current.id} · ${plural(ids, 'element')} with an id`
        ),
        h('pre', { class: 'mono data' }, data),
        h(
          'div',
          { class: 'actions' },
          h('button', { onclick: () => highlight(current.el, current.name) }, 'Highlight on page')
        )
      )
    )
  }

  // ---- Routes

  function patternMatches(pattern, url) {
    const source = pattern
      .split('/')
      .map((part) =>
        part === '*'
          ? '.*'
          : part.startsWith(':')
            ? part.endsWith('?')
              ? '[^/]*'
              : '[^/]+'
            : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      )
      .join('/')
    return new RegExp(`^${source}/?$`).test(url)
  }

  function routesView() {
    if (!state.routes) {
      return h(
        'div',
        { class: 'empty' },
        state.routesError ? h('strong', {}, state.routesError) : 'Loading…'
      )
    }
    const filter = state.routeFilter.trim().toLowerCase()
    const hidden = state.routes.filter((route) => route.internal).length
    const rows = state.routes
      .filter((route) => state.showInternal || !route.internal)
      .filter(
        (route) =>
          !filter ||
          [route.pattern, route.name, route.handler, route.middleware.join(' ')].some((text) =>
            text.toLowerCase().includes(filter)
          )
      )
    return h(
      'div',
      { class: 'issues' },
      h(
        'div',
        { class: 'toolbar' },
        h('input', {
          'class': 'field',
          'data-key': 'route-filter',
          'type': 'search',
          'placeholder': 'Filter by pattern, name, handler or middleware',
          'aria-label': 'Filter routes',
          'value': state.routeFilter,
          'oninput': (event) => {
            state.routeFilter = event.target.value
            render()
          },
        }),
        h(
          'label',
          { class: 'check' },
          h('input', {
            type: 'checkbox',
            checked: state.showInternal,
            onchange: (event) => {
              state.showInternal = event.target.checked
              render()
            },
          }),
          `Livewire and devtools routes (${hidden})`
        ),
        h('div', { class: 'grow' }),
        h('button', { class: 'ghost', onclick: loadRoutes }, 'Refresh')
      ),
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          {},
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              ['Method', 'Pattern', 'Name', 'Handler', 'Middleware', 'livewire:doctor'].map(
                (label) => h('th', {}, label)
              )
            )
          ),
          h(
            'tbody',
            {},
            rows.map((route) => {
              const current = route.methods.includes('GET') && patternMatches(route.pattern, path())
              const link = route.file ? editorUrl(route.file, 1) : null
              return h(
                'tr',
                { class: current ? 'current' : '' },
                h('td', { class: 'mono method' }, route.methods.join(', ')),
                h(
                  'td',
                  { class: 'mono strong' },
                  route.pattern,
                  current ? h('span', { class: 'here' }, 'this page') : null
                ),
                h('td', { class: 'mono' }, route.name || h('span', { class: 'dim' }, '—')),
                h(
                  'td',
                  { class: 'mono' },
                  link ? h('a', { href: link, title: route.file }, route.handler) : route.handler
                ),
                h('td', { class: 'mono dim' }, route.middleware.join(', ') || '—'),
                h(
                  'td',
                  { class: route.doctor.visited ? 'good small' : 'dim small' },
                  route.doctor.visited ? 'visited' : `skipped · ${route.doctor.reason}`
                )
              )
            })
          )
        ),
        rows.length ? null : h('div', { class: 'empty' }, 'No route matches the filter')
      )
    )
  }

  // ---- Commands

  function commandsView() {
    const data = state.commands
    if (!data) {
      return h(
        'div',
        { class: 'empty' },
        state.commandsError ? h('strong', {}, state.commandsError) : 'Loading…'
      )
    }
    const run = data.runs.find((item) => item.id === state.pickedRun) || data.runs[0]
    const running = Boolean(data.running)
    const left = h(
      'div',
      { class: 'list padded' },
      data.commands.map((command) =>
        h(
          'div',
          { class: 'command' },
          h(
            'div',
            { class: 'card-head' },
            h('span', { class: 'mono strong' }, command.name),
            command.source && command.source !== CORE_SOURCE
              ? h('span', { class: 'tab-source mono' }, command.source)
              : null
          ),
          h('div', { class: 'dim small' }, command.description),
          command.args.map((arg) =>
            h('input', {
              'class': 'field',
              'data-key': `arg:${command.name}:${arg.name}`,
              'aria-label': `${command.name} ${arg.name}`,
              'placeholder': arg.placeholder || arg.name,
              'value': state.commandArgs[`${command.name}:${arg.name}`] || '',
              'oninput': (event) => {
                state.commandArgs[`${command.name}:${arg.name}`] = event.target.value
              },
            })
          ),
          h(
            'div',
            { class: 'actions' },
            command.variants.length
              ? command.variants.map((variant) =>
                  h(
                    'button',
                    {
                      class: variant.index === 0 ? 'primary' : '',
                      disabled: running,
                      onclick: () => runFromPanel(command, variant),
                    },
                    variant.label
                  )
                )
              : h(
                  'button',
                  { class: 'primary', disabled: running, onclick: () => runFromPanel(command) },
                  'Run'
                )
          )
        )
      ),
      h(
        'div',
        { class: 'dim small' },
        'Runs as node ace in the dev server’s folder. Only from this machine, or with the token the dev server prints. Commands that change files ask first.'
      )
    )
    const right = h(
      'div',
      { class: 'detail terminal' },
      run
        ? [
            h(
              'div',
              { class: 'toolbar' },
              h('span', {
                class: `dot ${run.endedAt ? (run.exitCode === 0 ? 'ok' : 'bad') : 'busy'}`,
              }),
              h(
                'span',
                { class: 'mono small' },
                `$ node ace ${run.argv.join(' ')} · `,
                run.endedAt ? `exit code ${run.exitCode}` : 'running…'
              ),
              h('div', { class: 'grow' }),
              data.runs.length > 1
                ? h(
                    'select',
                    {
                      'class': 'field small',
                      'aria-label': 'Earlier runs',
                      'onchange': (event) => {
                        state.pickedRun = event.target.value
                        render()
                      },
                    },
                    data.runs.map((item) =>
                      h(
                        'option',
                        { value: item.id, selected: item.id === run.id },
                        `${item.name} · ${time(new Date(item.startedAt))}`
                      )
                    )
                  )
                : null,
              run.endedAt
                ? null
                : h(
                    'button',
                    { class: 'ghost', onclick: () => rpc('livewire:commands.stop') },
                    'Stop'
                  ),
              h(
                'button',
                { class: 'ghost', onclick: () => copy(run.output, 'Copied output') },
                'Copy'
              )
            ),
            h('pre', { 'class': 'mono output', 'data-key': 'command-output' }, run.output || ' '),
          ]
        : h('div', { class: 'empty' }, 'Run a command to see its output here.')
    )
    return h('div', { class: 'split' }, left, right)
  }

  // ---- Panel

  function body() {
    const tab = state.tabs.find((item) => item.id === state.tab) || state.tabs[0]
    if (!tab) return h('div', { class: 'empty' })
    if (!tab.builtin) return externalView(tab)
    if (tab.id === 'overview') return overviewView()
    if (tab.id === 'timeline') return timelineView()
    if (tab.id === 'components') return componentsView()
    if (tab.id === 'routes') return routesView()
    if (tab.id === 'commands') return commandsView()
    return issuesView()
  }

  function panel() {
    return h(
      'section',
      { 'class': 'panel', 'aria-label': 'Livewire devtools' },
      h(
        'header',
        {},
        h('div', { class: 'brand' }, bolt(), 'Livewire'),
        h('nav', { 'class': 'tabs', 'aria-label': 'Devtools tabs' }, tabs()),
        h('div', { class: 'grow' }),
        h(
          'span',
          { class: `status ${state.connected ? 'on' : 'off'}` },
          state.connected ? 'live' : 'reconnecting…'
        ),
        h(
          'button',
          { 'class': 'icon', 'aria-label': 'Minimize', 'onclick': () => toggle(false) },
          '–'
        )
      ),
      body()
    )
  }

  let toastTimer
  function copy(text, message) {
    navigator.clipboard?.writeText(text).then(
      () => toast(message),
      () => toast('Copy failed')
    )
  }
  function toast(message) {
    root.querySelector('.toast')?.remove()
    root.append(h('div', { class: 'toast' }, message))
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => root.querySelector('.toast')?.remove(), 1800)
  }

  function render() {
    // Keep scroll positions and the focused field across redraws
    const scrolls = [
      ...view.querySelectorAll('.list, .detail, .scroll, .table-wrap, pre.output'),
    ].map((el) => [
      el.className,
      el.scrollTop,
      el.scrollHeight - el.clientHeight - el.scrollTop < 8,
    ])
    const active = root.activeElement
    const focusKey = active?.dataset?.key
    const selection =
      focusKey && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null

    view.replaceChildren(state.open ? panel() : pill())

    const restored = [...view.querySelectorAll('.list, .detail, .scroll, .table-wrap, pre.output')]
    restored.forEach((el, index) => {
      const previous = scrolls[index]
      if (!previous || previous[0] !== el.className) return
      el.scrollTop = el.matches('pre.output') && previous[2] ? el.scrollHeight : previous[1]
    })
    if (focusKey) {
      const field = view.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)
      if (field) {
        field.focus()
        if (selection) {
          try {
            field.setSelectionRange(selection[0], selection[1])
          } catch {}
        }
      }
    }
  }

  function toggle(open) {
    state.open = open
    if (open) state.pulse = false
    persist()
    render()
    refreshTab()
  }

  /**
   * A modal <dialog> makes the rest of the page inert, the panel included:
   * while one is open the panel moves into it, and back to <body> after.
   */
  function place() {
    const modals = [...document.querySelectorAll('dialog')].filter((dialog) => {
      try {
        return dialog.matches(':modal')
      } catch {
        return false
      }
    })
    const target = modals[modals.length - 1] || document.body
    if (host.parentNode !== target) target.append(host)
  }

  function mount() {
    place()
    if (!mount.watching) {
      mount.watching = true
      setInterval(place, 300)
      loadTabs()
    }
    trackLivewire()
    connect()
    render()
  }

  window.__livewireDevtools = { mount, state, toggle, rpc, on, openTab: pickTab }

  document.addEventListener('keydown', (event) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyL') toggle(!state.open)
  })
  document.addEventListener('livewire:init', trackLivewire)
  document.addEventListener('livewire:navigated', () => {
    mount()
    setTimeout(() => {
      render()
      refreshTab()
    }, 0)
  })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount)
  else mount()

  function CSS_TEXT() {
    return `
:host { all: initial; }
* { box-sizing: border-box; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.dim { color: #A8A29E; }
.small { font-size: 12px; }
.grow { flex: 1; }
button, input, select { font: inherit; color: inherit; }
a { color: #FDBA74; }
svg { width: 16px; height: 16px; fill: none; stroke: #FB923C; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }

.pill { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: flex; align-items: center; gap: 8px;
  height: 38px; padding: 0 12px 0 11px; border: 0; border-radius: 999px; background: #1C1917; color: #FAFAF9;
  font: 600 13px/1 system-ui, -apple-system, sans-serif; cursor: pointer; box-shadow: 0 8px 24px rgba(28,25,23,.28); }
.pill:hover { background: #292524; }
.pill.pulse { animation: pulse 1.2s ease-in-out 3; }
@keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(220,38,38,.35), 0 8px 24px rgba(28,25,23,.28); } }
.count { min-width: 20px; padding: 3px 7px; border-radius: 999px; font-size: 12px; text-align: center; }
.count.error { background: #DC2626; color: #FFF; }
.count.warning { background: #D97706; color: #1C1917; }
.count.ok { background: #166534; color: #DCFCE7; }

.panel { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483646; height: min(440px, 60vh); display: flex;
  flex-direction: column; background: #1C1917; color: #E7E5E4; border-top: 3px solid #E8430E;
  font: 13px/1.45 system-ui, -apple-system, sans-serif; box-shadow: 0 -8px 24px rgba(0,0,0,.25); }
header { height: 44px; flex-shrink: 0; display: flex; align-items: center; gap: 4px; padding: 0 10px 0 14px; border-bottom: 1px solid #2E2A27; }
.brand { display: flex; align-items: center; gap: 7px; margin-right: 12px; font-weight: 700; color: #FAFAF9; }
.tabs { display: flex; align-items: center; gap: 2px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tab { display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent; color: #A8A29E; cursor: pointer; white-space: nowrap; }
.tab:hover { color: #FAFAF9; }
.tab.active { background: #2E2A27; color: #FAFAF9; }
.tab-count { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: #3A3532; color: #D6D3D1; }
.tab-source { font-size: 10.5px; padding: 1px 6px; border-radius: 6px; border: 1px solid #57534E; color: #A8A29E; white-space: nowrap; }
.tab-sep { width: 1px; height: 20px; margin: 0 6px; background: #44403C; flex-shrink: 0; }
.status { font-size: 11.5px; margin-right: 8px; white-space: nowrap; }
.status.on { color: #86EFAC; } .status.off { color: #FCA5A5; }
.icon { width: 30px; height: 30px; border: 0; border-radius: 8px; background: #2E2A27; cursor: pointer; font-size: 16px; flex-shrink: 0; }
.icon:hover { background: #3A3532; }

.issues, .external, .scroll { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.scroll { overflow: auto; }
.external { overflow: auto; }
.toolbar { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #2E2A27; flex-shrink: 0; }
.segmented { display: flex; padding: 2px; border-radius: 8px; background: #2E2A27; }
.segmented button { height: 24px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: #A8A29E; cursor: pointer; font-size: 12px; }
.segmented button.active { background: #44403C; color: #FAFAF9; }
.ghost { height: 26px; padding: 0 10px; border: 1px solid #3A3532; border-radius: 7px; background: transparent; color: #D6D3D1; cursor: pointer; font-size: 12px; }
.ghost:hover { background: #2E2A27; }
.field { height: 28px; padding: 0 9px; border: 1px solid #44403C; border-radius: 7px; background: #0F0D0C; color: #FAFAF9; font-size: 12.5px; min-width: 0; }
.field[type=search] { width: min(340px, 40vw); }
.field.small { height: 26px; font-size: 12px; }
.check { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #A8A29E; }

.split { flex: 1; display: flex; min-height: 0; }
.list { width: min(460px, 42%); flex-shrink: 0; overflow: auto; border-right: 1px solid #2E2A27; }
.list.padded { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.row { width: 100%; display: flex; align-items: flex-start; gap: 10px; padding: 10px 14px; border: 0; border-bottom: 1px solid #262220;
  background: transparent; text-align: left; cursor: pointer; }
.row:hover { background: #24201E; }
.row.active { background: #2E2A27; box-shadow: inset 3px 0 0 #E8430E; }
.row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.row-title { font-weight: 600; color: #FAFAF9; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-where { font-size: 11.5px; color: #A8A29E; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.when { width: 60px; flex-shrink: 0; margin-top: 2px; }
.times { font-size: 11px; color: #A8A29E; }
.level { flex-shrink: 0; margin-top: 1px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; padding: 2px 6px; border-radius: 5px; }
.level.error { background: #7F1D1D; color: #FECACA; }
.level.warning { background: #78350F; color: #FDE68A; }

.detail { flex: 1; min-width: 0; overflow: auto; padding: 14px 20px; display: flex; flex-direction: column; gap: 10px; }
.detail.terminal { padding: 0; gap: 0; }
.detail-head { display: flex; align-items: center; gap: 10px; }
h2 { margin: 0; font-size: 15px; color: #FAFAF9; }
h3 { margin: 0; font-size: 13px; color: #FAFAF9; }
h4 { margin: 6px 0 0; font-size: 12px; color: #D6D3D1; text-transform: uppercase; letter-spacing: .04em; }
p { margin: 0; color: #D6D3D1; max-width: 760px; }
pre { margin: 0; padding: 10px 12px; border-radius: 8px; background: #0F0D0C; border: 1px solid #2E2A27; font-size: 12px; color: #E7E5E4; white-space: pre-wrap; word-break: break-word; }
pre.data { white-space: pre; overflow: auto; max-height: 100%; }
pre.output { flex: 1; border: 0; border-radius: 0; overflow: auto; line-height: 1.55; }
.fix { display: flex; gap: 10px; }
.fix strong { color: #FB923C; font-size: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.actions a, .actions button { display: inline-flex; align-items: center; height: 30px; padding: 0 12px; border: 0; border-radius: 999px;
  background: #2E2A27; color: #E7E5E4; font-size: 12.5px; text-decoration: none; cursor: pointer; }
.actions a:hover, .actions button:hover { background: #3A3532; }
.actions .primary { background: #E8430E; color: #FFF; font-weight: 600; }
.actions .primary:hover { background: #C2410C; }
.actions button[disabled] { opacity: .5; cursor: not-allowed; }
.link { padding: 0; border: 0; background: none; color: #FDBA74; cursor: pointer; text-decoration: underline; font-size: 12px; }

.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; padding: 12px; align-content: start; }
.card { border: 1px solid #2E2A27; border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-foot { border-top: 1px solid #2E2A27; padding-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.kv { display: flex; justify-content: space-between; gap: 10px; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.stats b { display: block; font-size: 20px; color: #FAFAF9; }
.stats span { font-size: 11.5px; color: #A8A29E; }
.lines { display: flex; flex-direction: column; gap: 3px; font-size: 12px; word-break: break-all; }
.item { display: flex; gap: 8px; align-items: baseline; }
.item .mark { width: 14px; flex-shrink: 0; text-align: center; font-weight: 700; }
.item.ok .mark { color: #86EFAC; } .item.info .mark { color: #93C5FD; }
.item.warning .mark { color: #FCD34D; } .item.error .mark { color: #FCA5A5; }
.metrics { display: flex; flex-wrap: wrap; gap: 8px; }
.metric { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; border: 1px solid #2E2A27; border-radius: 10px; min-width: 96px; }
.metric b { color: #FAFAF9; font-weight: 600; }
.diff { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; background: #0F0D0C; border: 1px solid #2E2A27; font-size: 12px; word-break: break-word; }
.command { border: 1px solid #2E2A27; border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.dot.ok { background: #86EFAC; } .dot.bad { background: #FCA5A5; } .dot.busy { background: #FCD34D; }

.table-wrap { flex: 1; overflow: auto; }
table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
th { position: sticky; top: 0; background: #1C1917; text-align: left; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: #A8A29E; padding: 7px 12px; border-bottom: 1px solid #2E2A27; }
td { padding: 6px 12px; border-bottom: 1px solid #262220; vertical-align: top; }
tr.current td { background: #2E2A27; }
td.method { color: #86EFAC; white-space: nowrap; }
.here { margin-left: 8px; font-size: 10.5px; padding: 1px 6px; border-radius: 6px; background: #E8430E; color: #FFF; font-family: system-ui, sans-serif; }

.strong { font-weight: 600; color: #FAFAF9; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #D6D3D1; }
.good { color: #86EFAC; } .bad { color: #FCA5A5; } .warn { color: #FCD34D; }

.empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 20px; color: #A8A29E; text-align: center; }
.empty strong { color: #FAFAF9; }
.highlight { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid #E8430E; border-radius: 6px; background: rgba(232,67,14,.10); }
.highlight span { position: absolute; top: -22px; left: -2px; padding: 2px 7px; border-radius: 5px; background: #E8430E; color: #FFF; font: 600 11px/1.4 system-ui, sans-serif; white-space: nowrap; }
.toast { position: fixed; z-index: 2147483647; right: 16px; bottom: 16px; padding: 8px 12px; border-radius: 8px; background: #FAFAF9; color: #1C1917; font: 600 12px/1.4 system-ui, sans-serif; }
`
  }
})()
