import { test } from '@japa/runner'
import vine from '@vinejs/vine'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

import { Component } from '../src/component.js'
import { Form } from '../src/form.js'
import {
  async,
  bind,
  computed,
  js,
  json,
  locked,
  on,
  renderless,
  transition,
} from '../src/decorators/index.js'
import Computed from '../src/features/support_computed/computed.js'
import Js from '../src/features/support_js/js.js'
import Json from '../src/features/support_json/json.js'
import Async from '../src/features/support_async/async.js'
import On from '../src/features/support_events/on.js'
import Renderless from '../src/features/support_renderless/renderless.js'
import Transition from '../src/features/support_transition/transition.js'
import Locked from '../src/features/support_locked_properties/locked.js'
import Url from '../src/features/support_query_string/url.js'
import { livewireContext, DataStore, store } from '../src/store.js'

function make<T>(Ctor: any): T {
  const ctx = new HttpContextFactory().create()
  return new Ctor({ ctx, app: {}, router: {}, id: 'id', name: 'test' })
}

const inStore = <T>(callback: () => Promise<T>) =>
  livewireContext.run({ dataStore: new DataStore('review'), features: [] } as any, callback)

const boot = (component: any) => {
  const decorators = component.getDecorators() as any[]
  for (const decorator of decorators) decorator.__boot(component)
  return decorators
}

test.group('Overridden members', () => {
  test('a persisted computed overridden by name does not resurrect', async ({ assert }) => {
    class Parent extends Component {
      @computed({ name: 'total', persist: true })
      a() {
        return 1
      }
    }
    class Child extends Parent {
      @computed({ name: 'total', persist: true })
      b() {
        return 2
      }
    }

    const component = make<any>(Child)
    const decorators = boot(component)

    assert.deepEqual(
      decorators.filter((d) => d instanceof Computed).map((d: any) => d.method),
      ['b']
    )

    const memo: Record<string, any> = {}
    for (const d of decorators) await d.hydrate?.({ computed: { total: 99 } })
    await component.forgetComputed('total')
    for (const d of decorators) {
      await d.dehydrate?.({ memo, addMemo: (key: string, value: any) => (memo[key] = value) })
    }
    assert.deepEqual(memo, {})

    // the shadowed parent method stays blocked from direct calls
    await assert.rejects(async () => {
      for (const d of decorators) await d.call?.('a', [], () => {})
    }, /computed/i)
  })

  test('a method overridden without the decorator drops client behaviour', ({ assert }) => {
    class Parent extends Component {
      @js()
      a() {}
      @json()
      b() {}
      @async()
      c() {}
      @renderless()
      d() {}
      @transition({ skip: true })
      e() {}
      @on('saved')
      f() {}
      @computed()
      g() {}
      @locked()
      declare secret: string
    }
    class Child extends Parent {
      a() {}
      b() {}
      c() {}
      d() {}
      e() {}
      f() {}
      g() {
        return 1
      }
    }
    class Grandchild extends Child {}

    for (const Ctor of [Child, Grandchild]) {
      const found = make<any>(Ctor).getDecorators()
      for (const Dropped of [Js, Json, Async, Renderless, Transition]) {
        assert.isFalse(
          found.some((d: any) => d instanceof Dropped),
          `${Ctor.name} kept ${Dropped.name}`
        )
      }
      for (const Kept of [On, Computed, Locked]) {
        assert.isTrue(found.some((d: any) => d instanceof Kept))
      }
    }

    const parent = make<any>(Parent).getDecorators()
    assert.isTrue(parent.some((d: any) => d instanceof Js))
  })

  test('@js never ships code that was not decorated', async ({ assert }) => {
    class Parent extends Component {
      @js()
      wipe() {
        console.log('client')
      }
    }
    class FieldOverride extends Parent {
      constructor(options: any) {
        super(options)
        this.wipe = () => console.log('server-secret')
      }
    }

    const component = make<any>(FieldOverride)

    await inStore(async () => {
      for (const d of boot(component)) await d.dehydrate?.({})
      const scripts = JSON.stringify(store(component).get('scripts'))
      assert.include(scripts, "console.log('client')")
      assert.notInclude(scripts, 'server-secret')
    })
  })

  test('@js refuses instance fields and getters', ({ assert }) => {
    assert.throws(() => {
      class Field extends Component {
        @js()
        declare wipe: () => void
      }
      return Field
    }, /can only decorate a method/)

    assert.throws(() => {
      class Getter extends Component {
        @js()
        get wipe() {
          return () => {}
        }
      }
      return Getter
    }, /can only decorate a method/)
  })

  test('Js without a decorated function ships nothing', async ({ assert }) => {
    class Manual extends Component {
      wipe() {
        console.log('server-secret')
      }
    }
    const component = make<any>(Manual)
    component.addDecorator(new (Js as any)('wipe'))

    await inStore(async () => {
      for (const d of boot(component)) await d.dehydrate?.({})
      assert.notInclude(JSON.stringify(store(component).get('scripts') ?? {}), 'server-secret')
    })
  })

  test('an event without a listener is not looked up on Object.prototype', async ({ assert }) => {
    class Quiet extends Component {
      @renderless()
      toString() {
        return ''
      }
    }
    const component = make<any>(Quiet)

    await inStore(async () => {
      for (const d of boot(component)) await d.call?.('__dispatch', ['toString', {}])
      assert.isFalse(store(component).has('skipRender'))
    })
  })

  test('@bind on a subclass does not mutate the parent', ({ assert }) => {
    class Parent extends Component {
      @bind()
      mount(_id: string) {}
    }
    class Child extends Parent {
      @bind()
      mount(_slug: string) {}
    }

    const names = (Ctor: any) => Ctor.prototype.bindings.mount.map((b: any) => b.name)
    assert.lengthOf(names(Parent), 1)
    assert.lengthOf(names(Child), 1)
  })

  test('runtime-registered decorators without a member do not replace each other', ({ assert }) => {
    class Parent extends Component {}
    class Child extends Parent {}
    ;(Parent.prototype as any).addDecorator(new Url('page'))
    ;(Child.prototype as any).addDecorator(new Url('search'))

    assert.deepEqual(
      make<any>(Child)
        .getDecorators()
        .map((d: any) => d.name),
      ['page', 'search']
    )
  })
})

test.group('Form.validate() error clearing', () => {
  const attach = (FormClass: any) => {
    const component = make<any>(class extends Component {})
    return { component, form: new FormClass().setComponent(component, 'form') }
  }

  test('keeps errors outside the schema', async ({ assert }) => {
    class PartialForm extends Form {
      title = 'valid'
      note: string | undefined = undefined
      other = ''

      rules() {
        return vine.object({
          title: vine.string(),
          note: vine.string().optional(),
        })
      }
    }

    await inStore(async () => {
      const { component, form } = attach(PartialForm)
      component.setErrorBag({
        'form.title': ['stale'],
        'form.note': ['stale'],
        'form.note.0': ['stale'],
        'form.other': ['manual'],
        'form.child.name': ['sub-form'],
        'form.titles': ['manual'],
      })

      await form.validate()

      assert.deepEqual(Object.keys(component.getErrorBag()).sort(), [
        'form.child.name',
        'form.other',
        'form.titles',
      ])
    })
  })

  test('ignores a non-function rules property', async ({ assert }) => {
    class OddForm extends Form {
      name = 'x'
    }
    Object.defineProperty(OddForm.prototype, 'rules', { value: 'nope' })

    await inStore(async () => {
      const { form } = attach(OddForm)
      await assert.rejects(() => form.validate(), /No validation schema found/)
    })
  })
})
