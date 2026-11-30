# Noopolis working guide

Noopolis is a visual editor for agent societies. It uses Spawnfile's
documented formats for agents, teams, instructions, tools and communication,
and Simfile's documented formats for world events, observations and replay.
Lasting decisions are in [docs/architecture.md](docs/architecture.md).

## Layout

A pnpm workspace (Node.js 22.18 or later, pnpm from `packageManager`).

| Path | Package | Holds |
|---|---|---|
| `packages/model/` | `@noopolis/model` | The project document: schema and types, validation, skin registry, Simfile packages, Spawnfile export and the Node-only folder reader. DOM-free strict TypeScript. |
| `packages/builder/` | `@noopolis/builder` | The web app, its build scripts and golden render snapshots. Its guide has the source folder map. |
| `packages/noopolis/` | `noopolis` | The CLI: folder launcher, `create`, and `exports/` harness files. TypeScript built with tsup. |
| `packages/registry/` | `@noopolis/registry` | Societies, organizations, teams and skins as hand-edited data, indexed by the generated `registry.json`. |
| `website/` | `@noopolis/website` | The static Astro site: builder at `/`, docs at `/docs`, blog at `/blog`. |
| `scripts/` | (repo) | Registry index writer, `verify.ts`, and the shrink-only ratchet lists in `ratchets/`. |

Each package has one `AGENTS.md` (with a `CLAUDE.md` symlink). Read it before
working there.

## Commands

```sh
pnpm install
pnpm verify          # the one pass/fail check; CI runs exactly this
pnpm verify:fast     # changed files only: types, ESLint and related tests
pnpm test:browser    # every test plus headless Chrome tests and golden renders
pnpm build           # model, builder, CLI and website
pnpm dev             # Vite dev server for the builder
pnpm start [folder]  # dev server editing a project folder
pnpm registry        # rewrite packages/registry/registry.json
```

`pnpm verify` runs, in order: build, dependency rules (`pnpm lint:deps`),
ESLint (`pnpm lint`), types (`tsc -b`) and Vitest, whose suite includes the
registry drift check and the ratchets. It stops at the first failure and
prints each step's time.

## Rules

- Strict TypeScript everywhere (`tsconfig.base.json`), no `any`, explicit or
  implicit. The builder's world drawing code (`worlds/**/canvas2d/`) stays
  JavaScript until three.js replaces it, one engine at a time
  ([docs/three-migration.md](docs/three-migration.md)); at that boundary, name
  the shape you rely on instead of reaching for `any`.
- Ratchets only shrink: `scripts/ratchets/raw-html.txt` (files that still
  write raw HTML) and `scripts/ratchets/builder-js.txt` (builder JavaScript
  files); both list only `worlds/` files now. A test fails if a listed file no
  longer needs its line.
- Other workspaces import builder code by package name, one feature barrel at
  a time (`@noopolis/builder/<feature>`). Design logic that needs no DOM lives
  in `@noopolis/model`, which imports no other workspace. The builder never imports the CLI;
  its build reads `packages/noopolis/exports/` as text.
- The registry is data, checked by the model's schemas. Edit entry folders in
  `packages/registry/`, then run `pnpm registry` to rewrite `registry.json`.
- Everything ships static. The website has no server adapter.
- Tests live beside the files they cover. Browser tests skip unless
  `NOOPOLIS_PLAYWRIGHT` is set; `pnpm test:browser` sets it. They are headless
  and can flake under load: rerun a failing file alone before trusting it.
- Use local binaries (`node_modules/.bin/...` or `pnpm <script>`), never `npx`.
- Files stay under 400 lines. Never publish packages or push from an agent session.
