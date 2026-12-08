# Documentation

This folder holds the content of the documentation website, **[adonisjs-livewire.izzyjs.com](https://adonisjs-livewire.izzyjs.com)**. Read the docs there: links between pages and code highlighting only work on the website.

## Layout

```
docs/
├── guides/
│   ├── db.json      # sidebar: categories, page titles, URLs (permalink) and files (contentPath)
│   └── *.md         # one file per page
└── pages/
    └── why.md       # the "Why" page
```

A page's URL comes from its `permalink` in `guides/db.json`, not from the file name: `wire_model.md` is published at `/wire-model`. Links between pages use the permalink, for example `[wire:model](wire-model)` or `[forms](forms#validation)`.

## Contributing

Fixes and improvements are welcome:

1. Edit the Markdown file and open a pull request.
2. To add a page, create the `.md` file and add an entry to `guides/db.json` in the right category, with a `title`, a dash-case `permalink` and a `contentPath` such as `./my_page.md`.
3. Keep examples complete and runnable, with the file path in a comment on the first line.

The website is rebuilt from this folder after changes land on `main` (it can take a few hours to show up).
