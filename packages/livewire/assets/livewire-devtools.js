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
    { id: 'history', title: 'History', order: 35, source: 'adonisjs-livewire', builtin: true },
    { id: 'recorder', title: 'Recorder', order: 38, source: 'adonisjs-livewire', builtin: true },
    {
      id: 'components',
      title: 'Components',
      order: 40,
      source: 'adonisjs-livewire',
      builtin: true,
    },
    { id: 'a11y', title: 'Accessibility', order: 45, source: 'adonisjs-livewire', builtin: true },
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
    pageProfile: false,
    inspecting: false,
    inspected: null,
    meta: {},
    edits: {},
    editErrors: {},
    a11y: { info: null, running: false, result: null, error: null, picked: null, auto: false },
    recorder: restoreRecorder(),
    history: {
      filter: { q: '', kind: '', errors: false, slow: false, repeated: false },
      result: null,
      error: null,
      picked: null,
      loading: false,
    },
  }

  const persist = () =>
    sessionStorage.setItem(
      STORE,
      JSON.stringify({ open: state.open, tab: state.tab, scope: state.scope })
    )

  /**
   * Panel height in pixels, dragged from the panel's top edge. Kept in
   * localStorage so it outlives the tab, like a browser's own devtools.
   * null means the default size from the stylesheet.
   */
  const HEIGHT_STORE = 'livewire-devtools:height'
  const MIN_HEIGHT = 160
  const maxHeight = () => Math.max(MIN_HEIGHT, window.innerHeight - 40)
  const clampHeight = (px) => Math.round(Math.min(Math.max(px, MIN_HEIGHT), maxHeight()))
  let panelHeight = (() => {
    const stored = Number(localStorage.getItem(HEIGHT_STORE))
    return Number.isFinite(stored) && stored > 0 ? stored : null
  })()

  function setPanelHeight(px, save = true) {
    panelHeight = px === null ? null : clampHeight(px)
    const el = view.querySelector('.panel')
    if (el) {
      el.style.height = panelHeight === null ? '' : `${panelHeight}px`
      el.querySelector('.resize')?.setAttribute(
        'aria-valuenow',
        String(Math.round(el.getBoundingClientRect().height))
      )
    }
    if (!save) return
    if (panelHeight === null) localStorage.removeItem(HEIGHT_STORE)
    else localStorage.setItem(HEIGHT_STORE, String(panelHeight))
  }

  function startResize(event) {
    if (event.button !== 0) return
    event.preventDefault()
    const startY = event.clientY
    const startHeight = view.querySelector('.panel').getBoundingClientRect().height
    document.documentElement.style.cursor = 'ns-resize'
    document.documentElement.style.userSelect = 'none'
    // Listen on window: a redraw can replace the handle mid-drag
    const move = (e) => setPanelHeight(startHeight + (startY - e.clientY), false)
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.documentElement.style.cursor = ''
      document.documentElement.style.userSelect = ''
      setPanelHeight(panelHeight)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  function resizeKey(event) {
    const current = view.querySelector('.panel').getBoundingClientRect().height
    const step = event.shiftKey ? 100 : 20
    const next = {
      ArrowUp: current + step,
      ArrowDown: current - step,
      Home: maxHeight(),
      End: MIN_HEIGHT,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setPanelHeight(next)
  }

  const RECORDER_STORE = 'livewire-devtools:recorder'
  const REPLAY_STORE = 'livewire-devtools:replay'
  /** A recording in progress survives a reload of the same page. */
  function restoreRecorder() {
    const base = {
      recording: false,
      url: null,
      steps: [],
      name: '',
      list: null,
      error: null,
      picked: null,
      detail: null,
      test: null,
      replay: null,
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(RECORDER_STORE) || 'null')
      if (saved?.recording && saved.url === location.pathname + location.search)
        return { ...base, recording: true, url: saved.url, steps: saved.steps || [] }
    } catch {}
    return base
  }
  function persistRecorder() {
    const { recording, url, steps } = state.recorder
    try {
      if (recording)
        sessionStorage.setItem(RECORDER_STORE, JSON.stringify({ recording, url, steps }))
      else sessionStorage.removeItem(RECORDER_STORE)
    } catch {}
  }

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
          .map(({ before, replaced, lost, ...entry }) => ({
            ...entry,
            replaced: (replaced || []).map(({ el, ...item }) => item),
            lost: (lost || []).map(({ el, ...item }) => item),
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
  const plural = (n, word) =>
    `${n} ${n === 1 ? word : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`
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
  const rowKey = (el) => el.parentElement?.closest?.('[wire\\:key]')?.getAttribute('wire:key') ?? ''
  const signature = (el) =>
    [
      rowKey(el),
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

  // ---- State an update threw away: an open menu, the focus, a typed value

  const stateful = new Map() // component id -> [{ el, key, states }]
  const keyOf = (el) =>
    el.getAttribute('wire:key') ||
    el.id ||
    `${rowKey(el)}|${signature(el)}|${el.getAttribute('name') || ''}`

  function statesOf(el) {
    const states = []
    if (el.hasAttribute('open') || el.matches?.(':popover-open')) states.push('open')
    else if (el.getAttribute('aria-expanded') === 'true') states.push('expanded')
    if (el === document.activeElement) states.push('focus')
    if (
      (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') &&
      el.type !== 'hidden' &&
      el.value !== el.defaultValue &&
      !el.hasAttribute('wire:model') &&
      ![...el.attributes].some((attr) => attr.name.startsWith('wire:model'))
    )
      states.push('typed value')
    return states
  }

  /** Before a morph: elements of the component with state the browser gave them. */
  function rememberState(componentId, el) {
    const records = []
    const candidates = el.querySelectorAll(
      '[open], [aria-expanded="true"], input, textarea, [popover]'
    )
    for (const node of [...candidates, document.activeElement]) {
      if (!node || node.nodeType !== 1 || !el.contains(node) || host.contains(node)) continue
      const states = statesOf(node)
      if (states.length) records.push({ el: node, key: keyOf(node), states })
    }
    stateful.set(componentId, records)
  }

  /**
   * After a morph: state lost because the element was thrown away and a new one put in its
   * place. Elements the update removed for good, or whose new copy kept the state, are fine.
   */
  function lostStateIn(componentId, componentEl) {
    const records = stateful.get(componentId) || []
    stateful.delete(componentId)
    const lost = []
    for (const record of records) {
      if (record.el.isConnected) continue
      const fresh = [...componentEl.querySelectorAll(record.el.tagName)].find(
        (node) => keyOf(node) === record.key
      )
      if (!fresh) continue
      const kept = statesOf(fresh)
      const gone = record.states.filter(
        (state) => !kept.includes(state) && !(state === 'expanded' && kept.includes('open'))
      )
      if (gone.length)
        lost.push({
          tag: record.el.tagName.toLowerCase(),
          id: record.el.id || fresh.id || '',
          key: record.el.getAttribute('wire:key') || '',
          states: gone,
          el: fresh,
        })
    }
    // Report the outermost elements only: their children went with them
    return lost.filter(
      (item) => !lost.some((other) => other !== item && other.el.contains(item.el))
    )
  }

  const describeLost = (item) =>
    `<${item.tag}${item.id ? ` id="${item.id}"` : item.key ? ` wire:key="${item.key}"` : ''}>`

  /** Sends what an update threw away to the Issues tab (and the terminal). */
  function reportLostState(entry, lost) {
    const issues = lost.map((item) => ({
      rule: 'livewire/recreated-element',
      level: 'warning',
      message: `${describeLost(item)} lost its ${item.states.join(' and ')} on an update`,
      found: describeLost(item),
      component: entry.component,
      action: entry.action,
      url: location.pathname + location.search,
    }))
    rpc('livewire:issues.browser', { issues }).catch(() => {})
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
      if (!component) return
      before.set(component.id, [...el.querySelectorAll('[id]')])
      rememberState(component.id, el)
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
        request.serverId = response?.headers?.get?.('x-livewire-devtools-request') || null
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
      const step = recordStep(component, commit, entry.before)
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
          rerunAxeSoon()
          entry.lost = lostStateIn(component.id, component.el)
          if (entry.lost.length) {
            entry.status = 'replaced'
            reportLostState(entry, entry.lost)
          }
          entry.diff = diff(entry.before, clone(component.canonical ?? component.snapshot?.data))
          if (step) {
            step.after = clone(component.canonical ?? component.snapshot?.data)
            persistRecorder()
          }
          delete entry.before
          persistTimeline()
          render()
        }, 0)
      })
      fail(() => {
        if (step) step.failed = true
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
    else if (state.tab === 'a11y' && !state.a11y.info) loadA11y()
    else if (state.tab === 'history') loadHistory()
    else if (state.tab === 'recorder') loadRecordings()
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
    if (id === 'a11y') return state.a11y.result ? state.a11y.result.violations.length : null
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
              h('div', {}, h('span', { class: 'dim' }, 'components '), components().length),
              data.page
                ? h(
                    'div',
                    {},
                    h('span', { class: 'dim' }, 'server '),
                    `${msText(data.page.summary.duration ?? 0)} · ${plural(data.page.summary.queries, 'query')} ${msText(data.page.summary.queryTime)}`,
                    data.page.summary.repeated
                      ? h('span', { class: 'warn' }, ` · ${data.page.summary.repeated} N+1`)
                      : null,
                    data.page.summary.slow
                      ? h('span', { class: 'warn' }, ` · ${data.page.summary.slow} slow`)
                      : null
                  )
                : null
            )
          : h('div', { class: 'dim' }, `No route matches ${path()}`),
        h(
          'div',
          { class: 'actions' },
          request?.file ? h('a', { href: editorUrl(request.file, 1) }, 'Open handler') : null,
          data.page
            ? h(
                'button',
                {
                  onclick: () => {
                    state.pageProfile = !state.pageProfile
                    render()
                  },
                },
                state.pageProfile ? 'Hide server details' : 'Server details'
              )
            : null,
          h('button', { onclick: () => pickTab('routes') }, 'All routes')
        ),
        data.page && state.pageProfile
          ? h(
              'div',
              { class: 'page-profile' },
              data.page.components.map((record) => [
                h('div', { class: 'mono small' }, `${record.name} · ${msText(record.total)}`),
                lifecycleView(record),
              ]),
              h('h4', {}, 'Queries'),
              queriesView({ ...data.page, queriesOn: data.queries })
            )
          : null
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
    if (entry.lost?.length)
      return h('span', { class: 'warn' }, `${plural(entry.lost.length, 'element')} lost state`)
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
          h(
            'span',
            { class: 'row-side' },
            h('span', { class: 'mono dim small' }, entry.ms !== undefined ? `${entry.ms} ms` : ''),
            serverBadge(entry)
          )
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
        : null,
      current.lost?.length
        ? [
            h('h4', {}, 'State lost in this update'),
            h(
              'div',
              { class: 'diff mono' },
              current.lost.map((item) =>
                h(
                  'div',
                  {},
                  `${describeLost(item)} lost its ${item.states.join(' and ')} `,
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
            h(
              'div',
              { class: 'dim small' },
              'Livewire threw these elements away and put new ones in their place. Give them a fixed id or a wire:key, or keep the state on the server (an entangled property).'
            ),
          ]
        : null,
      serverView(current)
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

  // ------------------------------------------------ server side of requests

  const profiles = new Map() // server request id -> profile | { error } | 'loading'
  function profileOf(id) {
    if (!id) return null
    const known = profiles.get(id)
    if (known) return known === 'loading' ? null : known
    profiles.set(id, 'loading')
    rpc('livewire:requests.get', { id })
      .then((profile) => profiles.set(id, profile))
      .catch((error) => profiles.set(id, { error: error.message }))
      .finally(render)
    return null
  }

  const PHASES = ['mount', 'hydrate', 'update', 'call', 'render', 'dehydrate']
  const msText = (value) => (value < 1 ? `${value.toFixed(2)} ms` : `${Math.round(value)} ms`)

  /** Bars of the lifecycle phases of one component. */
  function lifecycleView(record) {
    const total = Math.max(record.total, 0.01)
    return h(
      'div',
      { class: 'phases' },
      h(
        'div',
        { class: 'phase-bar' },
        PHASES.filter((phase) => record.phases[phase] !== undefined).map((phase) =>
          h('span', {
            class: `phase ${phase}`,
            style: `width:${Math.max((record.phases[phase] / total) * 100, 0.5)}%`,
            title: `${phase} ${msText(record.phases[phase])}`,
          })
        )
      ),
      h(
        'div',
        { class: 'phase-legend mono small' },
        PHASES.filter((phase) => record.phases[phase] !== undefined).map((phase) =>
          h(
            'span',
            {},
            h('i', { class: `phase ${phase}` }),
            `${phase} ${msText(record.phases[phase])}`
          )
        )
      )
    )
  }

  /** Queries of a request, with N+1 and slow ones flagged. */
  function queriesView(profile) {
    if (profile.queriesOn === false && !profile.queries.length)
      return h(
        'div',
        { class: 'dim' },
        'Queries are not reported: set ',
        h('span', { class: 'mono' }, 'debug: true'),
        ' on the connection in config/database.ts (and keep ',
        h('span', { class: 'mono' }, 'useAsyncLocalStorage: true'),
        ' in config/app.ts).'
      )
    if (!profile.queries.length) return h('div', { class: 'dim' }, 'No queries')
    const slow = profile.thresholds.slow
    return [
      profile.repeated.map((group) =>
        h(
          'div',
          { class: 'query-warn' },
          h('strong', {}, `N+1: ${group.count} times · ${msText(group.duration)}`),
          h('div', { class: 'mono small' }, group.sql)
        )
      ),
      h(
        'div',
        { class: 'queries' },
        profile.queries.map((query) =>
          h(
            'div',
            {
              class: `query${query.duration >= slow ? ' slow' : ''}${query.error ? ' failed' : ''}`,
            },
            h('span', { class: 'mono query-ms' }, msText(query.duration)),
            h(
              'span',
              { class: 'query-text' },
              h('span', { class: 'mono' }, query.sql),
              h(
                'span',
                { class: 'dim small' },
                [
                  query.model,
                  query.method,
                  query.connection,
                  Array.isArray(query.bindings)
                    ? JSON.stringify(query.bindings)
                    : query.bindings
                      ? `${plural(query.bindings, 'binding')} hidden`
                      : null,
                  query.inTransaction ? 'in transaction' : null,
                  query.error ? `error: ${query.error}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              )
            ),
            h(
              'button',
              { class: 'link small', onclick: () => copy(query.sql, 'SQL copied') },
              'copy'
            )
          )
        )
      ),
      profile.droppedQueries
        ? h('div', { class: 'dim small' }, `${profile.droppedQueries} more not kept`)
        : null,
    ]
  }

  /** `12 q` under a Timeline row once its request was loaded; amber with N+1 or slow ones. */
  function serverBadge(entry) {
    const profile = profiles.get(entry.request?.serverId)
    if (!profile || profile === 'loading' || profile.error) return null
    const { queries, slow, repeated } = profile.summary
    return h(
      'span',
      {
        class: `mono small ${slow || repeated ? 'warn' : 'dim'}`,
        title: `${plural(queries, 'query')}${repeated ? `, ${repeated} N+1` : ''}${slow ? `, ${slow} slow` : ''}`,
      },
      `${queries} q`
    )
  }

  /** Lifecycle and queries the server recorded for a Timeline entry. */
  function serverView(entry) {
    const id = entry.request?.serverId
    if (!id) return null
    const profile = profileOf(id)
    if (!profile) return [h('h4', {}, 'Server'), h('div', { class: 'dim' }, 'Loading…')]
    if (profile.error) return [h('h4', {}, 'Server'), h('div', { class: 'dim' }, profile.error)]
    const mine = profile.components.find((item) => item.id === entry.id)
    const others = profile.components.filter((item) => item !== mine)
    const summary = profile.summary
    return [
      mine ? [h('h4', {}, 'Lifecycle'), lifecycleView(mine)] : null,
      others.length
        ? h(
            'div',
            { class: 'dim small' },
            `Same request: ${others.map((item) => `${item.name} ${msText(item.total)}`).join(', ')}`
          )
        : null,
      h(
        'h4',
        {},
        `Queries · ${summary.queries} · ${msText(summary.queryTime)}`,
        summary.slow ? h('span', { class: 'warn' }, ` · ${summary.slow} slow`) : null,
        summary.repeated ? h('span', { class: 'warn' }, ` · ${summary.repeated} N+1`) : null
      ),
      queriesView(profile),
    ]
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

  // ---- Inspector: from an element on the page to the templates and components around it

  const SOURCE = 'data-dev-src'
  const splitSource = (value) => {
    const at = value.lastIndexOf(':')
    return at > 0 ? { file: value.slice(0, at), line: Number(value.slice(at + 1)) || 1 } : null
  }

  /** The templates and Livewire components an element sits in, innermost first. */
  function chainOf(el) {
    const chain = []
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      if (node === host) break
      const source = node.getAttribute(SOURCE)
      if (source) {
        const at = splitSource(source)
        if (at) chain.push({ kind: 'template', ...at, el: node })
      }
      const id = node.getAttribute('wire:id')
      if (id) {
        const component = components().find((item) => item.id === id)
        chain.push({ kind: 'component', id, name: component?.name || '?', el: node })
      }
    }
    return chain
  }

  const describe = (el) =>
    `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${
      typeof el.className === 'string' && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : ''
    }>`

  let inspectHover = null
  function inspectAt(event) {
    const el = event.composedPath?.()[0] || event.target
    if (!el || el.nodeType !== 1 || el === host || host.contains(el)) return null
    return el
  }
  function onInspectMove(event) {
    const el = inspectAt(event)
    if (!el || el === inspectHover) return
    inspectHover = el
    const nearest = chainOf(el)[0]
    const label = nearest
      ? nearest.kind === 'template'
        ? `${nearest.file.split('/').pop()}:${nearest.line}`
        : nearest.name
      : describe(el)
    clearHighlight()
    const r = el.getBoundingClientRect()
    overlay = h('div', { class: 'highlight inspecting' }, h('span', {}, label))
    Object.assign(overlay.style, {
      top: `${r.top - 2}px`,
      left: `${r.left - 2}px`,
      width: `${r.width + 4}px`,
      height: `${r.height + 4}px`,
    })
    root.append(overlay)
  }
  function onInspectClick(event) {
    const el = inspectAt(event)
    if (!el) return
    event.preventDefault()
    event.stopPropagation()
    stopInspecting()
    state.inspected = { el, label: describe(el), chain: chainOf(el) }
    const component = state.inspected.chain.find((item) => item.kind === 'component')
    if (component) state.pickedComponent = component.id
    state.tab = 'components'
    persist()
    toggle(true)
  }
  function onInspectKey(event) {
    if (event.key === 'Escape') stopInspecting()
  }
  function startInspecting() {
    if (state.inspecting) return
    state.inspecting = true
    document.addEventListener('mousemove', onInspectMove, true)
    document.addEventListener('click', onInspectClick, true)
    document.addEventListener('keydown', onInspectKey, true)
    toast('Click an element · Esc to cancel')
    render()
  }
  function stopInspecting() {
    state.inspecting = false
    inspectHover = null
    document.removeEventListener('mousemove', onInspectMove, true)
    document.removeEventListener('click', onInspectClick, true)
    document.removeEventListener('keydown', onInspectKey, true)
    clearHighlight()
    render()
  }

  const isMac = /Mac|iP(hone|ad)/.test(navigator.platform || navigator.userAgent)
  function inspectToolbar() {
    return h(
      'div',
      { class: 'toolbar' },
      h(
        'button',
        {
          class: `ghost${state.inspecting ? ' active' : ''}`,
          onclick: () => (state.inspecting ? stopInspecting() : startInspecting()),
        },
        state.inspecting ? 'Inspecting… (Esc)' : 'Inspect element'
      ),
      h('span', { class: 'dim small' }, `${isMac ? '⌘' : 'Ctrl'}+Shift+X`),
      h('div', { class: 'grow' })
    )
  }

  function inspectedView() {
    const inspected = state.inspected
    if (!inspected) return null
    return h(
      'div',
      { class: 'inspected' },
      h(
        'div',
        { class: 'card-head' },
        h('span', { class: 'mono strong' }, inspected.label),
        h(
          'button',
          {
            class: 'link small',
            onclick: () => {
              state.inspected = null
              render()
            },
          },
          'close'
        )
      ),
      inspected.chain.length
        ? h(
            'div',
            { class: 'chain' },
            inspected.chain.map((item) =>
              h(
                'div',
                { class: 'chain-item' },
                h(
                  'span',
                  { class: `chip ${item.kind}` },
                  item.kind === 'template' ? 'template' : 'livewire'
                ),
                item.kind === 'template'
                  ? h('span', { class: 'mono' }, `${item.file}:${item.line}`)
                  : h('span', { class: 'mono' }, `${item.name} · ${item.id}`),
                h('span', { class: 'grow' }),
                item.kind === 'template' && editorUrl(item.file, item.line)
                  ? h('a', { class: 'link small', href: editorUrl(item.file, item.line) }, 'open')
                  : null,
                item.kind === 'component'
                  ? h(
                      'button',
                      {
                        class: 'link small',
                        onclick: () => {
                          state.pickedComponent = item.id
                          render()
                        },
                      },
                      'data'
                    )
                  : null,
                h(
                  'button',
                  {
                    class: 'link small',
                    onclick: () => highlight(item.el, item.name || item.file),
                  },
                  'highlight'
                )
              )
            )
          )
        : h(
            'div',
            { class: 'dim small' },
            'No template or component found around this element. Templates are marked when the dev server compiles them: reload the page if you just turned the panel on.'
          )
    )
  }

  // ---- Component classes: file, locked and computed properties

  function metaOf(name) {
    if (name in state.meta) return state.meta[name]
    state.meta[name] = null
    rpc('livewire:components.meta', { names: [name] })
      .then(([meta]) => {
        state.meta[name] = meta || { name, file: null, locked: [], computed: [] }
      })
      .catch(() => {
        state.meta[name] = { name, file: null, locked: [], computed: [], error: true }
      })
      .finally(render)
    return null
  }

  /** A synthesized value (model, date, collection…) is a [value, { s: … }] tuple in the snapshot. */
  const isSynthesized = (raw) =>
    Array.isArray(raw) && raw.length === 2 && raw[1] && typeof raw[1] === 'object' && 's' in raw[1]

  function fieldValue(value) {
    if (value === null) return 'null'
    if (typeof value === 'string') return value
    return JSON.stringify(value)
  }

  /** Turns the text of an edited field back into the type the property had. */
  function parseField(text, previous) {
    if (typeof previous === 'string') return text
    if (typeof previous === 'number') {
      const number = Number(text)
      if (text.trim() === '' || Number.isNaN(number)) throw new Error('Not a number')
      return number
    }
    if (typeof previous === 'boolean') {
      if (text !== 'true' && text !== 'false') throw new Error('true or false')
      return text === 'true'
    }
    return JSON.parse(text)
  }

  async function saveField(component, key, previous) {
    const editKey = `${component.id}:${key}`
    try {
      const value = parseField(state.edits[editKey], previous)
      delete state.editErrors[editKey]
      await component.$wire.set(key, value)
      delete state.edits[editKey]
      toast(`${key} saved`)
    } catch (error) {
      state.editErrors[editKey] = error.message
    }
    render()
  }

  function dataEditor(component, meta) {
    const data = component.canonical ?? {}
    const raw = component.snapshot?.data ?? {}
    const keys = Object.keys(data)
    if (!keys.length) return h('div', { class: 'dim' }, 'No public properties')
    return h(
      'div',
      { class: 'fields' },
      keys.map((key) => {
        const value = data[key]
        const editKey = `${component.id}:${key}`
        const locked = meta?.locked?.includes(key)
        const synthesized = isSynthesized(raw[key])
        const readOnly = locked || synthesized
        const editing = editKey in state.edits
        const text = editing ? state.edits[editKey] : fieldValue(value)
        const multiline = value !== null && typeof value === 'object'
        const input = h(multiline ? 'textarea' : 'input', {
          'class': `field mono${multiline ? ' json' : ''}`,
          'data-key': `edit:${editKey}`,
          'value': text,
          'rows': multiline ? Math.min(8, text.split('\n').length + 1) : undefined,
          'disabled': readOnly,
          'spellcheck': 'false',
          'oninput': (event) => {
            state.edits[editKey] = event.target.value
          },
          'onkeydown': (event) => {
            if (event.key === 'Enter' && (!multiline || event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              state.edits[editKey] = event.target.value
              saveField(component, key, value)
            }
            if (event.key === 'Escape') {
              delete state.edits[editKey]
              delete state.editErrors[editKey]
              render()
            }
          },
        })
        if (multiline && !editing) input.value = JSON.stringify(value, null, 2)
        return h(
          'div',
          { class: 'field-row' },
          h(
            'label',
            { class: 'mono' },
            key,
            locked
              ? h(
                  'span',
                  { class: 'chip', title: '@locked(): the browser may not change it' },
                  'locked'
                )
              : null,
            synthesized
              ? h(
                  'span',
                  { class: 'chip', title: 'A model, date or other synthesized value' },
                  raw[key][1].s
                )
              : null
          ),
          input,
          readOnly
            ? null
            : h(
                'div',
                { class: 'field-actions' },
                h(
                  'button',
                  {
                    class: 'link small',
                    onclick: () => {
                      state.edits[editKey] =
                        state.edits[editKey] ??
                        (multiline ? JSON.stringify(value, null, 2) : fieldValue(value))
                      saveField(component, key, value)
                    },
                  },
                  'save'
                ),
                state.editErrors[editKey]
                  ? h('span', { class: 'bad small' }, state.editErrors[editKey])
                  : null
              )
        )
      }),
      h(
        'div',
        { class: 'dim small' },
        'Saving sends $wire.set() to the server, like wire:model. Enter saves a field, Esc undoes the edit.'
      )
    )
  }

  function componentsView() {
    const list = components()
    if (!list.length) {
      return h(
        'div',
        { class: 'issues' },
        inspectToolbar(),
        inspectedView(),
        h('div', { class: 'empty' }, h('strong', {}, 'No Livewire components on this page'))
      )
    }
    const current = list.find((c) => c.id === state.pickedComponent) || list[0]
    const ids = current.el.querySelectorAll('[id]').length
    const meta = metaOf(current.name)
    const template = current.el.getAttribute?.(SOURCE)
    const templateAt = template ? splitSource(template) : null
    return h(
      'div',
      { class: 'issues' },
      inspectToolbar(),
      inspectedView(),
      h(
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
          h(
            'div',
            { class: 'actions' },
            h(
              'button',
              { onclick: () => highlight(current.el, current.name) },
              'Highlight on page'
            ),
            meta?.file && editorUrl(meta.file, 1)
              ? h('a', { href: editorUrl(meta.file, 1) }, `Open ${meta.file.split('/').pop()}`)
              : null,
            templateAt && editorUrl(templateAt.file, templateAt.line)
              ? h(
                  'a',
                  { href: editorUrl(templateAt.file, templateAt.line) },
                  `Open ${templateAt.file.split('/').pop()}`
                )
              : null
          ),
          meta?.computed?.length
            ? h(
                'div',
                { class: 'dim small' },
                `Computed (read on the server only): ${meta.computed.join(', ')}`
              )
            : null,
          h('h4', {}, 'Data'),
          dataEditor(current, meta)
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

  // ---- Accessibility: axe-core on this page, loaded from the app's node_modules

  async function loadA11y() {
    try {
      state.a11y.info = await rpc('livewire:a11y')
    } catch (error) {
      state.a11y.info = { available: false, error: error.message }
    }
    render()
  }

  let axeLoading = null
  function loadAxe() {
    if (window.axe) return Promise.resolve(window.axe)
    axeLoading ??= new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = '/__livewire/devtools/axe.js'
      const nonce = document.querySelector('script[nonce]')?.nonce
      if (nonce) script.nonce = nonce
      script.onload = () =>
        window.axe ? resolve(window.axe) : reject(new Error('axe did not load'))
      script.onerror = () => {
        axeLoading = null
        reject(new Error('Could not load axe-core'))
      }
      document.head.append(script)
    })
    return axeLoading
  }

  async function runAxe() {
    if (state.a11y.running) return
    state.a11y.running = true
    state.a11y.error = null
    render()
    try {
      const axe = await loadAxe()
      const result = await axe.run(
        { exclude: [['livewire-devtools']] },
        { resultTypes: ['violations'] }
      )
      const order = { critical: 0, serious: 1, moderate: 2, minor: 3 }
      state.a11y.result = {
        at: new Date(),
        violations: result.violations.sort(
          (a, b) => (order[a.impact] ?? 4) - (order[b.impact] ?? 4)
        ),
        passes: result.passes?.length ?? null,
      }
    } catch (error) {
      state.a11y.error = error.message
    }
    state.a11y.running = false
    render()
  }

  let axeTimer = null
  function rerunAxeSoon() {
    if (!state.a11y.auto) return
    clearTimeout(axeTimer)
    axeTimer = setTimeout(runAxe, 400)
  }

  // ---- Recorder: what you do on the page, to play again or turn into a test

  const UPLOAD_CALL = /^_(start|finish|remove)Upload|^_uploadErrored/
  /** Livewire's own methods: the update carries what they did. */
  const INTERNAL_CALLS = new Set(['$set', '$toggle', '$commit', '$sync'])

  /** A step of the recording in progress, from a commit; null when not recording. */
  function recordStep(component, commit, before) {
    const recorder = state.recorder
    if (!recorder.recording || recorder.replay?.running) return null
    const same = window.Livewire.all().filter((item) => item.name === component.name)
    const updates = clone(commit.updates || {})
    const calls = (commit.calls || []).map((call) => ({
      method: call.method,
      params: clone(call.params || []),
    }))
    const step = {
      component: component.name,
      index: Math.max(
        same.findIndex((item) => item.id === component.id),
        0
      ),
      updates,
      calls,
      before,
      replayable: !(
        calls.some((call) => UPLOAD_CALL.test(call.method)) ||
        Object.values(updates).some(
          (value) => typeof value === 'string' && value.startsWith('livewire-file:')
        )
      ),
    }
    recorder.steps.push(step)
    persistRecorder()
    return step
  }

  const stepText = (step) => {
    const parts = [
      ...Object.entries(step.updates).map(([key, value]) => `${key} = ${show(value)}`),
      ...step.calls
        .filter((call) => !INTERNAL_CALLS.has(call.method))
        .map((call) => `${call.method}(${call.params.map(show).join(', ')})`),
    ]
    return parts.join(', ') || '$refresh()'
  }

  function startRecording() {
    Object.assign(state.recorder, {
      recording: true,
      url: location.pathname + location.search,
      steps: [],
      name: '',
      picked: null,
      detail: null,
      test: null,
      replay: null,
    })
    persistRecorder()
    render()
  }
  function stopRecording(discard = false) {
    const recorder = state.recorder
    recorder.recording = false
    if (discard) recorder.steps = []
    persistRecorder()
    render()
  }
  async function saveRecording() {
    const recorder = state.recorder
    try {
      const saved = await rpc('livewire:recordings.save', {
        name: recorder.name || `Recording of ${recorder.url}`,
        url: recorder.url,
        steps: recorder.steps.filter((step) => !step.failed),
      })
      recorder.steps = []
      recorder.recording = false
      persistRecorder()
      toast(`Saved "${saved.name}"`)
      await loadRecordings()
      pickRecording(saved.id)
    } catch (error) {
      toast(error.message)
    }
  }

  async function loadRecordings() {
    try {
      state.recorder.list = (await rpc('livewire:recordings')).recordings
      state.recorder.error = null
    } catch (error) {
      state.recorder.error = error.message
    }
    render()
    resumeReplay()
  }
  async function pickRecording(id) {
    const recorder = state.recorder
    recorder.picked = id
    recorder.test = null
    if (recorder.replay?.id !== id) recorder.replay = null
    recorder.detail = null
    render()
    try {
      recorder.detail = await rpc('livewire:recordings.get', { id })
    } catch (error) {
      toast(error.message)
    }
    render()
  }
  async function showTest(id) {
    try {
      state.recorder.test = await rpc('livewire:recordings.test', { id })
    } catch (error) {
      toast(error.message)
    }
    render()
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
  const REAL =
    'Each step goes to the server for real: what the actions save, send or delete happens again.'

  /** An empty field and null are the same value to a form: `""` and `null` compare equal. */
  const blankAsNull = (value) =>
    value === '' || value === undefined
      ? null
      : Array.isArray(value)
        ? value.map(blankAsNull)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, blankAsNull(item)]))
          : value

  /**
   * Plays a recording on this page: each step sets the same properties and calls the same
   * methods through `$wire`, then compares the component's data with what was recorded.
   */
  async function replay(recording, confirmed = false) {
    const here = location.pathname + location.search
    if (here !== recording.url) {
      if (
        !confirm(
          `This recording starts on ${recording.url}. Open it and play the recording? ${REAL}`
        )
      )
        return
      sessionStorage.setItem(REPLAY_STORE, recording.id)
      location.href = recording.url
      return
    }
    if (!confirmed && !confirm(`Play this recording? ${REAL}`)) return
    const run = { id: recording.id, running: true, results: [] }
    state.recorder.replay = run
    render()
    for (const step of recording.steps) {
      if (step.replayable === false) {
        run.results.push({ status: 'skipped', message: 'A file upload: not played again' })
        render()
        continue
      }
      const named = window.Livewire.all().filter((item) => item.name === step.component)
      const component = named[step.index] || named[0]
      if (!component) {
        run.results.push({ status: 'failed', message: `${step.component} is not on this page` })
        render()
        continue
      }
      const wire = component.$wire
      try {
        for (const [key, value] of Object.entries(step.updates)) await wire.$set(key, value, false)
        const calls = step.calls.filter((call) => !INTERNAL_CALLS.has(call.method))
        if (calls.length)
          await Promise.all(
            calls.map((call) =>
              call.method === '$refresh' ? wire.$refresh() : wire.$call(call.method, ...call.params)
            )
          )
        else if (Object.keys(step.updates).length) await wire.$commit()
        else await wire.$refresh()
        await settle()
        const now = clone(component.canonical ?? component.snapshot?.data)
        const changes = step.after ? diff(blankAsNull(step.after), blankAsNull(now)) : []
        run.results.push(
          changes.length
            ? { status: 'diff', message: `${plural(changes.length, 'value')} differ`, changes }
            : { status: 'ok', message: 'Same data as recorded' }
        )
      } catch (error) {
        run.results.push({ status: 'failed', message: error?.message || 'The update failed' })
      }
      render()
    }
    run.running = false
    const failed = run.results.filter((result) => result.status !== 'ok').length
    toast(
      failed
        ? `Replay finished · ${plural(failed, 'step')} to look at`
        : 'Replay finished · all steps match'
    )
    render()
  }

  /** Picks up a replay that had to open the recording's page first. */
  async function resumeReplay() {
    const id = sessionStorage.getItem(REPLAY_STORE)
    if (!id || !window.Livewire?.all) return
    sessionStorage.removeItem(REPLAY_STORE)
    try {
      const recording = await rpc('livewire:recordings.get', { id })
      state.open = true
      state.tab = 'recorder'
      persist()
      await pickRecording(id)
      await settle()
      replay(recording, true)
    } catch (error) {
      toast(error.message)
    }
  }

  const RESULT_LEVEL = { ok: 'ok', diff: 'warning', failed: 'error', skipped: 'warning' }

  function recordingDetail() {
    const recorder = state.recorder
    const recording = recorder.detail
    if (!recording) return h('div', { class: 'detail' }, h('div', { class: 'dim' }, 'Loading…'))
    const run = recorder.replay?.id === recording.id ? recorder.replay : null
    return h(
      'div',
      { class: 'detail' },
      h('div', { class: 'detail-head' }, h('h2', {}, recording.name)),
      h(
        'div',
        { class: 'mono dim' },
        `${recording.url} · ${plural(recording.steps.length, 'step')} · ${dateTime(recording.createdAt)}`
      ),
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          { disabled: run?.running, onclick: () => replay(recording) },
          run?.running ? 'Replaying…' : 'Replay'
        ),
        h('button', { class: 'ghost', onclick: () => showTest(recording.id) }, 'Export as test'),
        h(
          'button',
          {
            class: 'ghost',
            onclick: async () => {
              if (!confirm(`Delete "${recording.name}"?`)) return
              await rpc('livewire:recordings.delete', { id: recording.id }).catch((error) =>
                toast(error.message)
              )
              recorder.picked = null
              recorder.detail = null
              loadRecordings()
            },
          },
          'Delete'
        )
      ),
      recorder.test
        ? [
            h('h4', {}, `Japa test · ${recorder.test.file}`),
            h('pre', { class: 'code mono' }, recorder.test.code),
            h(
              'div',
              { class: 'actions' },
              h('button', { onclick: () => copy(recorder.test.code, 'Test copied') }, 'Copy'),
              h(
                'span',
                { class: 'dim small' },
                'Starts from what mount() gives: add mount props and actingAs(user) if the page needs them.'
              )
            ),
          ]
        : null,
      h('h4', {}, 'Steps'),
      h(
        'ol',
        { class: 'steps' },
        recording.steps.map((step, index) => {
          const result = run?.results[index]
          return h(
            'li',
            {},
            h(
              'div',
              { class: 'step-line' },
              result
                ? h('span', { class: `level ${RESULT_LEVEL[result.status]}` }, result.status)
                : run?.running && index === run.results.length
                  ? h('span', { class: 'level warning' }, '…')
                  : null,
              h('span', { class: 'mono' }, stepText(step)),
              h('span', { class: 'dim small' }, ` · ${step.component}`),
              step.replayable === false ? h('span', { class: 'warn small' }, ' · upload') : null
            ),
            result && result.status !== 'ok'
              ? h('div', { class: 'dim small' }, result.message)
              : null,
            result?.changes
              ? h(
                  'div',
                  { class: 'diff mono small' },
                  result.changes.map((change) =>
                    h('div', {}, `${change.path}: recorded ${change.from}, now ${change.to}`)
                  )
                )
              : null
          )
        })
      )
    )
  }

  function recorderView() {
    const recorder = state.recorder
    const toolbar = recorder.recording
      ? h(
          'div',
          { class: 'toolbar' },
          h('span', { class: 'rec' }, '● Recording'),
          h(
            'span',
            { class: 'dim small' },
            `${recorder.url} · ${plural(recorder.steps.length, 'step')}`
          ),
          h('input', {
            'class': 'field',
            'data-key': 'recording-name',
            'placeholder': 'Name, e.g. Complete an activity',
            'aria-label': 'Recording name',
            'value': recorder.name,
            'oninput': (event) => (recorder.name = event.target.value),
          }),
          h('div', { class: 'grow' }),
          h(
            'button',
            { class: 'ghost active', disabled: !recorder.steps.length, onclick: saveRecording },
            'Stop and save'
          ),
          h('button', { class: 'ghost', onclick: () => stopRecording(true) }, 'Discard')
        )
      : h(
          'div',
          { class: 'toolbar' },
          h(
            'button',
            { class: 'ghost', onclick: startRecording },
            h('span', { class: 'rec' }, '●'),
            ' Record'
          ),
          h(
            'span',
            { class: 'dim small' },
            'Records each Livewire update you make on this page: properties set and methods called.'
          ),
          h('div', { class: 'grow' }),
          h('button', { class: 'ghost', onclick: loadRecordings }, 'Refresh')
        )

    if (recorder.recording)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        recorder.steps.length
          ? h(
              'ol',
              { class: 'steps padded' },
              recorder.steps.map((step) =>
                h(
                  'li',
                  {},
                  h(
                    'div',
                    { class: 'step-line' },
                    h('span', { class: 'mono' }, stepText(step)),
                    h('span', { class: 'dim small' }, ` · ${step.component}`),
                    step.failed ? h('span', { class: 'warn small' }, ' · failed, left out') : null
                  )
                )
              )
            )
          : h('div', { class: 'empty' }, 'Use the page: each update shows up here.')
      )

    const list = recorder.list
    if (recorder.error)
      return h('div', { class: 'issues' }, toolbar, h('div', { class: 'empty' }, recorder.error))
    if (!list)
      return h('div', { class: 'issues' }, toolbar, h('div', { class: 'empty' }, 'Loading…'))
    if (!list.length)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h(
          'div',
          { class: 'empty' },
          h('strong', {}, 'No recordings yet'),
          h(
            'span',
            {},
            'Record what you do on a page, then replay it after a change to see if the data still comes out the same, or export it as a Japa test.'
          )
        )
      )
    const current = list.find((item) => item.id === recorder.picked) || list[0]
    if (current.id !== recorder.picked) setTimeout(() => pickRecording(current.id), 0)
    return h(
      'div',
      { class: 'issues' },
      toolbar,
      h(
        'div',
        { class: 'split' },
        h(
          'div',
          { class: 'list' },
          list.map((item) =>
            h(
              'button',
              {
                class: `row${item === current ? ' active' : ''}`,
                onclick: () => pickRecording(item.id),
              },
              h(
                'span',
                { class: 'row-text' },
                h('span', { class: 'row-title' }, item.name),
                h(
                  'span',
                  { class: 'row-where mono' },
                  `${item.url} · ${plural(item.steps, 'step')} · ${item.components.join(', ')}`
                )
              )
            )
          )
        ),
        recordingDetail()
      )
    )
  }

  // ---- History: requests kept by the server across restarts

  let historySeq = 0
  /** Loads the first page, or the next one with `more`. */
  async function loadHistory(more = false) {
    const history = state.history
    const seq = ++historySeq
    history.loading = true
    render()
    try {
      const result = await rpc('livewire:history', {
        ...history.filter,
        kind: history.filter.kind || undefined,
        before: more ? history.result?.next : undefined,
      })
      if (seq !== historySeq) return
      history.result =
        more && history.result
          ? { ...result, requests: [...history.result.requests, ...result.requests] }
          : result
      history.error = null
    } catch (error) {
      if (seq === historySeq) history.error = error.message
    } finally {
      if (seq === historySeq) history.loading = false
      render()
    }
  }
  let historyTimer
  const loadHistorySoon = (delay = 250) => {
    clearTimeout(historyTimer)
    historyTimer = setTimeout(() => loadHistory(), delay)
  }
  // New requests show up while the tab is open (not while you page through older ones)
  on('request', () => {
    if (state.open && state.tab === 'history' && !state.history.picked) loadHistorySoon(600)
  })

  const statusClass = (status) => (status >= 500 ? 'error' : status >= 400 ? 'warning' : 'ok')
  const dateTime = (iso) => {
    const date = new Date(iso)
    const today = new Date().toDateString() === date.toDateString()
    return today ? time(date) : `${date.toLocaleDateString()} ${time(date)}`
  }

  function historyDetail(summary) {
    const profile = profileOf(summary.id)
    const head = [
      h(
        'div',
        { class: 'detail-head' },
        h('h2', { class: 'mono' }, `${summary.method} ${summary.url}`)
      ),
      h(
        'div',
        { class: 'metrics' },
        metric('Status', String(summary.status ?? '—')),
        metric('Time', summary.duration === null ? '—' : msText(summary.duration)),
        metric('Queries', `${summary.queries} · ${msText(summary.queryTime)}`),
        metric('When', dateTime(summary.startedAt))
      ),
    ]
    if (!profile) return h('div', { class: 'detail' }, head, h('div', { class: 'dim' }, 'Loading…'))
    if (profile.error)
      return h('div', { class: 'detail' }, head, h('div', { class: 'dim' }, profile.error))
    return h(
      'div',
      { class: 'detail' },
      head,
      profile.components.length
        ? profile.components.map((component) => [
            h('h4', {}, `${component.name} · ${component.kind} · ${msText(component.total)}`),
            lifecycleView(component),
          ])
        : null,
      h(
        'h4',
        {},
        `Queries · ${summary.queries} · ${msText(summary.queryTime)}`,
        summary.slow ? h('span', { class: 'warn' }, ` · ${summary.slow} slow`) : null,
        summary.repeated ? h('span', { class: 'warn' }, ` · ${summary.repeated} N+1`) : null
      ),
      queriesView(profile)
    )
  }

  function historyView() {
    const history = state.history
    const filter = history.filter
    const toggle = (key, label) =>
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: filter[key],
          onchange: (event) => {
            filter[key] = event.target.checked
            history.picked = null
            loadHistory()
          },
        }),
        label
      )
    const result = history.result
    const toolbar = h(
      'div',
      { class: 'toolbar' },
      h('input', {
        'class': 'field',
        'data-key': 'history-filter',
        'type': 'search',
        'placeholder': 'URL, component or SQL',
        'aria-label': 'Search the history',
        'value': filter.q,
        'oninput': (event) => {
          filter.q = event.target.value
          history.picked = null
          loadHistorySoon()
        },
      }),
      h(
        'select',
        {
          'class': 'field narrow',
          'aria-label': 'Kind of request',
          'onchange': (event) => {
            filter.kind = event.target.value
            history.picked = null
            loadHistory()
          },
        },
        [
          ['', 'All requests'],
          ['page', 'Pages'],
          ['update', 'Livewire updates'],
          ['other', 'Other'],
        ].map(([value, label]) => h('option', { value, selected: filter.kind === value }, label))
      ),
      toggle('errors', 'Errors'),
      toggle('slow', 'Slow queries'),
      toggle('repeated', 'N+1'),
      h('div', { class: 'grow' }),
      h(
        'span',
        { class: 'dim small' },
        result && !result.off ? `${result.total} found · ${result.kept} of ${result.keep} kept` : ''
      ),
      h(
        'button',
        {
          class: 'ghost',
          disabled: !result || result.off || !result.kept,
          onclick: async () => {
            if (!confirm('Delete every request in the history?')) return
            await rpc('livewire:history.clear').catch((error) => toast(error.message))
            history.picked = null
            loadHistory()
          },
        },
        'Clear'
      )
    )
    if (history.error)
      return h('div', { class: 'issues' }, toolbar, h('div', { class: 'empty' }, history.error))
    if (!result)
      return h('div', { class: 'issues' }, toolbar, h('div', { class: 'empty' }, 'Loading…'))
    if (result.off)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h(
          'div',
          { class: 'empty' },
          h('strong', {}, 'The history is off'),
          h(
            'span',
            {},
            'Set devtools.history in config/livewire.ts to keep requests across restarts.'
          )
        )
      )
    if (!result.requests.length)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h(
          'div',
          { class: 'empty' },
          result.kept
            ? 'No request matches.'
            : 'Requests that render Livewire components or run queries show up here, and stay when the server restarts.'
        )
      )
    const current =
      result.requests.find((entry) => entry.id === history.picked) || result.requests[0]
    const list = h(
      'div',
      { class: 'list' },
      result.requests.map((entry) =>
        h(
          'button',
          {
            class: `row${entry === current ? ' active' : ''}`,
            onclick: () => {
              history.picked = entry.id
              render()
            },
          },
          h('span', { class: `level ${statusClass(entry.status ?? 0)}` }),
          h(
            'span',
            { class: 'row-text' },
            h('span', { class: 'row-title mono' }, `${entry.method} ${entry.url}`),
            h(
              'span',
              { class: 'row-where' },
              `${dateTime(entry.startedAt)} · ${entry.status ?? '—'}`,
              entry.slow ? h('span', { class: 'warn' }, ` · ${entry.slow} slow`) : null,
              entry.repeated ? h('span', { class: 'warn' }, ` · N+1`) : null
            )
          ),
          h(
            'span',
            { class: 'row-side' },
            h(
              'span',
              { class: 'mono dim small' },
              entry.duration === null ? '' : msText(entry.duration)
            ),
            h('span', { class: 'mono dim small' }, `${entry.queries} q`)
          )
        )
      ),
      result.next
        ? h(
            'button',
            { class: 'ghost more', disabled: history.loading, onclick: () => loadHistory(true) },
            history.loading ? 'Loading…' : 'Older requests'
          )
        : null
    )
    return h(
      'div',
      { class: 'issues' },
      toolbar,
      h('div', { class: 'split' }, list, historyDetail(current))
    )
  }

  function a11yView() {
    const a11y = state.a11y
    if (!a11y.info) return h('div', { class: 'empty' }, 'Loading…')
    if (!a11y.info.available) {
      return h(
        'div',
        { class: 'empty' },
        h('strong', {}, 'axe-core is not installed in this app'),
        h(
          'span',
          {},
          'The Accessibility tab runs axe-core on this page. Add it as a dev dependency:'
        ),
        h(
          'div',
          { class: 'actions' },
          h('code', { class: 'mono' }, 'npm i -D axe-core'),
          h('button', { onclick: () => copy('npm i -D axe-core', 'Copied') }, 'Copy')
        )
      )
    }
    const violations = a11y.result?.violations || []
    const current = violations.find((v) => v.id === a11y.picked) || violations[0]
    const toolbar = h(
      'div',
      { class: 'toolbar' },
      h(
        'button',
        { class: 'ghost', disabled: a11y.running, onclick: runAxe },
        a11y.running ? 'Running…' : a11y.result ? 'Run again' : 'Run axe'
      ),
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: a11y.auto,
          onchange: (event) => {
            a11y.auto = event.target.checked
            if (a11y.auto) runAxe()
          },
        }),
        'After each update'
      ),
      h('div', { class: 'grow' }),
      h(
        'span',
        { class: 'dim small' },
        a11y.result
          ? `${plural(violations.length, 'rule')} broken · ${time(a11y.result.at)} · axe-core ${a11y.info.version || ''}`
          : `axe-core ${a11y.info.version || ''}`
      )
    )
    if (a11y.error)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h('div', { class: 'empty' }, h('strong', {}, a11y.error))
      )
    if (!a11y.result)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h(
          'div',
          { class: 'empty' },
          'Checks this page against WCAG rules with axe-core. The panel itself is left out.'
        )
      )
    if (!violations.length)
      return h(
        'div',
        { class: 'issues' },
        toolbar,
        h('div', { class: 'empty' }, h('strong', { class: 'good' }, 'No violations found'))
      )
    return h(
      'div',
      { class: 'issues' },
      toolbar,
      h(
        'div',
        { class: 'split' },
        h(
          'div',
          { class: 'list' },
          violations.map((v) =>
            h(
              'button',
              {
                class: `row${v === current ? ' active' : ''}`,
                onclick: () => {
                  a11y.picked = v.id
                  render()
                },
              },
              h('span', {
                class: `level ${v.impact === 'critical' || v.impact === 'serious' ? 'error' : 'warning'}`,
              }),
              h(
                'span',
                { class: 'row-text' },
                h('span', { class: 'row-title' }, v.help),
                h(
                  'span',
                  { class: 'row-where mono' },
                  `${v.id} · ${v.impact} · ${plural(v.nodes.length, 'element')}`
                )
              )
            )
          )
        ),
        h(
          'div',
          { class: 'detail' },
          h('div', { class: 'detail-head' }, h('h2', {}, current.help)),
          h('div', { class: 'dim' }, current.description),
          h(
            'div',
            { class: 'actions' },
            h('a', { href: current.helpUrl, target: '_blank', rel: 'noreferrer' }, 'How to fix'),
            h(
              'button',
              {
                onclick: () =>
                  copy(
                    [
                      `Accessibility: ${current.help} (${current.id}, ${current.impact})`,
                      `Page: ${location.pathname}`,
                      ...current.nodes
                        .slice(0, 10)
                        .map(
                          (node) =>
                            `- ${node.target.join(' ')}: ${node.failureSummary?.split('\n').slice(1).join(' ').trim()}`
                        ),
                      current.helpUrl,
                    ].join('\n'),
                    'Copied for an agent'
                  ),
              },
              'Copy for an agent'
            )
          ),
          h('h4', {}, plural(current.nodes.length, 'element')),
          current.nodes.slice(0, 50).map((node) => {
            let el = null
            try {
              el = document.querySelector(node.target[0])
            } catch {}
            const template = el?.closest?.(`[${SOURCE}]`)?.getAttribute(SOURCE)
            const at = template ? splitSource(template) : null
            return h(
              'div',
              { class: 'a11y-node' },
              h('div', { class: 'mono small' }, node.target.join(' ')),
              h('div', { class: 'mono small dim' }, node.html.slice(0, 200)),
              h(
                'div',
                { class: 'small' },
                (node.failureSummary || '').split('\n').slice(1).join(' ').trim()
              ),
              h(
                'div',
                { class: 'actions' },
                el ? h('button', { onclick: () => highlight(el, current.id) }, 'Highlight') : null,
                at && editorUrl(at.file, at.line)
                  ? h(
                      'a',
                      { href: editorUrl(at.file, at.line) },
                      `Open ${at.file.split('/').pop()}`
                    )
                  : null
              )
            )
          })
        )
      )
    )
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
    if (tab.id === 'a11y') return a11yView()
    if (tab.id === 'history') return historyView()
    if (tab.id === 'recorder') return recorderView()
    if (tab.id === 'routes') return routesView()
    if (tab.id === 'commands') return commandsView()
    return issuesView()
  }

  function panel() {
    return h(
      'section',
      {
        'class': 'panel',
        'aria-label': 'Livewire devtools',
        'style': panelHeight === null ? null : `height: ${clampHeight(panelHeight)}px`,
      },
      h('div', {
        'class': 'resize',
        'role': 'separator',
        'aria-orientation': 'horizontal',
        'aria-label': 'Resize devtools (drag, arrow keys; double-click resets)',
        'aria-valuemin': MIN_HEIGHT,
        'aria-valuemax': maxHeight(),
        'tabindex': '0',
        'data-key': 'resize',
        'onpointerdown': startResize,
        'onkeydown': resizeKey,
        'ondblclick': () => setPanelHeight(null),
      }),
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

  // A saved height can outgrow a smaller window: fit the panel, keep the setting
  window.addEventListener('resize', () => {
    const el = view.querySelector('.panel')
    if (el && panelHeight !== null) el.style.height = `${clampHeight(panelHeight)}px`
  })

  document.addEventListener('keydown', (event) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyL') toggle(!state.open)
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.code === 'KeyX') {
      event.preventDefault()
      state.inspecting ? stopInspecting() : startInspecting()
    }
  })
  document.addEventListener('livewire:init', trackLivewire)
  // A replay that opened its page first goes on once the components are there
  if (sessionStorage.getItem(REPLAY_STORE)) {
    const go = () => setTimeout(resumeReplay, 200)
    if (window.Livewire?.all && document.readyState === 'complete') go()
    else window.addEventListener('load', go, { once: true })
  }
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
.resize { position: absolute; left: 0; right: 0; top: -7px; height: 10px; z-index: 1; cursor: ns-resize; touch-action: none; outline: none; }
.resize::after { content: ''; position: absolute; left: 50%; top: 3px; width: 36px; height: 4px; margin-left: -18px; border-radius: 999px; background: #E8430E; opacity: 0; transition: opacity .15s; }
.resize:hover::after, .resize:focus-visible::after { opacity: 1; }
.resize:focus-visible { box-shadow: inset 0 0 0 2px #FB923C; }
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
.level.ok { background: #14532D; color: #BBF7D0; }
.rec { color: #F87171; font-weight: 700; font-size: 12.5px; }
.steps { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 8px; }
.steps.padded { padding: 14px 14px 14px 36px; overflow: auto; }
.step-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
pre.code { margin: 0; padding: 10px 12px; background: #0F0D0C; border: 1px solid #292524; border-radius: 8px; overflow: auto; max-height: 280px; font-size: 12px; white-space: pre; }
.field.narrow { flex: 0 0 auto; width: auto; }
.list .more { margin: 8px; align-self: flex-start; }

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
.phases { display: flex; flex-direction: column; gap: 6px; }
.phase-bar { display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: #2E2A27; }
.phase-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; color: #D6D3D1; }
.phase-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 5px; }
.phase.mount { background: #A78BFA; } .phase.hydrate { background: #60A5FA; } .phase.update { background: #34D399; }
.phase.call { background: #FBBF24; } .phase.render { background: #F97316; } .phase.dehydrate { background: #F472B6; }
.queries { display: flex; flex-direction: column; border: 1px solid #2E2A27; border-radius: 10px; overflow: hidden; }
.query { display: flex; gap: 10px; align-items: flex-start; padding: 6px 10px; border-bottom: 1px solid #262220; font-size: 12px; }
.query:last-child { border-bottom: 0; }
.query.slow .query-ms { color: #FCD34D; } .query.failed .query-ms { color: #FCA5A5; }
.query-ms { flex-shrink: 0; width: 64px; color: #A8A29E; }
.query-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; word-break: break-word; }
.query-warn { padding: 8px 10px; border-radius: 10px; background: #3B2A12; color: #FCD34D; font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
.row-side { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; flex-shrink: 0; }
.inspected { margin: 10px 14px 0; padding: 10px 12px; border: 1px solid #3A3532; border-radius: 12px; background: #231F1D; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
.chain { display: flex; flex-direction: column; gap: 4px; }
.chain-item { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.chip { display: inline-block; padding: 0 6px; margin-left: 6px; border-radius: 999px; font-size: 10.5px; line-height: 17px; background: #2E2A27; color: #A8A29E; font-family: inherit; }
.chain-item .chip { margin-left: 0; }
.chip.template { background: #172554; color: #93C5FD; } .chip.component { background: #3A1F12; color: #FDBA74; }
.fields { display: flex; flex-direction: column; gap: 10px; }
.field-row { display: flex; flex-direction: column; gap: 4px; }
.field-row label { font-size: 12px; color: #D6D3D1; }
.field-row .field { width: 100%; box-sizing: border-box; }
.field.json { height: auto; padding: 6px 9px; min-height: 60px; resize: vertical; font-size: 12px; }
.field[disabled] { opacity: .6; }
.field-actions { display: flex; gap: 10px; align-items: center; }
.highlight.inspecting { transition: none; }
.ghost.active { background: #E8430E; color: #FFF; }
.ghost[disabled] { opacity: .5; cursor: not-allowed; }
.ghost[disabled]:hover { background: transparent; }
.ghost.active[disabled]:hover { background: #E8430E; }
.a11y-node { display: flex; flex-direction: column; gap: 4px; padding: 8px 0; border-bottom: 1px solid #262220; word-break: break-word; }
.page-profile { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }

.empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 20px; color: #A8A29E; text-align: center; }
.empty strong { color: #FAFAF9; }
.highlight { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid #E8430E; border-radius: 6px; background: rgba(232,67,14,.10); }
.highlight span { position: absolute; top: -22px; left: -2px; padding: 2px 7px; border-radius: 5px; background: #E8430E; color: #FFF; font: 600 11px/1.4 system-ui, sans-serif; white-space: nowrap; }
.toast { position: fixed; z-index: 2147483647; right: 16px; bottom: 16px; padding: 8px 12px; border-radius: 8px; background: #FAFAF9; color: #1C1917; font: 600 12px/1.4 system-ui, sans-serif; }
`
  }
})()
