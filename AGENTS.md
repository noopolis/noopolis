# Noopolis working guide

Use Spawnfile's documented formats for agents, teams, instructions, tools, and
communication. Use Simfile's documented formats and interfaces for world events,
observations, and replay. Keep editor code local to this repository.

Keep project decisions and open questions in [the worklog](WORKLOG.md).

## Layout

This is an npm workspaces monorepo. Install once at the root with `npm install`.

- `packages/builder/` is `@noopolis/builder`, the web app and its build scripts.
- `packages/noopolis/` is the `noopolis` CLI: folder launcher, `create`, and `exports/`.
- `packages/registry/` holds one npm package per Library preset and the `registry.json` index.
- `website/` is the static Astro site: the builder at `/`, docs at `/docs`, blog at `/blog`.
- `scripts/` holds repo-level helpers: the test runner and the registry generator.

## Rules

- Other workspaces import builder code by package name, one feature barrel at a
  time (`@noopolis/builder/<feature>`). The builder never imports the CLI; its
  build reads `packages/noopolis/exports/` as text.
- `npm run lint:deps` checks cycles, orphans, workspace boundaries and the
  builder's layers. `npm test` runs it first.
- Registry package files are generated. Edit organizations in `org-*/source/`,
  then run `npm run registry`.
- Everything ships static. The website has no server adapter.
- Never publish packages or push from an agent session.

## Checks

```sh
npm run build
npm test
NOOPOLIS_PLAYWRIGHT=playwright-core npm test
```
