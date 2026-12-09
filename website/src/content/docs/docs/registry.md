---
title: Registry
description: Societies, organizations, teams and skins as data in one package.
---

The Library's presets live in one npm package, `@noopolis/registry`, as data.
Each entry is a folder with an `entry.json` manifest; `registry.json` indexes
them all.

| Kind | Folder | What it is | Example |
|---|---|---|---|
| Society | `societies/` | A world with several organizations living in it | `society/amsterdam` |
| Organization | `organizations/` | One chain of command, with a Spawnfile `source/` or a default world | `organization/local-newsroom` |
| Team | `teams/` | One group with no world | `team/news-desk` |
| Skin | `skins/` | A costume over the shared world: look, vocabulary, transport dressing and behavior | `skin/rome` |

Entries reference each other as `kind/slug`, optionally pinned to a version
(`organization/local-newsroom@0.1.0`). A society names its skin and includes
organizations and teams by reference instead of copying them. Procedural
worlds such as Amsterdam store only their generator name and inputs.

A skin entry names the engine and art set that draw it, words it uses instead
of the world model's (a bus can be a chariot), how each transport kind is
dressed, and the entry the Library shows as its example.

## Contributing an organization

Add `packages/registry/organizations/<name>/source/` with an exported
`noopolis.json` or a team Spawnfile, and an `entry.json` beside it (copy one
from another organization), then run:

```sh
pnpm generate
pnpm test
```

`pnpm generate` rewrites `registry.json`, which the dev server, the build and the
tests also keep current; it is never committed. The test suite fails when the
index is stale or an entry does not load.
