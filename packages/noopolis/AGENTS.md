# noopolis CLI

TypeScript, built with tsup into `dist/noopolis.js`, the published `noopolis` bin.
The tarball holds `dist/` and `exports/`, never the sources. The CLI depends on
`@noopolis/model` and the builder, never the reverse.

| Folder | Holds |
|---|---|
| `bin/` | `noopolis.ts` parses `[folder] [--port N]`, `--version` (the package version and the commit the build was stamped with), `create <kind> <name> [dir]`, and hands `validate`, `compile` and `open` to `design-commands.ts`; it never opens a browser. `start.ts` is the repo dev entry (`pnpm start [folder]`): Vite on the builder source in a checkout, the packaged launcher otherwise. Keep parsing here, folder logic in `server/`. |
| `server/` | The loopback folder launcher (`server.ts`, serves `@noopolis/builder/dist`), the folder API also mounted on the Vite dev server (`developmentFolder`), revisioned saves (`workspace.ts`) and `create.ts`, which writes the project of a registry entry (`@noopolis/registry`, expanded by `@noopolis/builder/presets`) into an empty folder with a fresh identity. Old kind and package names still resolve. Validation and the Spawnfile compiler come from `@noopolis/model`, path handling and Spawnfile input from `@noopolis/model/folder`, and the street skins' preview session from `@noopolis/builder/live`. The browser never gets general filesystem access. `validate.ts` reports every problem of a folder's effective design with its JSON Pointer, line and column (`json-locate.ts`); `compile.ts` writes the editor's Export files for the current revision; `open.ts` starts the launcher on a free port from 46000 to 46999 (never 4321 or 55531) and prints the deep link into the world. |
| `exports/` | Harness files copied as text into exported projects: the scripted voice adapter, the rehearsal command, the newsroom checks and the rulebook MCP server (tested over stdio in `rulebook-mcp.test.ts`, which the tarball leaves out) and `composed/`, the portable binding, kernel, stage and dynamics provider that `simfile run --view` loads through the exported Simfile's `world_sidecar.binding` (no absolute paths: Simfile and Spawnfile paths come from `prepareComposedProject`, people and tick from `composed/run-meta.json`). Plain `.mjs` checked with `// @ts-check` and JSDoc, because they run with plain `node` and no build. Keep them dependency-free. |
| `e2e/` | Headless Chrome tests of folders opened through `startNoopolis`, sharing `browser.ts`. Import builder code through `@noopolis/builder/<feature>` and drivers through `@noopolis/builder/drivers/<name>`. |
| `scripts/` | `check-simulation.ts` proves a folder plays its event: it runs the built CLI's validate, compile and open, the compiled folder's checks and preview runner, then `simulation-browser.ts` plays the link in headless Chrome and `simulation-verdict.ts` judges the evidence (blank canvas, frozen clock, wrong event and errors each fail; `png-stats.ts` reads the pictures). `agent-smoke.ts` installs the skill for a real coding agent in an isolated home and holds it to one request. `folder-package.test.ts` checks the tarballs hold the built CLI and every builder module it imports; `cli-graph.test.ts` that the bundle reaches street layout only, never three.js or a drawing folder; `dev-folder-browser.test.ts` drives the dev server. |

```sh
pnpm --filter noopolis build   # dist/noopolis.js
pnpm --filter noopolis test    # set NOOPOLIS_PLAYWRIGHT=playwright-core for the browser tests
```

The browser and tarball tests need the builder built first (`pnpm build`).
