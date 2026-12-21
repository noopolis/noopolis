---
title: CLI
description: Commands in the published noopolis@0.1.0 package and in a local repository checkout.
---

<div class="docs-meta-strip">
  <span><strong>npm package:</strong> <code>noopolis@0.1.0</code></span>
  <span><strong>Runtime:</strong> Node.js 22+</span>
  <span><strong>Binding:</strong> <code>127.0.0.1</code> loopback only</span>
</div>

The `noopolis` CLI serves the static Builder on loopback and scaffolds projects from `@noopolis/registry`. It never opens a browser automatically.

## Command availability

`validate`, `compile` and `open` were added after `noopolis@0.1.0` was published to npm. Run those from a built [repository checkout](/docs/getting-started/#from-a-checkout) until the next npm release.

| Command | Source | Purpose |
|---|---|---|
| `noopolis [folder] [--port N]` | npm `0.1.0` &amp; checkout | Serve the Builder on `folder` (defaults to `.`) |
| `noopolis create <kind> <name> [dir] [--behavior <slug>]` | npm `0.1.0` &amp; checkout | Scaffold a project from `@noopolis/registry` |
| `noopolis --version` | npm `0.1.0` &amp; checkout | Print CLI version and build identity |
| `noopolis open <folder> [--port N]` | Checkout | Open `folder` and print its direct Builder URL |
| `noopolis validate <folder> [--json]` | Checkout | Validate `noopolis.json` and export readiness |
| `noopolis compile <folder> --out <empty-dir>` | Checkout | Compile `folder` into Spawnfile, Simfile and preview files |

## Open a folder

```sh
npx noopolis [folder] [--port N]
```

- `folder` defaults to the current directory.
- `--port` defaults to an available ephemeral port.
- The server binds strictly to `127.0.0.1` and rejects other hosts and cross-site writes.

Opening a folder reads its `noopolis.json`, or its Spawnfiles when no design file is present. Nothing is written until you choose **Save to folder** in the Builder.

## Create a project

```sh
npx noopolis create <kind> <name> [dir] \
  [--behavior <slug>]
```

- `kind` is `society`, `organization`, `team` or `skin`.
- `name` is a registry slug such as `amsterdam`, `local-newsroom`, `news-desk` or `rome`.
- `dir` defaults to `./<name>` and must be missing or empty.
- `--behavior` attaches a city behavior preset such as `amsterdam-cycle`, `tokyo-transit`, `paris-transit` or `historical-rome`.

The command resolves the registry entry, assigns a fresh project identity and writes `noopolis.json` alongside its Spawnfile sources. Passing an unknown name lists the available names for that kind.

```sh
npx noopolis create society amsterdam ./amsterdam \
  --behavior amsterdam-cycle
npx noopolis create organization local-newsroom \
  ./newsroom
npx noopolis create skin rome ./rome
```

## Validate, compile and open (checkout)

From a built repository checkout (`pnpm --filter 'noopolis...' build`), invoke `node packages/noopolis/dist/noopolis.js`:

```sh
cli=packages/noopolis/dist/noopolis.js
node "$cli" open ./amsterdam
node "$cli" validate ./amsterdam --json
node "$cli" compile ./amsterdam \
  --out ./amsterdam-export
```

- `validate` checks `noopolis.json` against the design schema and verifies export readiness. Exit codes: `0` valid, `1` invalid design or export error, `2` usage or I/O error.
- `compile` writes nested Spawnfiles, the linked Simfile world, Moltnet config, offline checks and the Node preview runner into an empty target directory:

```sh
node --test ./amsterdam-export/checks/project.test.mjs
node ./amsterdam-export/preview/play.mjs \
  --verify --record
```
