import { test } from '@japa/runner'
import { compose } from '@poppinss/utils'
import { livewireContext, DataStore } from '../../../src/store.js'
import ComponentContext from '../../../src/component_context.js'
import { HandlesStream } from '../../../src/features/support_stream/handles_stream.js'
import {
  StreamWriter,
  getStreamWriter,
} from '../../../src/features/support_stream/stream_writer.js'
import { BaseComponent } from '../../../src/base_component.js'

class StreamTestComponent extends compose(BaseComponent, HandlesStream) {
  app = {} as any
  ctx = {} as any

  constructor(id: string = 'test-123') {
    super()
    this.setId(id)
    this.setName('stream-test')
  }

  __getRouter() {
    return { commited: true } as any
  }

  async render() {
    return '<div>Stream Test</div>'
  }
}

/**
 * A minimal fake of the raw Node `ServerResponse` surface `StreamWriter`
 * touches, plus a fake `HttpContext` wrapping it — enough to unit-test
 * the real write path without spinning up an actual HTTP server.
 */
function createMockCtx() {
  const headers: Record<string, string> = {}
  const chunks: string[] = []
  let statusCode: number | null = null
  let ended = false

  const rawResponse = {
    setHeader: (key: string, value: string) => {
      headers[key] = value
    },
    writeHead: (code: number) => {
      statusCode = code
    },
    write: (chunk: string) => {
      chunks.push(chunk)
      return true
    },
    end: () => {
      ended = true
    },
  }

  const ctx = { response: { response: rawResponse } } as any

  return {
    ctx,
    headers,
    chunks,
    get statusCode() {
      return statusCode
    },
    get ended() {
      return ended
    },
    parsedChunks() {
      return chunks.map((c) => JSON.parse(c))
    },
  }
}

function withComponentContext(
  component: StreamTestComponent,
  ctx: any,
  callback: () => void | Promise<void>
) {
  return livewireContext.run(
    {
      dataStore: new DataStore('test'),
      context: new ComponentContext(component),
      features: [],
      ctx,
    },
    callback
  )
}

test.group('HandlesStream', () => {
  test('stream() writes an NDJSON frame to the raw response immediately', ({ assert }) => {
    const component = new StreamTestComponent('comp-1')
    const mock = createMockCtx()

    withComponentContext(component, mock.ctx, () => {
      component.stream('messages', '<p>Hello</p>')
    })

    assert.equal(mock.chunks.length, 1)
    const [frame] = mock.parsedChunks()
    assert.isTrue(frame.stream)
    assert.isTrue(frame.endStream)
    assert.deepEqual(frame.body, {
      id: 'comp-1',
      type: 'directive',
      name: 'messages',
      content: '<p>Hello</p>',
      mode: 'append',
    })
  })

  test('stream() defaults to append mode, supports replace', ({ assert }) => {
    const component = new StreamTestComponent('comp-2')
    const mock = createMockCtx()

    withComponentContext(component, mock.ctx, () => {
      component.stream('status', '<span>Done</span>', 'replace')
    })

    assert.equal(mock.parsedChunks()[0].body.mode, 'replace')
  })

  test('stream() sends response headers on the first call only', ({ assert }) => {
    const component = new StreamTestComponent('comp-3')
    const mock = createMockCtx()

    withComponentContext(component, mock.ctx, () => {
      component.stream('log', '<p>1</p>')
      component.stream('log', '<p>2</p>')
    })

    assert.equal(mock.statusCode, 200)
    assert.equal(mock.headers['x-livewire-stream'], 'true')
    assert.equal(mock.chunks.length, 2)
  })

  test('stream() is a no-op outside a request context (no ctx)', ({ assert }) => {
    const component = new StreamTestComponent('comp-4')

    // No livewireContext.run() at all — getLivewireContext() returns undefined.
    assert.doesNotThrow(() => component.stream('log', '<p>1</p>'))
  })
})

test.group('StreamWriter', () => {
  test('used stays false until write() is called', ({ assert }) => {
    const mock = createMockCtx()
    const writer = getStreamWriter(mock.ctx)

    assert.isFalse(writer.used)
    assert.isNull(mock.statusCode)

    writer.write({ id: 'x', type: 'directive', name: 'n', content: 'c', mode: 'append' })

    assert.isTrue(writer.used)
    assert.equal(mock.statusCode, 200)
  })

  test('getStreamWriter() returns the same instance for the same ctx', ({ assert }) => {
    const mock = createMockCtx()
    assert.strictEqual(getStreamWriter(mock.ctx), getStreamWriter(mock.ctx))
  })

  test('getStreamWriter() returns a distinct instance per ctx', ({ assert }) => {
    const a = createMockCtx()
    const b = createMockCtx()
    assert.notStrictEqual(getStreamWriter(a.ctx), getStreamWriter(b.ctx))
  })

  test('finish() writes the final response as the last line and ends the connection', ({
    assert,
  }) => {
    const mock = createMockCtx()
    const writer = new StreamWriter(mock.ctx)

    writer.write({ id: 'x', type: 'directive', name: 'n', content: 'c', mode: 'append' })
    writer.finish({ components: [], assets: [] })

    assert.equal(mock.chunks.length, 2)
    assert.deepEqual(JSON.parse(mock.chunks[1]), { components: [], assets: [] })
    assert.isTrue(mock.ended)
  })
})
