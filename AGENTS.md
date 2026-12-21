# Noopolis working guide

Noopolis is a visual editor for agent societies. It uses Spawnfile's
documented formats for agents, teams, instructions, tools and communication,
and Simfile's documented formats for world events, observations and replay.
Lasting decisions are in [docs/architecture.md](docs/architecture.md).

## Layout

A pnpm workspace (Node.js `^22.23.4 || ^24 || >=26` as in root `engines`, pnpm from `packageManager`).

| Path | Package | Holds |
|---|---|---|
| `packages/model/` | `@noopolis/model` | The project document: schema and types, validation, skin registry, Simfile packages, Spawnfile export and the Node-only folder reader. DOM-free strict TypeScript. |
| `packages/ui/` | `@noopolis/ui` | The design system: tokens, icons and React components on Base UI. No domain imports. |
| `packages/builder/` | `@noopolis/builder` | The web app, its build scripts and golden render snapshots. Its guide has the source folder map. |
| `packages/noopolis/` | `noopolis` | The CLI: folder launcher, `create`, `validate`, `compile`, `open`, the headless simulation check and `exports/` harness files. TypeScript built with tsup. |
| `packages/registry/` | `@noopolis/registry` | Societies, organizations, teams, skins and behavior presets as hand-edited data, indexed by `registry.json`, which `pnpm install` generates and git ignores. |
| `website/` | `@noopolis/website` | The static Astro site: builder at `/`, docs at `/docs`, blog at `/blog`. |
| `scripts/` | (repo) | Registry index writer, `verify.ts`, `design-schema.ts` (the design JSON Schema and the skill's copies) and `manage-skills.ts` (behind `install.mjs` and `uninstall.mjs`). |
| `schemas/` | (repo) | The published `noopolis.design.v1` JSON Schema, generated. |
| `skills/` | (repo) | Agent skills installed from this checkout: `noopolis-simulation`. |

Each package has one `AGENTS.md` (with a `CLAUDE.md` symlink). Read it before
working there.

## Commands

```sh
pnpm install
pnpm verify          # the one pass/fail check; run it before pushing (pull request CI type-checks and runs the fast tier; "Full verify" runs it all nightly and by hand)
pnpm test:focus      # while editing, run the closest quick checks for this worktree
pnpm verify:fast     # types, changed-file lint and related tests from the fast tier
pnpm test:fast       # the fast tier CI runs on every pull request: no browser, no whole city, about a minute
pnpm test:browser    # every test with headless Chrome enabled. Pass file paths to narrow it
pnpm build           # model, builder, CLI and website
pnpm dev             # Vite dev server for the builder
pnpm start [folder]  # dev server editing a project folder
pnpm generate        # bring registry.json and the project check payload up to date (pnpm registry is the same)
```

Start with `pnpm test:focus`. Use `--list` to see which paths only have smoke tests.
Pass one or more files to narrow the selection or `--base <ref>` to set the comparison.
For changed browser behavior, build and run the relevant browser checks. Use
`pnpm test:focus --deferred` for the slower matches. See CONTRIBUTING.md.
Keep new fast tests beside the code. Give browser-only tests the suffix `-browser.test.ts`.

`pnpm verify` runs, in order: build, dependency rules (`pnpm lint:deps`),
ESLint (`pnpm lint`), types (`tsc -b`) and Vitest, whose suite includes the
registry drift check. It stops at the first failure and
prints each step's time.

## Parallel Builder work

- Give each writer a separate checkout from the agreed base. One owner combines commits.
  Record the base and exact symptom in the worklog. Reuse an existing reproduction.
- For visuals, first reproduce one real user route with the default renderer and assets.
  Save the reference, camera, time and device. Check the same view before expanding.
  For character work, compare the loaded asset and pose in Builder too.
- While editing, use focused tests. For committed browser checks, batch explicit files
  in one command from the repo root, for example
  `pnpm test:candidate HEAD packages/builder/src/workbench/world-pane/interior-hud-browser.test.ts`.
  Use a pinned SHA for handoff. This command needs a populated offline pnpm store.
  It ignores uncommitted changes. It reserves one browser run across linked worktrees.
  Run CPU checks while another owner uses the browser. Before remote batches, prove
  one capture with the same build command, imports and output paths.
- The command keeps each verified build and local test receipts under the Git common
  directory in `builder-candidates`. Remove obsolete revision folders after review.
  If interrupted, check the PID in `active/owner` before clearing an abandoned reservation.
- Record the SHA, build digest and result once. Distinguish local checks, visual acceptance,
  verification at the private address and merge. A finished task alone proves none of them.
  Reuse the same build for review. Check the actual served assets and user route before
  claiming delivery. Keep full verification at the merge boundary.

## Rules

- Strict TypeScript everywhere (`tsconfig.base.json`), no `any`, explicit or
  implicit, no `@ts-nocheck`. ESLint rejects JavaScript files in the builder
  source, raw HTML writes (`innerHTML`, `outerHTML`, `insertAdjacentHTML`) and,
  outside the street and shared world tests, casts through `unknown`. All three
  world engines draw with three.js ([docs/three-migration.md](docs/three-migration.md)).
- Other workspaces import builder code by package name, one feature barrel at
  a time (`@noopolis/builder/<feature>`). Design logic that needs no DOM lives
  in `@noopolis/model`, which imports no other workspace. The builder never imports the CLI;
  its build reads `packages/noopolis/exports/` as text.
- The registry is data, checked by the model's schemas. Edit entry folders in
  `packages/registry/`, the dev server rewrites `registry.json` as you save. Files
  built only from this repository (`registry.json`, `project-check-payload.json`) are never committed, so parallel
  branches never collide on them: everything that reads them (the dev server, the build, `pnpm start`, the tests,
  `pnpm typecheck`, `pnpm install`) first writes any that is missing or older than its sources
  (`packages/builder/scripts/generated-files.ts`). `pnpm generate` does it by hand. The Vite config must load
  natively (`vite --configLoader native`, as every script runs it): plain `vite` bundles the config, resolves
  `registry.json` before the plugin can write it and crashes when it is missing.
- Everything ships static. The website has no server adapter.
- Tests live beside the files they cover. Browser tests skip unless
  `NOOPOLIS_PLAYWRIGHT` is set; `pnpm test:browser` sets it. They are headless
  and must pass under load: a flake is a bug to fix, following "Writing browser
  tests" in `packages/builder/AGENTS.md`.
- **Performance benchmarking is never a requirement.** Do not require, run, or
  report missing load-budget, long-tasks, GPU, or timing benchmarks (including
  4090 frame-rate runs) unless the user explicitly asks for them. Dedicated
  performance tests (`performanceTests` in `vitest.shared.ts`) are excluded from
  `pnpm test`, `pnpm test:browser`, `pnpm test:focus`, `pnpm verify`, and CI
  defaults; run them only on explicit user request with `NOOPOLIS_BENCHMARKS=1`.
- Use local binaries (`node_modules/.bin/...` or `pnpm <script>`), never `npx`.
- Files stay under 400 lines. Never publish packages or push from an agent session.
