import { test } from '@japa/runner'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  RecordingStore,
  cleanRecording,
  importPath,
  recordingTest,
  type Recording,
} from '../../src/devtools/recordings.js'

const step = (overrides: Record<string, unknown> = {}) => ({
  component: 'activities',
  index: 0,
  updates: {},
  calls: [],
  ...overrides,
})

test.group('Devtools recordings', () => {
  test('checks what the panel sends', ({ assert }) => {
    assert.equal(cleanRecording({ url: '/a', steps: [step()] }), 'Give the recording a name')
    assert.equal(
      cleanRecording({ name: 'x', url: 'http://evil', steps: [step()] }),
      'The recording has no page'
    )
    assert.equal(cleanRecording({ name: 'x', url: '/a', steps: [] }), 'The recording has no steps')
    assert.match(
      String(
        cleanRecording({ name: 'x', url: '/a', steps: Array.from({ length: 201 }, () => step()) })
      ),
      /at most 200/
    )
    const clean: any = cleanRecording({
      name: ' Done ',
      url: '/activities',
      steps: [step({ index: '2', calls: [{ method: 'toggle', params: [5] }, { nope: 1 }] })],
    })
    assert.equal(clean.name, 'Done')
    assert.equal(clean.steps[0].index, 2)
    assert.deepEqual(clean.steps[0].calls, [{ method: 'toggle', params: [5] }])
    assert.isTrue(clean.steps[0].replayable)
  })

  test('saves, lists, reads and deletes', async ({ assert }) => {
    const store = new RecordingStore(join(mkdtempSync(join(tmpdir(), 'lw-rec-')), 'recordings'))
    assert.deepEqual(await store.list(), [])
    const saved = await store.save({
      name: 'Complete an activity',
      url: '/activities',
      steps: [step()],
    })
    assert.match(saved.id, /^complete-an-activity-[0-9a-f]{6}$/)
    const [listed] = await store.list()
    assert.include(listed, { id: saved.id, steps: 1, url: '/activities' })
    assert.deepEqual(listed.components, ['activities'])
    const read = await store.get(saved.id)
    assert.equal(read.name, 'Complete an activity')
    await assert.rejects(() => store.get('../../etc/passwd'), 'No such recording')
    await store.delete(saved.id)
    assert.deepEqual(await store.list(), [])
  })

  test('finds the import alias of a component from package.json', ({ assert }) => {
    const root = mkdtempSync(join(tmpdir(), 'lw-imports-'))
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        imports: { '#models/*': './app/models/*.js', '#livewire/*': './app/livewire/*.js' },
      })
    )
    assert.equal(importPath(root, 'app/livewire/activities.ts'), '#livewire/activities')
    assert.equal(importPath(root, 'app/livewire/deals/board.ts'), '#livewire/deals/board')
    assert.isNull(importPath(root, 'resources/views/livewire/counter.edge'))
  })

  test('exports a Japa test that plays the steps and checks what changed', ({ assert }) => {
    const root = mkdtempSync(join(tmpdir(), 'lw-export-'))
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ imports: { '#livewire/*': './app/livewire/*.js' } })
    )
    const recording: Recording = {
      id: 'done-abc123',
      name: 'Complete an activity',
      url: '/activities',
      createdAt: '2026-12-14T10:00:00.000Z',
      steps: [
        {
          component: 'activities',
          index: 0,
          updates: { filter: 'done' },
          calls: [{ method: '$set', params: [] }],
          before: { filter: 'pending', mine: false, when: { date: 'x' } },
          after: { filter: 'done', mine: false, when: { date: 'y' } },
        },
        {
          component: 'activities',
          index: 0,
          updates: {},
          calls: [{ method: 'toggle', params: [59] }],
          after: { filter: 'done', mine: false, when: { date: 'z' } },
        },
        {
          component: 'activities',
          index: 0,
          updates: {},
          calls: [{ method: '$refresh', params: [] }],
        },
        {
          component: 'activities',
          index: 0,
          updates: { photo: 'livewire-file:abc' },
          calls: [],
          replayable: false,
        },
      ],
    }
    const code = recordingTest(
      recording,
      { activities: { source: 'app/livewire/activities.ts' } },
      root
    )
    assert.include(code, "import Activities from '#livewire/activities'")
    assert.include(code, 'test("Complete an activity", async () => {')
    assert.include(code, 'await Livewire.test(Activities)')
    assert.include(code, '.set("filter", "done")')
    assert.include(code, '.call("toggle", 59)')
    assert.include(code, '.refresh()')
    assert.include(code, '.assertSet("filter", "done")')
    // Unchanged values and objects Livewire sends in a special form are not asserted
    assert.notInclude(code, 'assertSet("mine"')
    assert.notInclude(code, 'assertSet("when"')
    assert.notInclude(code, '$set')
    assert.include(code, 'Left out: a file upload.')
  })
})
