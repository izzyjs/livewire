import { test } from '@japa/runner'
import { Component } from '../../../src/component.js'
import { Testable } from '../../../src/features/support_testing/testable.js'
import { setupApp } from '../../helpers.js'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

class JsComponent extends Component {
  ping() {
    this.js("alert('hi')")
  }

  async render() {
    return Promise.resolve('<div>JS Component</div>')
  }
}

test.group('TestsJs mixin', (group) => {
  let testable: Testable

  group.each.setup(async ($test) => {
    const adonisrc = [
      "import { defineConfig } from '@adonisjs/core/app'",
      '',
      'export default defineConfig({',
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
        file: () => import('../../../providers/livewire_provider.js'),
        environment: ['test', 'web'],
      },
    ])
    const ctx = new HttpContextFactory().create()
    testable = new Testable(JsComponent, app, router, ctx)

    return () => {
      app.terminate()
      testable = null as any
    }
  })

  test('assertJs passes when the exact expression was queued', async ({ assert }) => {
    await testable.mount()
    await testable.call('ping')

    assert.doesNotThrow(() => {
      testable.assertJs("alert('hi')")
    })

    assert.throws(() => {
      testable.assertJs("alert('nope')")
    }, /Failed asserting that JS expression/)
  })

  test('assertNoJs passes before any js() call and fails after one', async ({ assert }) => {
    await testable.mount()

    assert.doesNotThrow(() => {
      testable.assertNoJs()
    })

    await testable.call('ping')

    assert.throws(() => {
      testable.assertNoJs()
    }, /Failed asserting that no JS was dispatched/)
  })
})
