import { inject } from '@adonisjs/core'
import { test } from '@japa/runner'
import { HttpContextFactory } from '@adonisjs/core/factories/http'
import { Component } from '../../src/component.js'
import { Testable } from '../../src/features/support_testing/testable.js'
import { setupApp } from '../helpers.js'
import vine from '@vinejs/vine'
import { computed } from '../../src/decorators/index.js'

/**
 * Test component for testing feature
 */
class Voice {
  say() {
    return 'from the container'
  }
}

class ServiceComponent extends Component {
  said = ''

  @inject()
  async save(voice: Voice) {
    this.said = voice.say()
  }

  refuse() {
    throw Object.assign(new Error('refused'), {
      handleLivewire: (component: ServiceComponent, stopPropagation: () => void) => {
        component.said = 'handled'
        stopPropagation()
      },
    })
  }

  async render() {
    return this.view.renderRaw('<div>{{ said }}</div>')
  }
}

class TestingComponent extends Component {
  name = ''
  count = 0
  items: string[] = []
  isActive = false

  increment() {
    this.count++
  }

  addItem(item: string) {
    this.items.push(item)
  }

  /**
   * A non-empty listener map makes SupportEvents.dehydrate() write a
   * `listeners` effect, but only while `context.mounting` is true.
   */
  getListeners() {
    return { 'some-event': 'increment' }
  }

  /**
   * Populates the error bag for the `name` property, giving
   * SupportValidation.dehydrate() a non-empty errors memo to write.
   */
  failValidation() {
    this.addError('name', 'Name is required')
  }

  /**
   * Clears the error bag, simulating a later call that re-validates
   * successfully after a previous failure.
   */
  fixValidation() {
    this.resetErrorBag()
  }

  async render() {
    return Promise.resolve(`<div>Hello ${this.name}, Count: ${this.count}</div>`)
  }
}

/**
 * Component that reads a cookie during mount
 */
class CookieReadingComponent extends Component {
  theme = 'light'

  async mount() {
    this.theme = this.ctx.request.plainCookie('theme', { encoded: false }) ?? 'light'
  }

  async render() {
    return Promise.resolve(`<div>Theme: ${this.theme}</div>`)
  }
}

/**
 * Component that validates with rules() inside an action
 */
class ValidatingComponent extends Component {
  title = ''
  saved = false

  rules() {
    return vine.object({ title: vine.string().minLength(3) })
  }

  async save() {
    await this.validate()
    this.saved = true
  }

  async render() {
    return Promise.resolve(`<div>${this.title}</div>`)
  }
}

/**
 * Component that reads the signed in user during mount
 */
class AuthReadingComponent extends Component {
  userName = ''

  async mount() {
    this.userName = (this.ctx as any).auth?.user?.name ?? 'guest'
  }

  async render() {
    return Promise.resolve(`<div>${this.userName}</div>`)
  }
}

/**
 * Component with a mount() that accepts params, used to verify auto-mount behavior
 */
class MountParamsComponent extends Component {
  greeting = ''
  mountCount = 0

  async mount(params: { name?: string } = {}) {
    this.greeting = `Hello, ${params.name ?? 'stranger'}`
    this.mountCount++
  }

  increment() {
    this.mountCount++
  }

  async render() {
    return Promise.resolve(`<div>${this.greeting}</div>`)
  }
}

/**
 * Component whose template reads @computed() values in @if, @elseif and mustaches
 */
class ComputedComponent extends Component {
  name = 'Ada'

  @computed()
  async detail() {
    return { screen: 'ok' as const, item: { name: this.name } }
  }

  async render() {
    return this.view.renderRaw(
      [
        '<div>',
        "@if(detail.screen === 'missing')",
        '  missing',
        '@else',
        '  name:{{ detail.item.name }}',
        '@end',
        '</div>',
      ].join('\n')
    )
  }
}

test.group('Support Testing Feature', (group) => {
  let testable: Testable

  group.each.setup(async ($test) => {
    const adonisrc = [
      "import { defineConfig } from '@adonisjs/core/app'",
      '',
      'export default defineConfig({',
      '  /*',
      '  |--------------------------------------------------------------------------',
      '  | Experimental flags',
      '  |--------------------------------------------------------------------------',
      '  |',
      '  | The following features will be enabled by default in the next major release',
      '  | of AdonisJS. You can opt into them today to avoid any breaking changes',
      '  | during upgrade.',
      '  |',
      '  */',
      '  experimental: {},',
      '})',
      '',
    ].join('\n')

    const kernel = [
      "import router from '@adonisjs/core/services/router'",
      "import server from '@adonisjs/core/services/server'",
      '',
      'server.use([])',
      '',
      'router.use([',
      "  () => import('@adonisjs/core/bodyparser_middleware'),",
      "  () => import('@adonisjs/session/session_middleware'),",
      '])',
      '',
    ].join('\n')

    await Promise.all([
      $test.context.fs.create('.env', ''),
      $test.context.fs.createJson('tsconfig.json', {
        'compilerOptions': {
          target: 'ESNext',
          module: 'NodeNext',
          lib: ['ESNext'],
          noUnusedLocals: true,
          noUnusedParameters: true,
          isolatedModules: true,
          removeComments: true,
          esModuleInterop: true,
          strictNullChecks: true,
          allowSyntheticDefaultImports: true,
          forceConsistentCasingInFileNames: true,
          strictPropertyInitialization: true,
          experimentalDecorators: true,
          noImplicitAny: true,
          strictBindCallApply: true,
          strictFunctionTypes: true,
          noImplicitThis: true,
          skipLibCheck: true,
        },
        'ts-node': {
          swc: true,
        },
      }),
      $test.context.fs.createJson('package.json', {
        name: 'adonisjs-livewire-test',
        version: '1.0.0',
      }),
      $test.context.fs.create('adonisrc.ts', adonisrc),
      $test.context.fs.create('vite.config.ts', `export default { plugins: [] }`),
      $test.context.fs.create('start/kernel.ts', kernel),
    ])
    const { app, router } = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['test', 'web'],
      },
    ])
    const ctx = new HttpContextFactory().create()
    testable = new Testable(TestingComponent, app, router, ctx)

    return () => {
      app.terminate()
      testable = null as any
    }
  })

  test('renders @computed() values like a real request', async ({ assert }) => {
    const instance = testable.instance()
    const computedTestable = new Testable(
      ComputedComponent,
      instance.app,
      (instance as any).router,
      instance.ctx
    )

    await computedTestable.mount()
    const html = computedTestable.html()
    assert.include(html, 'name:Ada')
    assert.notInclude(html, 'missing')

    // the next action is a new request: the computed value follows the state
    await computedTestable.set('name', 'Grace')
    assert.include(computedTestable.html(), 'name:Grace')
  })

  test('should create testable instance', async ({ assert, cleanup }) => {
    assert.instanceOf(testable, Testable)
    assert.instanceOf(testable.instance(), TestingComponent)
  })

  test('should set and get property values', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.set('name', 'John')
    await testable.set('count', 5)

    assert.equal(testable.get('name'), 'John')
    assert.equal(testable.get('count'), 5)
  }).tags(['aqui'])

  test('should call component methods', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.set('count', 0)
    await testable.call('increment')

    assert.equal(testable.get('count'), 1)

    await testable.call('increment')
    assert.equal(testable.get('count'), 2)
  })

  test('should toggle boolean properties', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.set('isActive', false)
    await testable.toggle('isActive')

    assert.equal(testable.get('isActive'), true)

    await testable.toggle('isActive')
    assert.equal(testable.get('isActive'), false)
  })

  test('should render HTML', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.set('name', 'Alice')
    await testable.set('count', 3)

    const html = testable.html()
    assert.include(html, 'Hello Alice')
    assert.include(html, 'Count: 3')
  })

  test('should assert property values', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.set('name', 'Bob')

    assert.doesNotThrow(() => {
      testable.assertSet('name', 'Bob')
    })

    assert.throws(() => {
      testable.assertSet('name', 'Alice')
    }, /Failed asserting that property/)
  })

  test('should assert HTML content', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.set('name', 'Charlie')

    assert.doesNotThrow(() => {
      testable.assertSee('Hello Charlie')
    })

    assert.throws(() => {
      testable.assertSee('Goodbye')
    }, /Failed asserting that/)
  })

  test('should assert array count', async ({ assert, cleanup }) => {
    await testable.mount()
    await testable.call('addItem', 'item1')
    await testable.call('addItem', 'item2')

    assert.doesNotThrow(() => {
      testable.assertCount('items', 2)
    })

    assert.throws(() => {
      testable.assertCount('items', 5)
    }, /Failed asserting that property.*has 5 items/)
  })

  test('should chain method calls', async ({ assert, cleanup }) => {
    await testable
      .mount()
      .set('name', 'David')
      .set('count', 10)
      .call('increment')
      .assertSet('name', 'David')
      .assertSet('count', 11)
      .assertSee('Hello David')

    assert.isTrue(true)
  })

  test('should assert raw HTML without escaping via assertSeeHtml', async ({ assert }) => {
    await testable.mount()
    await testable.set('name', '<b>Bob</b>')

    assert.doesNotThrow(() => {
      testable.assertSeeHtml('<b>Bob</b>')
    })

    assert.throws(() => {
      testable.assertSee('<b>Bob</b>')
    }, /Failed asserting that/)
  })

  test('should assert HTML does not contain raw string via assertDontSeeHtml', async ({
    assert,
  }) => {
    await testable.mount()
    await testable.set('name', 'Bob')

    assert.doesNotThrow(() => {
      testable.assertDontSeeHtml('<b>Charlie</b>')
    })

    await assert.rejects(async () => {
      await testable.set('name', '<b>Charlie</b>')
      testable.assertDontSeeHtml('<b>Charlie</b>')
    })
  })

  test('should assert values appear in order via assertSeeInOrder', async ({ assert }) => {
    await testable.mount()
    await testable.set('name', 'Dave')
    await testable.set('count', 7)

    assert.doesNotThrow(() => {
      testable.assertSeeInOrder(['Hello', 'Dave', 'Count', '7'])
    })

    assert.throws(() => {
      testable.assertSeeInOrder(['Count', '7', 'Hello', 'Dave'])
    }, /Failed asserting that/)
  })

  test('should re-render via refresh without changing properties', async ({ assert }) => {
    await testable.mount()
    await testable.set('name', 'Erin')

    const htmlBefore = testable.html()
    await testable.refresh()

    assert.equal(testable.html(), htmlBefore)
    assert.equal(testable.get('name'), 'Erin')
  })

  test('should only add the listeners effect during mount, not on later set()', async ({
    assert,
  }) => {
    await testable.mount()

    // mount is when `context.mounting` is true, so the listeners effect
    // (SupportEvents.dehydrate) is expected here.
    assert.deepEqual(testable.effects().listeners, ['some-event'])

    await testable.set('name', 'Frank')

    // Regression guard: BaseTestable reuses one componentContext for its
    // whole lifetime, so `mounting` must be reset to false after mount --
    // otherwise every subsequent set()/call()/toggle()/refresh() would
    // keep re-adding the mount-only `listeners` effect.
    assert.isUndefined(testable.effects().listeners)
  })

  test('assertHasNoErrors reflects cleared errors instead of a stale memo (regression)', async ({
    assert,
  }) => {
    await testable.mount()

    // Populate the error bag -- SupportValidation.dehydrate() writes a
    // non-empty `errors` memo since the error bag is non-empty.
    await testable.call('failValidation')
    testable.assertHasErrors('name')

    // Clear the error bag -- the component's live error bag is now empty,
    // but SupportValidation.dehydrate() only *writes* memo.errors while
    // non-empty, it never removes the key. If BaseTestable doesn't reset
    // `componentContext.memo` between calls, the previous non-empty
    // `errors` memo lingers and TestsValidation.errors() reads it before
    // ever consulting the (now-empty) live error bag, so this assertion
    // would incorrectly fail.
    await testable.call('fixValidation')

    assert.doesNotThrow(() => {
      testable.assertHasNoErrors()
    })
  })
})

test.group('Livewire.test() fluent setup', (group) => {
  let app: any
  let livewire: any

  group.each.setup(async ($test) => {
    const adonisrc = [
      "import { defineConfig } from '@adonisjs/core/app'",
      '',
      'export default defineConfig({',
      '  /*',
      '  |--------------------------------------------------------------------------',
      '  | Experimental flags',
      '  |--------------------------------------------------------------------------',
      '  |',
      '  | The following features will be enabled by default in the next major release',
      '  | of AdonisJS. You can opt into them today to avoid any breaking changes',
      '  | during upgrade.',
      '  |',
      '  */',
      '  experimental: {},',
      '})',
      '',
    ].join('\n')

    const kernel = [
      "import router from '@adonisjs/core/services/router'",
      "import server from '@adonisjs/core/services/server'",
      '',
      'server.use([])',
      '',
      'router.use([',
      "  () => import('@adonisjs/core/bodyparser_middleware'),",
      "  () => import('@adonisjs/session/session_middleware'),",
      '])',
      '',
    ].join('\n')

    await Promise.all([
      $test.context.fs.create('.env', ''),
      $test.context.fs.createJson('tsconfig.json', {
        'compilerOptions': {
          target: 'ESNext',
          module: 'NodeNext',
          lib: ['ESNext'],
          noUnusedLocals: true,
          noUnusedParameters: true,
          isolatedModules: true,
          removeComments: true,
          esModuleInterop: true,
          strictNullChecks: true,
          allowSyntheticDefaultImports: true,
          forceConsistentCasingInFileNames: true,
          strictPropertyInitialization: true,
          experimentalDecorators: true,
          noImplicitAny: true,
          strictBindCallApply: true,
          strictFunctionTypes: true,
          noImplicitThis: true,
          skipLibCheck: true,
        },
        'ts-node': {
          swc: true,
        },
      }),
      $test.context.fs.createJson('package.json', {
        name: 'adonisjs-livewire-test',
        version: '1.0.0',
      }),
      $test.context.fs.create('adonisrc.ts', adonisrc),
      $test.context.fs.create('vite.config.ts', `export default { plugins: [] }`),
      $test.context.fs.create('start/kernel.ts', kernel),
    ])

    const setup = await setupApp([
      {
        file: () => import('../../providers/livewire_provider.js'),
        environment: ['test', 'web'],
      },
    ])
    app = setup.app
    livewire = await app.container.make('livewire')

    return () => app.terminate()
  })

  test('call() injects services and runs the exception handlers', async ({ assert }) => {
    const injected = await livewire.test(ServiceComponent).call('save')
    assert.equal(injected.get('said'), 'from the container')

    const refused = await livewire.test(ServiceComponent).call('refuse')
    assert.equal(refused.get('said'), 'handled')
  })

  test('withCookie should apply the cookie to the test request', async ({ assert }) => {
    const testable = await livewire.withCookie('theme', 'dark').test(CookieReadingComponent)

    assert.equal(testable.get('theme'), 'dark')
  })

  test('withCookies should apply multiple cookies to the test request', async ({ assert }) => {
    const testable = await livewire
      .withCookies({ theme: 'dark', locale: 'pt-BR' })
      .test(CookieReadingComponent)

    assert.equal(testable.get('theme'), 'dark')
  })

  test('test() mounts immediately with the given params, no separate .mount() call', async ({
    assert,
  }) => {
    const testable = await livewire.test(MountParamsComponent, { name: 'Ada' })

    assert.equal(testable.get('greeting'), 'Hello, Ada')
    assert.equal(testable.get('mountCount'), 1)
  })

  test('test() result chains directly into call()/assertions with no .mount() in the chain', async ({
    assert,
  }) => {
    await livewire
      .test(MountParamsComponent, { name: 'Grace' })
      .call('increment')
      .assertSet('mountCount', 2)
  })

  test('BREAKING CHANGE: the old two-step .test(X).mount() form now double-mounts', async ({
    assert,
  }) => {
    const testable = await livewire
      .test(MountParamsComponent, { name: 'Ada' })
      .mount({ name: 'Ada' })

    assert.equal(testable.get('mountCount'), 2)
  })

  test('call() keeps validation errors in the error bag, as an HTTP request does', async ({
    assert,
  }) => {
    const testable = await livewire
      .test(ValidatingComponent)
      .set('title', 'x')
      .call('save')
      .assertHasErrors('title')
      .assertSet('saved', false)
      .set('title', 'Valid title')
      .call('save')
      .assertHasNoErrors()

    assert.isTrue(testable.get('saved'))
  })

  test('call() still throws errors that are not validation errors', async ({ assert }) => {
    await assert.rejects(() => livewire.test(ValidatingComponent).call('save', 'x').call('missing'))
  })

  test('actingAs() signs the user in when the test context has no auth', async ({ assert }) => {
    // A stand-in for @adonisjs/auth's manager: same contract as the real one
    // (createAuthenticator, defaultGuard, use(), checkUsing(), user).
    const guards: Record<string, any> = {}
    app.container.singleton('auth.manager' as any, () => ({
      createAuthenticator() {
        let attempted: string | undefined
        return {
          defaultGuard: 'web',
          use(name = 'web') {
            guards[name] ??= {
              user: undefined,
              isAuthenticated: false,
              authenticationAttempted: false,
              async check() {
                return this.isAuthenticated
              },
            }
            return guards[name]
          },
          async checkUsing(names: string[]) {
            attempted = names[0]
            return this.use(attempted).check()
          },
          get user() {
            return attempted ? this.use(attempted).user : undefined
          },
        }
      },
    }))

    const testable = await livewire.actingAs({ name: 'Ada' }).test(AuthReadingComponent)

    assert.equal(testable.get('userName'), 'Ada')
    assert.isTrue(guards.web.isAuthenticated)
  })

  test('actingAs() does not leak into the next test()', async ({ assert }) => {
    const testable = await livewire.test(AuthReadingComponent)
    assert.equal(testable.get('userName'), 'guest')
  })
})
