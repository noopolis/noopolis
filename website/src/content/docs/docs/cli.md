---
title: CLI
description: Create projects from the registry, open local folders, validate designs and compile exports.
---

<div class="docs-meta-strip">
  <span><strong>Package:</strong> <code>noopolis</code></span>
  <span><strong>Runtime:</strong> Node.js 22+</span>
  <span><strong>Binding:</strong> <code>127.0.0.1</code> loopback only</span>
</div>

The `noopolis` npm package serves the static Builder on loopback, scaffolds projects from `@noopolis/registry`, validates design folders and compiles portable Spawnfile and Simfile outputs. It never opens a browser automatically.

## Command summary

| Command | Purpose |
|---|---|
| `noopolis [folder] [--port N]` | Serve the Builder connected to `folder` (defaults to `.`) |
| `noopolis open <folder> [--port N]` | Open `folder` and print its direct Builder URL |
| `noopolis create <kind> <name> [dir] [--behavior <slug>]` | Scaffold a new project from `@noopolis/registry` |
| `noopolis validate <folder> [--json]` | Validate `noopolis.json` and check export readiness |
| `noopolis compile <folder> --out <empty-dir>` | Compile `folder` into Spawnfile, Simfile and preview files |
| `noopolis --version` | Print the CLI version and build identity |

## Open a folder

```sh
noopolis [folder] [--port N]
noopolis open <folder> [--port N]
```

- `folder` defaults to the current directory for the bare command.
- `--port` defaults to an available ephemeral port.
- The server binds strictly to `127.0.0.1` and rejects other hosts and cross-site writes.

Opening a folder reads its `noopolis.json`, or its Spawnfiles when no design file is present. Nothing is written until you choose **Save to folder** in the Builder.

## Create a project

```sh
noopolis create <kind> <name> [dir] [--behavior <slug>]
```

- `kind` is `society`, `organization`, `team` or `skin`.
- `name` is a registry slug such as `amsterdam`, `local-newsroom`, `news-desk` or `rome`.
- `dir` defaults to `./<name>` and must be missing or empty.
- `--behavior` attaches a city behavior preset such as `amsterdam-cycle`, `tokyo-transit`, `paris-transit` or `historical-rome`.

The command resolves the registry entry, assigns a fresh project identity and writes `noopolis.json` alongside its Spawnfile sources. Passing an unknown name lists the available names for that kind.

```sh
noopolis create society amsterdam ./amsterdam --behavior amsterdam-cycle
noopolis create organization local-newsroom ./newsroom
noopolis create skin rome ./rome
```

## Validate a folder

```sh
noopolis validate <folder> [--json]
```

Checks `noopolis.json` against the design schema, resolves defaults and verifies that the project can export cleanly.

- Pass `--json` to emit a machine-readable validation report.
- Exit codes: `0` valid, `1` invalid design or export error, `2` usage or I/O error.

## Compile an export

```sh
noopolis compile <folder> --out <empty-dir>
```

Compiles a project folder directly to disk into an empty target directory, producing the same nested Spawnfiles, Simfile world, Moltnet configuration, offline wiring tests and Node preview runner as **Export project** in the Builder.

```sh
noopolis compile ./amsterdam --out ./amsterdam-export
node --test ./amsterdam-export/checks/project.test.mjs
node ./amsterdam-export/preview/play.mjs --verify --record
```
