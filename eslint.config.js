import { configPkg } from '@adonisjs/eslint-config'

export default [
  // Vendored third-party bundle (Alpine.js + Livewire.js client), not
  // authored in this repo. Previously excluded via .eslintignore, which
  // ESLint 9's flat config no longer reads.
  { ignores: ['assets/**', '**/build/**'] },
  ...configPkg(),
]
