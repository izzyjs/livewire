import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { setupApp } from '../../helpers.js'
import { Component } from '../../../src/component.js'
import { bind } from '../../../src/decorators/index.js'
import { LivewireFactory } from '../../../factories/livewire_factory.js'

/**
 * `@bind()` reflects a decorated method's parameter TYPES (via
 * `reflect-metadata`'s `design:paramtypes`, requires
 * `emitDecoratorMetadata`) and, for any parameter whose type has a
 * static `findOrFail` (real Lucid models qualify — `findForRequest`/
 * `findRelatedForRequest` are also checked but nothing in this codebase
 * ever defines or calls them), resolves it by calling
 * `Type.findOrFail(params[paramName])` before invoking the method —
 * `src/decorators/index.ts`'s `bind()` + `src/request_handler.ts`'s
 * `isResourceModel`/binding-resolution loop in `mount()`.
 *
 * Untested before this file (grep for `bind` under tests/ found nothing)
 * — verified end-to-end here rather than assumed from reading the
 * source alone, given the calling convention isn't obvious from the
 * decorator code in isolation (see the first test below).
 */
class FakePost {
  constructor(
    public id: number,
    public title: string
  ) {}

  static async findOrFail(id: string | number) {
    if (Number(id) !== 1) throw new Error('not found')
    return new FakePost(Number(id), 'Hello World')
  }
}

class ShowPost extends Component {
  declare post: FakePost

  // The FIRST parameter is always the raw params object — request_handler.ts's
  // binding-resolution loop starts at index 1, never touching index 0 — so a
  // `@bind()` mount() call is `mount(params, ...typedParams)`, not a single
  // `mount(post: Post)` matching the route param name directly like PHP Livewire.
  @bind()
  async mount(_params: Record<string, any>, post: FakePost) {
    this.post = post
  }

  async render() {
    return `<div>${this.post.title}</div>`
  }
}

test.group('@bind() route model binding', () => {
  // Expect a "Property type not supported in Livewire" console.error here —
  // FakePost has no matching Synth (only real Lucid models do), and
  // SnapshotManager.dehydrate() logs-and-falls-back rather than throwing
  // (snapshot_manager.ts:83-97). Pre-existing framework behavior, unrelated
  // to @bind() — the resolution being verified below (mount.post.title)
  // happens before that dehydrate step runs.
  test("resolves a typed mount() parameter via the type's static findOrFail, keyed by matching param name", async ({
    assert,
    cleanup,
  }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('show-post', ShowPost)

    const ctx = new HttpContextFactory().create()
    const html = await livewire.mount(ctx, 'show-post', { post: 1 })

    assert.include(html!, 'Hello World')
  })

  test('propagates a rejection from findOrFail (e.g. not found)', async ({ assert, cleanup }) => {
    const { app } = await setupApp()
    cleanup(() => app.terminate())

    const livewire = new LivewireFactory(app).create()
    livewire.component('show-post', ShowPost)

    const ctx = new HttpContextFactory().create()

    await assert.rejects(() => livewire.mount(ctx, 'show-post', { post: 999 }))
  })
})
