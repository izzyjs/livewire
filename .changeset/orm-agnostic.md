---
'adonisjs-livewire': minor
---

Use any data layer, not only Lucid.

- `@adonisjs/lucid` is now an optional peer dependency. Without it, the package boots, and `ModelSynth` simply never matches.
- Experimental: new `@entity()` decorator, for records from Kysely, Drizzle, raw SQL or an API. Like a Lucid model, only the key goes into the snapshot, and the record is loaded again on the next request. Arrays load in one query when the definition has `loadMany`. A missing record raises `EntityNotFoundException` (404), and the browser cannot write the property.
- Experimental: ready-made `kyselyEntity(db, table)` and `drizzleEntity(db, table, key, { eq, inArray })` definitions. Neither library becomes a dependency. The API of `@entity()` and both helpers may change in a minor release.
- In development, Livewire warns when a public property holds a database row with sensitive-looking columns (`password_hash`, `api_token`...). Everything in a public property is written into the page.
