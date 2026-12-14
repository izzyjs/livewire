import { test } from '@japa/runner'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { tokenize, outerHtml, decodeEntities } from '../../src/devtools/html.js'
import {
  checkHtml,
  extractComponents,
  findDuplicateIds,
  findEdgeTagsAsText,
  findUnstableIds,
} from '../../src/devtools/rules.js'
import { describeAction, formatIssue, LivewireDevtools } from '../../src/devtools/devtools.js'
import { TemplateSources } from '../../src/devtools/sources.js'
import { editorUrl } from '../../src/devtools/install.js'
import livewireVite from '../../src/vite/plugin.js'

const plain = {
  red: String,
  green: String,
  yellow: String,
  cyan: String,
  dim: String,
  bold: String,
}

function app() {
  const root = mkdtempSync(join(tmpdir(), 'lw-devtools-'))
  const views = join(root, 'resources/views')
  mkdirSync(join(views, 'livewire'), { recursive: true })
  return {
    root,
    views,
    livewire: join(views, 'livewire'),
    write(path: string, contents: string) {
      writeFileSync(join(views, path), contents)
    },
  }
}

test.group('devtools html', () => {
  test('tokenizes tags, attributes and text', ({ assert }) => {
    const tokens = tokenize('<div id="a" hidden><p class=x>hi &amp; bye</p><!-- c --></div>')
    const starts = tokens.filter((t) => t.type === 'start') as any[]
    assert.deepEqual(
      starts.map((t) => t.name),
      ['div', 'p']
    )
    assert.equal(starts[0].attrs.id, 'a')
    assert.equal(starts[0].attrs.hidden, '')
    assert.equal(starts[1].attrs.class, 'x')
    const text = tokens.find((t) => t.type === 'text') as any
    assert.deepEqual(text.parents, ['div', 'p'])
    assert.isTrue(tokens.some((t) => t.type === 'comment'))
  })

  test('decodes entities', ({ assert }) => {
    assert.equal(decodeEntities('&lt;a&gt; &quot;b&quot; &#64; &#x40;'), '<a> "b" @ @')
  })

  test('returns the outer html of an element', ({ assert }) => {
    const html = '<main><div id="x"><span>a</span><br></div><p>b</p></main>'
    const tokens = tokenize(html)
    const index = tokens.findIndex((t) => t.type === 'start' && t.attrs.id === 'x')
    assert.equal(outerHtml(html, tokens, index), '<div id="x"><span>a</span><br></div>')
  })
})

test.group('devtools rules', () => {
  test('finds Edge tags printed as text', ({ assert }) => {
    const issues = findEdgeTagsAsText(
      tokenize("<span>Call @svg('phone', { class: 'size-4' })</span>")
    )
    assert.lengthOf(issues, 1)
    assert.equal(issues[0].rule, 'edge/tag-as-text')
    assert.equal(issues[0].level, 'error')
    assert.include(issues[0].found!, "@svg('phone'")
  })

  test('finds mustache printed as text', ({ assert }) => {
    const issues = findEdgeTagsAsText(tokenize('<p>Hello {{ user.name }}</p>'))
    assert.lengthOf(issues, 1)
    assert.equal(issues[0].rule, 'edge/mustache-as-text')
  })

  test('ignores emails, code and scripts', ({ assert }) => {
    const html = [
      '<p>Mail demo@izzy.dev or @john</p>',
      "<code>@svg('x')</code>",
      '<pre>{{ a }}</pre>',
      '<script>const a = "@if(x)"</script>',
      '<textarea>@each(x)</textarea>',
    ].join('')
    assert.lengthOf(findEdgeTagsAsText(tokenize(html)), 0)
  })

  test('finds duplicate ids, outside templates', ({ assert }) => {
    const issues = findDuplicateIds(
      tokenize(
        '<div id="a"></div><div id="a"></div><template><i id="b"></i></template><i id="b"></i>'
      )
    )
    assert.lengthOf(issues, 1)
    assert.equal(issues[0].rule, 'html/duplicate-id')
    assert.include(issues[0].message, 'a')
  })

  test('checkHtml runs the page rules', ({ assert }) => {
    const issues = checkHtml('<div id="a">@svg(\'x\')</div><div id="a"></div>')
    assert.sameMembers(
      issues.map((i) => i.rule),
      ['edge/tag-as-text', 'html/duplicate-id']
    )
  })

  test('finds ids that change between renders', ({ assert }) => {
    const before = '<div><input name="time" id="t-1a2b"><button id="ok">Ok</button></div>'
    const after = '<div><input name="time" id="t-9f8e"><button id="ok">Ok</button></div>'
    const issues = findUnstableIds(before, after)
    assert.lengthOf(issues, 1)
    assert.equal(issues[0].rule, 'livewire/unstable-id')
    assert.include(issues[0].message, 'name="time"')
    assert.equal(issues[0].found, 'id="t-1a2b" → id="t-9f8e"')
    assert.lengthOf(findUnstableIds(before, before), 0)
  })

  test('does not pair elements of different keyed rows', ({ assert }) => {
    // A filter swapped the rows: other records, other ids, nothing recreated
    const rows = (ids: number[]) =>
      ids
        .map(
          (id) =>
            `<li wire:key="activity-${id}"><input aria-label="Complete Call" id="done-${id}"><br><izzy-menu id="menu-${id}"></izzy-menu></li>`
        )
        .join('')
    assert.lengthOf(findUnstableIds(rows([59, 60]), rows([18, 21])), 0)
    // The same row whose inner id changed is still reported
    const changed = findUnstableIds(
      '<li wire:key="r1"><input name="a" id="x-1"></li>',
      '<li wire:key="r1"><input name="a" id="x-2"></li>'
    )
    assert.lengthOf(changed, 1)
  })

  test('reports a changing element in a loop once', ({ assert }) => {
    const render = (seed: string) =>
      [1, 2, 3].map((n) => `<div role="menu" id="m-${seed}${n}"></div>`).join('')
    const issues = findUnstableIds(render('a'), render('b'))
    assert.lengthOf(issues, 1)
    assert.match(issues[0].message, /^3 elements with ids m-… get new ids/)
  })

  test('extracts Livewire components', ({ assert }) => {
    const snapshot = JSON.stringify({ memo: { name: 'activities' } }).replaceAll('"', '&quot;')
    const html = `<body><div wire:snapshot="${snapshot}" wire:id="abc"><p>x</p></div></body>`
    const [component] = extractComponents(html)
    assert.equal(component.id, 'abc')
    assert.equal(component.name, 'activities')
    assert.equal(component.html, `<div wire:snapshot="${snapshot}" wire:id="abc"><p>x</p></div>`)
  })
})

test.group('devtools sources', () => {
  test('finds @each without wire:key', ({ assert }) => {
    const fs = app()
    fs.write(
      'livewire/list.edge',
      [
        '<ul>',
        '  @each(deal in deals)',
        '    {{-- row --}}',
        '    @let(total = deal.total)',
        '    <li',
        '      class="row">',
        '      {{ deal.name }}',
        '    </li>',
        '  @end',
        '  @each(contact in contacts)',
        '    <li wire:key="c-{{ contact.id }}">{{ contact.name }}</li>',
        '  @end',
        '</ul>',
      ].join('\n')
    )
    const issues = new TemplateSources(fs.root, fs.views).findEachWithoutKey(fs.livewire)
    assert.lengthOf(issues, 1)
    assert.equal(issues[0].file, 'resources/views/livewire/list.edge')
    assert.equal(issues[0].line, 5)
  })

  test('accepts a component with wire:key over many lines', ({ assert }) => {
    const fs = app()
    fs.write(
      'livewire/list.edge',
      [
        '@each(deal in deals)',
        '  @card({',
        "    'wire:key': deal.id,",
        '  })',
        '  @end',
        '@end',
      ].join('\n')
    )
    assert.lengthOf(new TemplateSources(fs.root, fs.views).findEachWithoutKey(fs.livewire), 0)
  })

  test('finds Edge tags that do not start their line', ({ assert }) => {
    const fs = app()
    fs.write(
      'page.edge',
      [
        "<span class=\"icon\">@svg('lucide:phone', { class: 'size-4' })</span>",
        "  @svg('lucide:mail')",
        '<p>Write to demo@izzy.dev (any time) or @@escaped(x)</p>',
        "<div>{{-- @svg('commented') --}}</div>",
        '{{--',
        "  <b>@svg('commented too')</b>",
        '--}}',
        '<style>',
        '  .a { } @media(min-width: 1px) { }',
        '</style>',
        '<script>',
        '  const s = "x @foo(1)"',
        '</script>',
        "<li>@!ui.badge({ text: 'x' })</li>",
        '<button @click="open()">Open</button>',
      ].join('\n')
    )
    const issues = new TemplateSources(fs.root, fs.views).findInlineTags()
    assert.deepEqual(
      issues.map((issue) => [issue.rule, issue.line]),
      [
        ['edge/tag-as-text', 1],
        ['edge/tag-as-text', 14],
      ]
    )
    assert.equal(issues[0].file, 'resources/views/page.edge')
    assert.match(issues[0].found!, /^@svg\('lucide:phone'/)
  })

  test('keeps one entry when a page shows a tag the template check found', ({ assert }) => {
    const fs = app()
    fs.write('livewire/a.edge', "<div>\n  <span>@svg('phone')</span>\n</div>")
    const tools = new LivewireDevtools({
      appRoot: fs.root,
      viewsDir: fs.views,
      livewireDir: fs.livewire,
      reportFile: false,
      print: false,
    })
    assert.lengthOf(tools.checkTemplates(), 1)
    assert.lengthOf(tools.checkPage('/', "<span>@svg('phone')</span>"), 0)
    assert.lengthOf(tools.issues, 1)
  })

  test('locates text, Livewire templates first', ({ assert }) => {
    const fs = app()
    fs.write('page.edge', "<p>@svg('phone')</p>")
    fs.write('livewire/a.edge', "<div>\n  <span>@svg('phone')</span>\n</div>")
    const found = new TemplateSources(fs.root, fs.views).locate("@svg('phone')", fs.livewire)
    assert.deepEqual(found, { file: 'resources/views/livewire/a.edge', line: 2 })
  })
})

test.group('devtools collector', () => {
  function devtools() {
    const fs = app()
    const output: string[] = []
    const tools = new LivewireDevtools({
      appRoot: fs.root,
      viewsDir: fs.views,
      livewireDir: fs.livewire,
      reportFile: false,
      print: true,
      write: (text) => output.push(text),
    })
    return { fs, tools, output }
  }

  test('points an issue at its template line and keeps one entry', ({ assert }) => {
    const { fs, tools, output } = devtools()
    fs.write('livewire/activities.edge', "<div>\n  <span>@svg('phone')</span>\n</div>")
    const html = "<main><span>@svg('phone')</span></main>"
    assert.lengthOf(tools.checkPage('/activities', html), 1)
    assert.lengthOf(tools.checkPage('/activities', html), 0)
    assert.lengthOf(tools.issues, 1)
    assert.equal(tools.issues[0].count, 2)
    assert.equal(tools.issues[0].file, 'resources/views/livewire/activities.edge')
    assert.equal(tools.issues[0].line, 2)
    assert.deepEqual(tools.summary(), { errors: 1, warnings: 0 })
    assert.lengthOf(output, 1)
  })

  test('compares a component update with its last render', ({ assert }) => {
    const { tools } = devtools()
    const page = (id: string) =>
      `<div wire:snapshot="{}" wire:id="c1"><input name="due" id="${id}"></div>`
    tools.checkPage('/', page('due-1'))
    const issues = tools.checkUpdate('/', { id: 'c1', name: 'activities' }, page('due-2'))
    assert.lengthOf(issues, 1)
    assert.equal(issues[0].rule, 'livewire/unstable-id')
    assert.equal(issues[0].component, 'activities')
  })

  test('formats an issue for the terminal', ({ assert }) => {
    const text = formatIssue(
      {
        rule: 'edge/tag-as-text',
        level: 'error',
        message: 'Edge tag printed as text',
        why: '',
        fix: 'Put it on its own line',
        file: 'a.edge',
        line: 3,
      },
      plain
    )
    assert.include(text, '✖ livewire  Edge tag printed as text')
    assert.include(text, 'a.edge:3')
    assert.include(text, 'Put it on its own line')
  })

  test('describes an update', ({ assert }) => {
    assert.equal(
      describeAction({ updates: { kind: 'email' }, calls: [{ method: 'save' }] }),
      'kind = "email", save()'
    )
  })
})

test.group('devtools fixes and panel', () => {
  test('drops issues that are gone and tells listeners', async ({ assert }) => {
    const fs = app()
    const output: string[] = []
    const tools = new LivewireDevtools({
      appRoot: fs.root,
      viewsDir: fs.views,
      livewireDir: fs.livewire,
      reportFile: false,
      print: true,
      write: (text) => output.push(text),
    })
    let changes = 0
    tools.onChange(() => changes++)

    fs.write('page.edge', "<p>@svg('x')</p>")
    tools.checkTemplates()
    assert.equal(tools.summary().errors, 1)
    assert.equal(tools.issues[0].source, 'template')

    fs.write('page.edge', "<p>\n  @svg('x')\n</p>")
    tools.checkTemplates()
    assert.equal(tools.summary().errors, 0)
    assert.match(output.join(''), /fixed: @svg is not at the start of its line/)

    await new Promise((resolve) => setTimeout(resolve, 150))
    assert.isAtLeast(changes, 1)
  })

  test('a page check only forgets issues of that page', ({ assert }) => {
    const { tools } = (() => {
      const fs = app()
      return {
        tools: new LivewireDevtools({
          appRoot: fs.root,
          viewsDir: fs.views,
          livewireDir: fs.livewire,
          reportFile: false,
          print: false,
        }),
      }
    })()
    tools.checkPage('/a', '<i id="x"></i><i id="x"></i>')
    tools.checkPage('/b', '<i id="y"></i><i id="y"></i>')
    assert.lengthOf(tools.issues, 2)
    tools.checkPage('/a', '<i id="x"></i>')
    assert.deepEqual(
      tools.issues.map((issue) => issue.url),
      ['/b']
    )
  })

  test('builds editor links', ({ assert }) => {
    assert.equal(editorUrl('vscode'), 'vscode://file/{file}:{line}')
    assert.equal(editorUrl('phpstorm'), 'phpstorm://open?file={file}&line={line}')
    assert.equal(
      editorUrl('idea://open?file={file}&line={line}'),
      'idea://open?file={file}&line={line}'
    )
    assert.isNull(editorUrl('unknown'))
    assert.isNull(editorUrl(false))
  })
})

test.group('vite plugin', () => {
  function fakeServer(root: string) {
    const logs: Array<[string, string]> = []
    const sent: any[] = []
    const watchers: Record<string, (file: string) => void> = {}
    let onConnection = () => {}
    const server = {
      config: {
        root,
        logger: {
          info: (m: string) => logs.push(['info', m]),
          warn: (m: string) => logs.push(['warn', m]),
          error: (m: string) => logs.push(['error', m]),
        },
      },
      watcher: { on: (event: string, fn: (file: string) => void) => (watchers[event] = fn) },
      ws: {
        send: (payload: any) => sent.push(payload),
        on: (_event: string, fn: () => void) => (onConnection = fn),
      },
    }
    return { server, logs, sent, watchers, connect: () => onConnection() }
  }

  test('reports a template saved with a tag that Edge prints as text', async ({ assert }) => {
    delete (globalThis as any).__adonisLivewireDevtools
    const fs = app()
    fs.write('page.edge', '<p>ok</p>')
    const fake = fakeServer(fs.root)
    livewireVite().configureServer(fake.server as any)
    await new Promise((resolve) => setTimeout(resolve, 10))

    fs.write('page.edge', "<p>\n  <b>@svg('x')</b>\n</p>")
    fake.watchers.change(join(fs.views, 'page.edge'))
    assert.equal(fake.logs[0][0], 'error')
    assert.include(fake.logs[0][1], 'resources/views/page.edge:2')

    await new Promise((resolve) => setTimeout(resolve, 80))
    assert.equal(fake.sent[0].type, 'error')
    assert.equal(fake.sent[0].err.loc.line, 2)
    assert.include(fake.sent[0].err.frame, "> 2 |   <b>@svg('x')</b>")

    // A page reload reconnects: the overlay comes back while the error is there
    fake.connect()
    await new Promise((resolve) => setTimeout(resolve, 150))
    assert.lengthOf(fake.sent, 2)

    fs.write('page.edge', "<p>\n  @svg('x')\n</p>")
    fake.watchers.change(join(fs.views, 'page.edge'))
    assert.match(fake.logs.at(-1)![1], /fixed/)
    fake.connect()
    await new Promise((resolve) => setTimeout(resolve, 150))
    assert.lengthOf(fake.sent, 2)
  })

  test('ignores files that are not templates', ({ assert }) => {
    const fs = app()
    const fake = fakeServer(fs.root)
    livewireVite().configureServer(fake.server as any)
    fake.watchers.change(join(fs.root, 'app/models/user.ts'))
    assert.lengthOf(fake.logs, 0)
  })
})
