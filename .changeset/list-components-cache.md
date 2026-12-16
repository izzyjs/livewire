---
'adonisjs-livewire': patch
---

Stop listing the views directories on every request. Edge 6 lists components with a recursive `readdirSync` on every `createRenderer()`, even with template caching on, because the global `edge` instance is created before AdonisJS enables the cache. When Edge caches templates, the listing is now kept until a disk is mounted or unmounted or an in-memory template is registered or removed. With caching off (development), new component files still show up right away.
