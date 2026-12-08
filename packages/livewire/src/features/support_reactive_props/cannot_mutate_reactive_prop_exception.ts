export class CannotMutateReactivePropException extends Error {
  constructor(componentName: string, propName: string) {
    super(`Cannot mutate reactive prop [${propName}] in component: [${componentName}]`)
    this.name = 'CannotMutateReactivePropException'
  }
}
