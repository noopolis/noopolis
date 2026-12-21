---
title: Project format
description: The noopolis.json design document, immutable folder revisions and compiled exports.
---

<div class="docs-meta-strip">
  <span><strong>Format:</strong> <code>noopolis.design.v1</code></span>
  <span><strong>Schema:</strong> <code>schemas/noopolis.design.v1.schema.json</code></span>
  <span><strong>Revisions:</strong> Content-addressed under <code>.noopolis/</code></span>
</div>

## Design file

`noopolis.json` is the editable project document read by both the Builder and the CLI:

```json
{
  "format": "noopolis.design.v1",
  "society": {
    "id": "amsterdam-k3x9",
    "name": "Amsterdam",
    "projectType": "society",
    "teams": [],
    "people": [],
    "relations": []
  }
}
```

- **Stable identities**: people keep stable IDs across groups. Team memberships, commutes and directed relationships reference those IDs.
- **Project types**: `projectType` is `society`, `organization` or `team`. Standalone organizations and teams declare their root group in `rootGroupId`.
- **Validation**: from a repository checkout, run `node packages/noopolis/dist/noopolis.js validate <folder>` to check a design file against `schemas/noopolis.design.v1.schema.json` and verify export readiness.

## Folder revisions

When connected to a local folder, **Save to folder** writes an immutable snapshot and then updates one pointer atomically:

- `.noopolis/revisions/<sha256>/society.json` stores the revision alongside its Spawnfile sources.
- `.noopolis/current.json` points to the active revision hash.

Because revisions are plain files, you can commit the project folder to git and diff changes cleanly.

## Compiled and exported bundle

Choosing **Export** in the Builder or running `compile` from a checkout produces a self-contained directory containing:

| Path | Contents |
|---|---|
| Spawnfile tree | Nested Spawnfiles, `AGENTS.md`, `SOUL.md`, `TEAM.md` and resolved MCP tool grants |
| Simfile world | Clock, street network, routes, vehicles, stops, weather rules and initial state |
| Moltnet config | Local room definitions and membership permissions for societies |
| `noopolis.json` | Editable companion design file for re-importing into the Builder |
| `checks/project.test.mjs` | Offline structural and wiring checks |
| `preview/play.mjs` | Bundled Node runner using the same Simfile and Spawnfile engines |

Run the bundled checks and deterministic replay from any extracted export:

```sh
node --test checks/project.test.mjs
node preview/play.mjs --verify --record
```
