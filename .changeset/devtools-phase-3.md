---
'adonisjs-livewire': minor
---

Devtools for coding agents, and requests and recordings that last.

- The dev server is an MCP server at `/__livewire/mcp`: `get_issues`, `run_doctor`, `get_template_source`, `get_routes`, `get_components`, `get_requests`, `get_request`, `search_history`, `list_recordings` and `get_recording_test`. `node ace livewire:mcp` shows how to connect an agent (`--write` adds it to `.mcp.json`). A server function registered with `panel.rpc(name, handler, { mcp })` becomes a tool too. Local only unless the client sends the devtools token; never in production; `devtools.mcp: false` turns it off.
- A History tab keeps the requests the dev server answered, with their lifecycle and queries, across restarts (`devtools.history`), searchable by URL, component or SQL.
- A Recorder tab records what you do on a page, replays it and compares the data with what was recorded, and exports it as a Japa test using `Livewire.test()`.
