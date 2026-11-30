# @noopolis/builder

The web app: `src/` modules, `styles/`, `index.html`, `vite.config.ts` and the
build scripts in `scripts/`. `pnpm --filter @noopolis/builder build` writes the
static build, including the self-contained `offline.html`, to `dist/`.

The package exports the simulation barrels as `@noopolis/builder/live`, `/export`, `/world`, `/summit` and
`/presets` (`simulation/catalog`), the worlds entries as `/worlds` and `/worlds/manifest` (each with a `types`
condition pointing at the declarations `tsc -b` writes to `types/`), the UI test drivers
`scripts/<name>-driver.ts` as `@noopolis/builder/drivers/<name>` and the build as `@noopolis/builder/dist/*`.
Build scripts read `../noopolis/exports/` and the registry (`../registry/`: entry manifests, project files and
organization sources) as data. The builder never imports the `noopolis` CLI package.

## Source folders

Strict TypeScript and React throughout; only `worlds/**/canvas2d/` (and a few worlds tests) stay JavaScript
until three.js replaces them (the hierarchy and building engines already draw with three.js; see `docs/three-migration.md`). Layers, lowest first; a folder imports only the ones above it in this table:

| Folder | Holds |
|---|---|
| `ui/` | The design system, domain-free. `index.ts`: icon outlines and painting, escaping, counts, page flags (no JSX, so plain Node can load it). `components.ts`: `Icon`, `CanvasIcon`, `Action`, `FormDialog`, `Field`, `SelectField`, `Choice`. |
| `worlds/` | The drawing engines behind a typed seam (see Worlds). Other folders import only `worlds/contract/index.ts` (also skins and live-frame helpers) and `worlds/manifest.ts`. |
| `simulation/` | The in-browser bridge to the Simfile and Spawnfile engines, one feature per folder, in order: `live/` (engine payload, session input and runtime, bundled into the engine worker), `export/` (`projectFiles`, downloads, folder saves, export checks), `world/` (population, activities, transport, routines), `summit/` (archive, replay, evaluation), `catalog/` (registry entries through `#registry`, world generators, templates, project catalog, Library listings). Each imports only earlier ones. |
| `workbench/` | React feature slices: `editor/` (canvas pane, wires, Add palette), `inspector/` (inspector tabs, node forms, editing actions), `library/`, `world-pane/` (hosts a WorldEngine, World builder), `timeline/` (live playback, replay), `home/`, `agents/`, `bulletin/`. Features never import each other; `shared/` holds what two need: routes and navigation, `ViewState`, the `#dialog` host, the agent form, portraits, world covers. |
| `app/` | The shell: boot (`entry.ts`, `main.ts`), the action dispatcher that composes features, page state, workspace storage and events, top bar, the editor deck. |
| `assets/` | Images referenced by `styles/` and `index.html`. |

Each folder (and each simulation and workbench feature) has an `index.ts` barrel; files import their own folder
directly and everything else through barrels. Tests sit beside the files they cover and may import higher layers
for fixtures. `.dependency-cruiser.cjs` enforces it (`LAYERS`, `SIMULATION`, nested barrels, features apart, no
JSX behind Node). Harness code that a test bundles with esbuild names module files directly and must not reach the
Node-only marketplace loader behind `simulation/catalog`, so `workbench/shared` never imports the catalog.

## Worlds

```
worlds/
  contract/    WorldEngine and its types, skin dressing, runWorldContractTests, typed DOM-free services
  engines/     street (city, metropolis, roman-empire), building (building, summit, mind), hierarchy
    <id>/      index.ts (the engine as the contract sees it), layout/ (pure, strict TS), canvas2d/ (drawing, JS)
               or, once moved, three/ (DOM-free frame and three.js renderer) and view/ (DOM, input, live overlay)
  shared/      layout/, canvas2d/ and three/ code two engines use: meshes, painters, robots, interiors,
               live anchors, the orbit camera, the WebGL surface and screen strokes
  host/        mounts whichever engine the manifest hands it, thumbnails (the pane markup is workbench/world-pane)
  manifest.ts  worldEngines, `as const satisfies Record<EngineId, WorldEngine>`, plus DOM helpers
```

- A registry skin names its engine (`look.engine`); `manifest.test.ts` fails when an engine folder is
  missing from the manifest.
- An engine mounts with its skin's dressing (vocabulary and transport names) and returns a view with
  `draw`, `resize`, `zoom`, `fit`, `pick(point)`, `setLiveFrame(frame)` and `dispose`. It draws observed
  frames and keeps no clock. `manifest-browser.test.ts` runs the contract kit against every engine.
- dependency-cruiser keeps `layout/` free of drawing and DOM modules, engines apart, `shared/` free of
  engines and the host free of engine imports, `three/` away from `canvas2d/`, and three.js inside the
  `three/` folders. ESLint bans DOM globals in `layout/`.
- `canvas2d/` stays JavaScript on the ratchet until three.js replaces it, one engine at a time
  (`docs/three-migration.md` has the checklist). Its public surface is typed where the contract names it
  (`contract/services.ts`, `manifest.ts`).
- A WebGL view reports `memory()`; the contract kit fails if GPU geometry or textures survive `dispose()`.

## Rules

- Strict TypeScript: no `any`, no casts through `unknown`, no `dangerouslySetInnerHTML` (ESLint). Panes are React
  components; dialogs render through the `#dialog` host in `workbench/shared`.
- `scripts/ratchets/builder-js.txt` and `raw-html.txt` only shrink; every remaining entry is under `worlds/`.
- Plain Node (`pnpm start`, the CLI server) loads `simulation/` and `worlds/`: no `.tsx` there and no import of
  `ui/components.ts` (`packages/noopolis/server/node-load.test.ts`).
- `scripts/*.mjs` (play session, project wiring, clearance, tool probe, native
  checks) are copied as text into exported projects: plain JavaScript with
  `// @ts-check` and JSDoc. `scripts/marketplace*.js` stay JavaScript because
  the installed CLI loads them at runtime through `#registry`.
- The live engine payload is built from the compiled public browser exports of
  Simfile and Spawnfile: `node scripts/build-browser-engines.ts <simfile> <spawnfile>`.
- Golden renders: `scripts/render-snapshots.test.ts` compares each skin preset
  with `scripts/__snapshots__/<skin>-<platform>.png`. After an intended visual
  change, run `NOOPOLIS_UPDATE_SNAPSHOTS=1 pnpm test:browser`, look at the new
  images and commit them.
- Styles: dark canvas, directional wires, named group frames, character
  portraits, the same group colours and names across views, keyboard
  navigation, compact screens and a self-contained offline build.
