import { on } from '../../../src/decorators/index.js'
import { Component } from '../../../src/component.js'

export default class Counter extends Component {
  count: number = 0
  private secret: string = 'hidden'

  resetCounter(nextCount: number) {
    if (this.secret) {
      this.count = nextCount
    }
  }

  mount() {}

  @on('selected')
  selected(payload: { id: number }) {}
}
