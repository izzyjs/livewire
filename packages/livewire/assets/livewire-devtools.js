/*
 * adonisjs-livewire devtools panel.
 *
 * Loaded by @livewireScripts in development only. Shows what the server found
 * in pages, Livewire updates and templates (streamed from
 * /__livewire/devtools/events), the updates this page made, and its Livewire
 * components. Lives in a shadow root, so the page's CSS does not reach it.
 */
;(() => {
  if (window.__livewireDevtools) {
    window.__livewireDevtools.mount()
    return
  }

  const STORE = 'livewire-devtools'
  const saved = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(STORE) || '{}')
    } catch {
      return {}
    }
  })()

  const state = {
    open: saved.open ?? false,
    tab: saved.tab ?? 'issues',
    scope: saved.scope ?? 'page',
    picked: null,
    pickedComponent: null,
    report: { summary: { errors: 0, warnings: 0 }, issues: [], appRoot: '', editor: null },
    connected: false,
    updates: [],
    seen: new Set(),
    pulse: false,
  }

  const persist = () =>
    sessionStorage.setItem(
      STORE,
      JSON.stringify({ open: state.open, tab: state.tab, scope: state.scope })
    )

  // ---------------------------------------------------------------- helpers

  function h(tag, props, ...children) {
    const el = document.createElement(tag)
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue
      if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value)
      else if (key === 'class') el.className = value
      else el.setAttribute(key, value === true ? '' : value)
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue
      el.append(child instanceof Node ? child : String(child))
    }
    return el
  }

  const csrf = () => document.querySelector('script[data-csrf]')?.dataset.csrf || ''
  const path = () => location.pathname
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
  const time = (date) => date.toTimeString().slice(0, 8)

  function editorLink(issue) {
    const { editor, appRoot } = state.report
    if (!editor || !issue.file) return null
    const file = `${appRoot}/${issue.file}`
    return editor
      .replace('{file}', editor.includes('?') ? encodeURIComponent(file) : file)
      .replace('{line}', String(issue.line || 1))
  }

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

  // ----------------------------------------------------------- highlighting

  let overlay = null
  function highlight(el, label) {
    clearHighlight()
    if (!el) return false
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
    overlay = h('div', { class: 'highlight' }, h('span', {}, label))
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

    Livewire.hook('commit', ({ component, commit, succeed, fail }) => {
      const updates = Object.entries(commit.updates || {}).map(
        ([key, value]) => `${key} = ${JSON.stringify(value)}`
      )
      const calls = (commit.calls || []).map((call) => `${call.method}()`)
      const entry = {
        at: new Date(),
        started: performance.now(),
        component: component.name,
        id: component.id,
        action: [...updates, ...calls].join(', ') || '$refresh',
        status: 'pending',
      }
      state.updates.unshift(entry)
      state.updates.length = Math.min(state.updates.length, 50)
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
          render()
        }, 0)
      })
      fail(() => {
        entry.ms = Math.round(performance.now() - entry.started)
        entry.status = 'failed'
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
    source.addEventListener('error', () => {
      state.connected = false
      render()
    })
  }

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

  function tabs() {
    const list = [
      ['issues', 'Issues', state.report.issues.length],
      ['updates', 'Updates', state.updates.length],
      ['components', 'Components', components().length],
    ]
    return list.map(([id, label, n]) =>
      h(
        'button',
        {
          'class': `tab${state.tab === id ? ' active' : ''}`,
          'aria-pressed': String(state.tab === id),
          'onclick': () => {
            state.tab = id
            persist()
            render()
          },
        },
        label,
        h('span', { class: 'tab-count' }, n)
      )
    )
  }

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
      h('button', { class: 'ghost', onclick: clearIssues, title: 'Forget and check again' }, 'Clear')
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

  function updatesView() {
    if (!state.updates.length) {
      return h(
        'div',
        { class: 'empty' },
        h('strong', {}, 'No updates yet'),
        h('span', {}, 'Click, type or submit in a Livewire component to see its updates here.')
      )
    }
    return h(
      'div',
      { class: 'updates' },
      state.updates.map((update) => {
        const result =
          update.status === 'pending'
            ? h('span', { class: 'dim' }, '…')
            : update.status === 'failed'
              ? h('span', { class: 'bad' }, 'failed')
              : update.status === 'replaced'
                ? h(
                    'button',
                    {
                      class: 'warn-link',
                      title: 'Elements Livewire threw away and created again: their id changed',
                      onclick: () =>
                        highlight(
                          update.replaced[0].el,
                          `${update.replaced[0].tag}: ${update.replaced[0].from} → ${update.replaced[0].to}`
                        ),
                    },
                    `${plural(update.replaced.length, 'element')} replaced`,
                    h(
                      'span',
                      { class: 'mono dim' },
                      ` ${summarize(update.replaced.map((item) => `<${item.tag}>`))}`
                    )
                  )
                : h('span', { class: 'good' }, update.rendered ? 'morphed' : 'no render')
        return h(
          'div',
          { class: 'update' },
          h('span', { class: 'mono dim' }, time(update.at)),
          h('span', { class: 'strong' }, update.component),
          h('span', { class: 'mono ellipsis', title: update.action }, update.action),
          h('span', { class: 'mono dim' }, update.ms !== undefined ? `${update.ms} ms` : ''),
          result
        )
      })
    )
  }

  function summarize(tags) {
    const counted = new Map()
    for (const tag of tags) counted.set(tag, (counted.get(tag) || 0) + 1)
    return [...counted]
      .slice(0, 3)
      .map(([tag, n]) => (n > 1 ? `${tag} ×${n}` : tag))
      .join(', ')
  }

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

  function panel() {
    const body =
      state.tab === 'updates'
        ? updatesView()
        : state.tab === 'components'
          ? componentsView()
          : issuesView()
    return h(
      'section',
      { 'class': 'panel', 'aria-label': 'Livewire devtools' },
      h(
        'header',
        {},
        h('div', { class: 'brand' }, bolt(), 'Livewire'),
        tabs(),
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
      body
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
    toastTimer = setTimeout(() => root.querySelector('.toast')?.remove(), 1500)
  }

  function render() {
    const scroll = view.querySelector('.list')?.scrollTop
    view.replaceChildren(state.open ? panel() : pill())
    const list = view.querySelector('.list')
    if (list && scroll) list.scrollTop = scroll
  }

  function toggle(open) {
    state.open = open
    if (open) state.pulse = false
    persist()
    render()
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
    }
    trackLivewire()
    connect()
    render()
  }

  window.__livewireDevtools = { mount, state, toggle }

  document.addEventListener('keydown', (event) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyL') toggle(!state.open)
  })
  document.addEventListener('livewire:init', trackLivewire)
  document.addEventListener('livewire:navigated', () => {
    mount()
    setTimeout(render, 0)
  })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount)
  else mount()

  function CSS_TEXT() {
    return `
:host { all: initial; }
* { box-sizing: border-box; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.dim { color: #A8A29E; }
.grow { flex: 1; }
button { font: inherit; color: inherit; }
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

.panel { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483646; height: min(380px, 55vh); display: flex;
  flex-direction: column; background: #1C1917; color: #E7E5E4; border-top: 3px solid #E8430E;
  font: 13px/1.45 system-ui, -apple-system, sans-serif; box-shadow: 0 -8px 24px rgba(0,0,0,.25); }
header { height: 44px; flex-shrink: 0; display: flex; align-items: center; gap: 4px; padding: 0 10px 0 14px; border-bottom: 1px solid #2E2A27; }
.brand { display: flex; align-items: center; gap: 7px; margin-right: 12px; font-weight: 700; color: #FAFAF9; }
.tab { display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 11px; border: 0; border-radius: 8px; background: transparent; color: #A8A29E; cursor: pointer; }
.tab:hover { color: #FAFAF9; }
.tab.active { background: #2E2A27; color: #FAFAF9; }
.tab-count { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: #3A3532; color: #D6D3D1; }
.status { font-size: 11.5px; margin-right: 8px; }
.status.on { color: #86EFAC; } .status.off { color: #FCA5A5; }
.icon { width: 30px; height: 30px; border: 0; border-radius: 8px; background: #2E2A27; cursor: pointer; font-size: 16px; }
.icon:hover { background: #3A3532; }

.issues { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.toolbar { display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid #2E2A27; }
.segmented { display: flex; padding: 2px; border-radius: 8px; background: #2E2A27; }
.segmented button { height: 24px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: #A8A29E; cursor: pointer; font-size: 12px; }
.segmented button.active { background: #44403C; color: #FAFAF9; }
.ghost { height: 26px; padding: 0 10px; border: 1px solid #3A3532; border-radius: 7px; background: transparent; color: #D6D3D1; cursor: pointer; font-size: 12px; }
.ghost:hover { background: #2E2A27; }

.split { flex: 1; display: flex; min-height: 0; }
.list { width: min(460px, 42%); flex-shrink: 0; overflow: auto; border-right: 1px solid #2E2A27; }
.row { width: 100%; display: flex; align-items: flex-start; gap: 10px; padding: 10px 14px; border: 0; border-bottom: 1px solid #262220;
  background: transparent; text-align: left; cursor: pointer; }
.row:hover { background: #24201E; }
.row.active { background: #2E2A27; box-shadow: inset 3px 0 0 #E8430E; }
.row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.row-title { font-weight: 600; color: #FAFAF9; }
.row-where { font-size: 11.5px; color: #A8A29E; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.times { font-size: 11px; color: #A8A29E; }
.level { flex-shrink: 0; margin-top: 1px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; padding: 2px 6px; border-radius: 5px; }
.level.error { background: #7F1D1D; color: #FECACA; }
.level.warning { background: #78350F; color: #FDE68A; }

.detail { flex: 1; min-width: 0; overflow: auto; padding: 14px 20px; display: flex; flex-direction: column; gap: 10px; }
.detail-head { display: flex; align-items: center; gap: 10px; }
h2 { margin: 0; font-size: 15px; color: #FAFAF9; }
p { margin: 0; color: #D6D3D1; max-width: 760px; }
pre { margin: 0; padding: 10px 12px; border-radius: 8px; background: #0F0D0C; border: 1px solid #2E2A27; font-size: 12px; color: #E7E5E4; white-space: pre-wrap; word-break: break-word; }
pre.data { white-space: pre; overflow: auto; max-height: 100%; }
.fix { display: flex; gap: 10px; }
.fix strong { color: #FB923C; font-size: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.actions a, .actions button { display: inline-flex; align-items: center; height: 30px; padding: 0 12px; border: 0; border-radius: 999px;
  background: #2E2A27; color: #E7E5E4; font-size: 12.5px; text-decoration: none; cursor: pointer; }
.actions a:hover, .actions button:hover { background: #3A3532; }
.actions .primary { background: #E8430E; color: #FFF; font-weight: 600; }
.actions .primary:hover { background: #C2410C; }

.updates { flex: 1; overflow: auto; }
.update { display: grid; grid-template-columns: 70px 150px minmax(0, 1fr) 70px minmax(0, 260px); gap: 14px; align-items: center; padding: 8px 16px; border-bottom: 1px solid #262220; }
.strong { font-weight: 600; color: #FAFAF9; overflow: hidden; text-overflow: ellipsis; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #D6D3D1; }
.good { color: #86EFAC; } .bad { color: #FCA5A5; }
.warn-link { padding: 0; border: 0; background: none; color: #FCD34D; cursor: pointer; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.warn-link:hover { text-decoration: underline; }

.empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: #A8A29E; }
.empty strong { color: #FAFAF9; }
.highlight { position: fixed; z-index: 2147483645; pointer-events: none; border: 2px solid #E8430E; border-radius: 6px; background: rgba(232,67,14,.10); }
.highlight span { position: absolute; top: -22px; left: -2px; padding: 2px 7px; border-radius: 5px; background: #E8430E; color: #FFF; font: 600 11px/1.4 system-ui, sans-serif; white-space: nowrap; }
.toast { position: fixed; z-index: 2147483647; right: 16px; bottom: 16px; padding: 8px 12px; border-radius: 8px; background: #FAFAF9; color: #1C1917; font: 600 12px/1.4 system-ui, sans-serif; }
`
  }
})()
