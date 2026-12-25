import { test } from '@japa/runner'
import vine from '@vinejs/vine'
import { HttpContextFactory } from '@adonisjs/core/factories/http'

import { Component } from '../src/component.js'
import { Form } from '../src/form.js'
import {
  defer,
  computed,
  form,
  lazy,
  locked,
  modelable,
  on,
  renderless,
  title,
  validate,
} from '../src/decorators/index.js'
import { getFormMetadata } from '../src/features/support_form_objects/form_decorator.js'
import Computed from '../src/features/support_computed/computed.js'
import { mostDerived } from '../src/features/support_decorators/collect_decorators.js'
import Locked from '../src/features/support_locked_properties/locked.js'
import On from '../src/features/support_events/on.js'
import Renderless from '../src/features/support_renderless/renderless.js'
import Title from '../src/features/support_page_components/title.js'
import Validate from '../src/features/support_validation/validate.js'
import type { HasValidate } from '../src/features/support_validation/types.js'
import { store, livewireContext, DataStore } from '../src/store.js'
import { SupportEvents } from '../src/features/support_events/support_events.js'
import { SupportLazyLoading } from '../src/features/support_lazy_loading/support_lazy_loading.js'

const parentSchema = () => vine.string().minLength(3)
const childSchema = () => vine.string().minLength(10)

class BaseForm extends Form {
  @validate(parentSchema)
  declare title: HasValidate<string>
}

class ChildForm extends BaseForm {
  @validate(() => vine.string())
  declare body: HasValidate<string>
}

class OverridingForm extends BaseForm {
  @validate(childSchema)
  declare title: HasValidate<string>
}

@title('Parent')
class BaseComponent extends Component {
  @validate(parentSchema)
  declare title: HasValidate<string>

  @locked()
  declare secret: string

  @on('first')
  @on('second')
  handle() {}

  @renderless()
  quiet() {}
}

class ChildComponent extends BaseComponent {}

@title('Child')
class OverridingComponent extends BaseComponent {
  @validate(childSchema)
  declare title: HasValidate<string>

  @on('third')
  handle() {}
}

class FormHolder extends Component {
  @form()
  declare first: BaseForm
}

class ChildFormHolder extends FormHolder {
  @form()
  declare second: ChildForm
}

function make<T>(Ctor: any): T {
  const ctx = new HttpContextFactory().create()
  return new Ctor({ ctx, app: {}, router: {}, id: 'id', name: 'test' })
}

function attach<T extends Form>(FormClass: new () => T) {
  const component = make<any>(ChildComponent)
  return { component, form: new FormClass().setComponent(component, 'form') as T }
}

const ofType = <T>(target: { getDecorators(): any[] }, Ctor: new (...args: any[]) => T) =>
  target.getDecorators().filter((d) => d instanceof Ctor) as T[]

const validators = (target: { getDecorators(): any[] }) =>
  ofType(target, Validate).map((d) => [d.propertyName, d.schemaFactory])

test.group('Decorator inheritance', () => {
  test('subclass inherits parent decorators', ({ assert }) => {
    const component = make<ChildComponent>(ChildComponent)

    assert.deepEqual(validators(component), [['title', parentSchema]])
    assert.deepEqual(
      ofType(component, Locked).map((d) => d.name),
      ['secret']
    )
    assert.deepEqual(
      ofType(component, Title).map((d) => d.title),
      ['Parent']
    )
    assert.deepEqual(
      ofType(component, On)
        .map((d) => d.name)
        .sort(),
      ['first', 'second']
    )
  })

  test('subclass replaces decorators of the same class and member', ({ assert }) => {
    const component = make<OverridingComponent>(OverridingComponent)

    assert.deepEqual(validators(component), [['title', childSchema]])
    assert.deepEqual(
      ofType(component, Title).map((d) => d.title),
      ['Child']
    )
    assert.deepEqual(
      ofType(component, On).map((d) => d.name),
      ['third']
    )
  })

  test('parent and sibling are not polluted', ({ assert }) => {
    make<OverridingComponent>(OverridingComponent).getDecorators()

    for (const Ctor of [BaseComponent, ChildComponent]) {
      const component = make<BaseComponent>(Ctor)
      assert.deepEqual(validators(component), [['title', parentSchema]])
      assert.lengthOf(ofType(component, On), 2)
    }
  })

  test('inherited decorators are cloned per instance', ({ assert }) => {
    const first = make<ChildComponent>(ChildComponent)
    const second = make<ChildComponent>(ChildComponent)

    assert.strictEqual(first.getDecorators()[0], first.getDecorators()[0])
    assert.notStrictEqual(first.getDecorators()[0], second.getDecorators()[0])
  })

  test('@renderless only skips render for its own method', async ({ assert }) => {
    const component = make<ChildComponent>(ChildComponent)
    const [decorator] = ofType(component, Renderless)
    decorator.__boot(component)

    await livewireContext.run(
      { dataStore: new DataStore('renderless'), features: [] } as any,
      async () => {
        await decorator.call('handle')
        assert.isFalse(store(component).has('skipRender'))

        await decorator.call('quiet')
        assert.isTrue(store(component).has('skipRender'))
      }
    )
  })

  test('@renderless skips render for events handled by its method', async ({ assert }) => {
    class EventComponent extends Component {
      @on('silent')
      @renderless()
      quiet() {}

      @on('loud')
      handle() {}
    }

    const skips = async (event: string) => {
      const component = make<EventComponent>(EventComponent)
      let skipped = false
      await livewireContext.run(
        { dataStore: new DataStore('events'), features: [] } as any,
        async () => {
          for (const decorator of component.getDecorators() as any[]) {
            decorator.__boot(component)
            await decorator.boot?.()
          }
          for (const decorator of component.getDecorators() as any[]) {
            await decorator.call?.('__dispatch', [event, {}])
          }
          skipped = store(component).has('skipRender')
        }
      )
      return skipped
    }

    assert.isTrue(await skips('silent'))
    assert.isFalse(await skips('loud'))
  })

  test('the most derived @on wins an event, first declared within a class', async ({ assert }) => {
    const ran: string[] = []
    class Parent extends Component {
      @on('saved')
      @renderless()
      a() {
        ran.push('a')
      }
    }
    class Child extends Parent {
      @on('saved')
      b() {
        ran.push('b')
      }

      @on('saved')
      c() {
        ran.push('c')
      }
    }

    const component = make<Child>(Child)
    const hook = new SupportEvents()
    hook.setComponent(component)

    await livewireContext.run(
      { dataStore: new DataStore('override'), features: [] } as any,
      async () => {
        for (const decorator of component.getDecorators() as any[]) {
          decorator.__boot(component)
          await decorator.boot?.()
        }
        await hook.call('__dispatch', ['saved', {}])
        for (const decorator of component.getDecorators() as any[]) {
          await decorator.call?.('__dispatch', ['saved', {}])
        }

        assert.deepEqual(ran, ['b'])
        // parent's @renderless a() is not the listener that ran
        assert.isFalse(store(component).has('skipRender'))
      }
    )
  })

  test('the most derived @modelable and @computed win', async ({ assert }) => {
    class Parent extends Component {
      @modelable()
      declare first: string

      @computed({ name: 'total' })
      parentTotal() {
        return 1
      }
    }
    class Child extends Parent {
      @modelable()
      declare second: string

      @computed({ name: 'total' })
      childTotal() {
        return 2
      }
    }

    const component = make<any>(Child)

    await livewireContext.run(
      { dataStore: new DataStore('winners'), features: [] } as any,
      async () => {
        for (const decorator of component.getDecorators()) {
          decorator.__boot(component)
          await decorator.mount?.()
        }
        assert.equal(mostDerived<any>(store(component).get('bindings'))?.inner, 'second')

        const cleared: string[] = []
        for (const decorator of ofType<any>(component, Computed)) {
          decorator.clearCache = async () => cleared.push(decorator.method)
        }
        await component.forgetComputed('total')
        assert.deepEqual(cleared, ['childTotal'])
      }
    )
  })

  test('the most derived @lazy or @defer wins', async ({ assert, cleanup }) => {
    const disabled = SupportLazyLoading.disableWhileTesting
    SupportLazyLoading.disableWhileTesting = false
    cleanup(() => {
      SupportLazyLoading.disableWhileTesting = disabled
    })

    @defer()
    class Deferred extends Component {}
    @lazy()
    class LazyChild extends Deferred {}
    @defer()
    class DeferredGrandchild extends LazyChild {}

    const isDeferred = async (Ctor: any) => {
      const component = make<Component>(Ctor)
      const hook = new SupportLazyLoading()
      hook.setComponent(component)
      hook.generatePlaceholderHtml = async () => ''
      let result: unknown
      await livewireContext.run(
        { dataStore: new DataStore('lazy'), features: [] } as any,
        async () => {
          await hook.mount({})
          result = store(component).get('isDeferred')
        }
      )
      return result
    }

    assert.isTrue(await isDeferred(Deferred))
    assert.isFalse(await isDeferred(LazyChild))
    assert.isTrue(await isDeferred(DeferredGrandchild))
  })

  test('form subclass inherits and overrides without polluting parent', ({ assert }) => {
    assert.deepEqual(
      validators(new ChildForm()).map(([name]) => name),
      ['title', 'body']
    )
    assert.deepEqual(validators(new OverridingForm()), [['title', childSchema]])
    assert.deepEqual(validators(new BaseForm()), [['title', parentSchema]])
    assert.deepEqual(new ChildForm().getPropertyNames(), ['title', 'body'])
  })

  test('form proxy keeps an inherited declared property on the form', ({ assert }) => {
    const { component, form: child } = attach(ChildForm)
    child.title = 'ab'

    assert.equal(child.all().title, 'ab')
    assert.isUndefined(component.title)
  })

  test('@form() on a subclass does not pollute the parent', ({ assert }) => {
    const names = (Ctor: any) => getFormMetadata(Ctor.prototype).map((m) => m.propertyName)

    assert.deepEqual(names(ChildFormHolder), ['first', 'second'])
    assert.deepEqual(names(FormHolder), ['first'])
  })
})

test.group('Form.validate()', () => {
  const inStore = (callback: () => Promise<void>) =>
    livewireContext.run({ dataStore: new DataStore('form'), features: [] } as any, callback)

  test('validates inherited @validate properties', async ({ assert }) => {
    await inStore(async () => {
      const { component, form: child } = attach(ChildForm)
      child.title = 'ab'
      child.body = 'x'

      await assert.rejects(() => child.validate())
      assert.include(Object.keys(component.getErrorBag()), 'form.title')
    })
  })

  test('throws without rules() or @validate', async ({ assert }) => {
    class NoSchemaForm extends Form {
      name = ''
    }

    await inStore(async () => {
      const { form: noSchema } = attach(NoSchemaForm)
      await assert.rejects(() => noSchema.validate(), /No validation schema found/)
    })
  })

  test('does not use the component rules()', async ({ assert }) => {
    class NoSchemaForm extends Form {
      name = 'x'
    }

    await inStore(async () => {
      const { component, form: noSchema } = attach(NoSchemaForm)
      component.rules = () => vine.object({ name: vine.string() })

      await assert.rejects(() => noSchema.validate(), /No validation schema found/)
    })
  })

  test('rules() takes priority over @validate', async ({ assert }) => {
    class RulesForm extends BaseForm {
      slug = 'NOT OK'

      rules() {
        return vine.object({ slug: vine.string().regex(/^[a-z]+$/) })
      }
    }

    await inStore(async () => {
      const { component, form: rulesForm } = attach(RulesForm)

      await assert.rejects(() => rulesForm.validate())
      assert.deepEqual(Object.keys(component.getErrorBag()), ['form.slug'])

      rulesForm.slug = 'ok'
      assert.deepEqual(await rulesForm.validate(), { slug: 'ok' } as any)
      assert.deepEqual(component.getErrorBag(), {})
    })
  })
})
