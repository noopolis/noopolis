---
title: Project format
description: The design file, folder revisions and exports.
---

## Design file

`noopolis.json` is the editable design:

```json
{
  "format": "noopolis.design.v1",
  "society": {
    "id": "amsterdam-jordaan-k3x9",
    "name": "Jordaan, Amsterdam",
    "projectType": "society",
    "teams": [],
    "people": [],
    "relations": []
  }
}
```

People have stable identities. Team memberships and directed relationships
refer to those identities. `projectType` is `society`, `organization` or
`team`. An organization or team names its root group in `rootGroupId`.

## Folder revisions

**Save to folder** writes an immutable revision and then replaces one
pointer:

- `.noopolis/revisions/<sha256>/society.json` with the Spawnfile sources beside it.
- `.noopolis/current.json` names the current revision.

## Export

**Export** writes the agents and teams as nested Spawnfiles, and the routes,
vehicles, stops and weather as a Simfile. It includes the same engines and a
Node runner. In the extracted project,
`node preview/play.mjs --verify --record` checks and records a full loop.
