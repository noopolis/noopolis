# Architecture

Lasting decisions behind the repository. Day-to-day rules and commands live in
the root `AGENTS.md` and each package's `AGENTS.md`.

## Repository

- One pnpm workspace. `packages/model` (`@noopolis/model`) is the project
  document, `packages/builder` (`@noopolis/builder`) the web app,
  `packages/noopolis` (`noopolis`) the CLI, `packages/registry` the presets,
  `website/` the static site.
- `@noopolis/model` is DOM-free strict TypeScript: the zod schema and the types
  inferred from it, validation, the skin registry, Simfile world packages, the
  Spawnfile export and (`@noopolis/model/folder`, Node only) folder reading.
  It imports no other workspace. The builder and the CLI both depend on it.
- The street skins' geometry stays in the builder. The model's export and
  folder reader take the preview session as a function, and callers pass
  `liveSessionFiles` from `@noopolis/builder/live`.
- The CLI depends on the model and the builder, never the reverse. It imports
  builder modules by package name, so every builder module it needs must be in
  the builder's `files` list; a tarball test enforces it. It serves the
  builder's static build from `@noopolis/builder/dist`.
- `exports/` in the CLI holds the harness files copied into exported projects.
  The builder build embeds them as text. They stay plain JavaScript because
  they run with plain `node` in the user's project.
- Everything ships static. The website copies the builder build beside its
  output and mounts it at `/`, with Starlight docs at `/docs` and a blog at
  `/blog`. Sample worlds run in the browser. No server adapter.
- Nothing is published from an agent session.

## Registry

- Every Library preset is a publishable package: `@noopolis/society-*`,
  `org-*`, `team-*` and `skin-*`, indexed by `@noopolis/registry`
  (`registry.json`).
- Organizations are authored in `org-*/source/`. All other package files are
  generated from the builder Library by `pnpm registry`, and a test fails on
  drift.
- `noopolis create <kind> <name>` copies a registry package into a new folder
  and gives the project a fresh identity.

## Builder layers

- `packages/builder/src` is split into feature folders, each behind an
  `index.js` barrel, in layers from bottom to top: core, graphics, robot,
  render, street-network, interiors, ui, city, street-places, live, export,
  world, summit, presets, orbit, building, street-view, scene, forms,
  library, editor, app, plus `assets/`. Every folder may import
  `@noopolis/model`.
- Files went where their imports put them, so the folder graph is acyclic.
  dependency-cruiser fails on cycles, orphans, unreachable modules,
  unresolvable imports, devDependencies in shipped code, relative imports
  across workspaces, builder imports of the CLI, code in the registry, imports
  that bypass a barrel, and production imports of a higher layer. Tests may
  reach higher layers for fixtures.

## Model and world

- People have stable identities across teams, households and circles. Team
  memberships and directed relationships refer to those identities. The map,
  3D view and inspector edit the same society.
- The canvas shows parentage by enclosing child frames. Children store offsets
  relative to their parent; the same geometry drives placement, focus,
  dragging and relationship endpoints.
- Each preset creates independent people and keeps its roles, layouts and
  ties. A saved society becomes one organization on the destination canvas.
  User presets stay in the browser's workspace.
- Skins register once in the model's `skins/` registry. Every engine draws an observed
  frame through `setLiveFrame(frame)` and keeps no clock. A camera change or a
  skin change uses the current observations from the same run.
- Street skins draw and route through one physical path network. Rooms supply
  openings and stairs; streets supply walking surfaces, lanes, stops and
  entrances. The same paths serve every resident between two places. When a
  route is missing, World names the missing connection.
- The society author supplies destinations, travel mode and time. Simfile owns
  the clock, departures, arrivals and physical availability. Spawnfile owns
  agents, teams and tool grants. Moltnet rooms carry messages only.
- Local trips and weather compile into Simfile declarations; decisions compile
  into Spawnfile policies. The editor exports public Spawnfile sources and
  saves local folder revisions.
- Mneme recall stays scoped to the selected character. Imported recall packets
  live in the current browser session; the inspector shows only their prepared
  sections. Applying a personality edits `SOUL.md`; a starting memory writes
  `MEMORY.md`.
- Marketplace entries describe reusable MCP services and optional skills. Each
  use names a resource, the group that shares it and who may read or change
  it. The service must enforce access too.

## Tooling (phase 1 of the rewrite)

- pnpm workspaces, a strict `tsconfig.base.json` (strict, `noImplicitAny`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and one project
  per package, built together by `tsc -b`.
- TypeScript everywhere except the builder's `src/`, which stays JavaScript
  under `allowJs` and converts folder by folder. Its barrels emit declarations
  into `types/`, and the package `exports` map carries a `types` condition, so
  TypeScript consumers see them.
- Node 22.18+ runs repo scripts as `.ts` directly (type stripping, `.ts`
  import extensions). The CLI is bundled with tsup.
- Vitest runs every workspace's tests. Browser tests use headless Chrome
  through `playwright-core` when `NOOPOLIS_PLAYWRIGHT` is set.
- Golden render snapshots of the seven skin presets guard the planned move of
  the renderers to three.js and the panes to React.
- ESLint bans `any` in TypeScript and new raw HTML writes. Shrink-only lists
  track the remaining raw HTML writers and builder JavaScript files.
- `pnpm verify` is the single pass/fail check and is exactly what CI runs.

## Model package (phase 2 of the rewrite)

- Types are the contract: each design type is `z.infer` of a schema in
  `src/project/schema.ts`. `validateSociety` keeps its friendly rules and then
  checks the schema, so it returns a typed `Society`.
- Workspace tests and the builder's Vite config read the model's `src/`;
  Node consumers load the tsup `dist/`, and `tsc -b` writes the declarations.
- Exported project checks bundle the model's access and project config
  source. A strict conversion keeps that code identical, but esbuild's
  minified identifiers follow the source text, so `checks/wiring-support.cjs`
  changes names whenever those files change.

## Planned

- Move `world/` into the model once street geometry no longer needs the
  scene meshes.
- Turn the skin registry into data.
- Port the plain-JS panes to React.
- Replace the canvas renderers with three.js.
