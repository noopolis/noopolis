# @noopolis/builder

The web app: `src/` modules, `styles/`, `index.html`, `vite.config.ts` and the
build scripts in `scripts/`. `pnpm --filter @noopolis/builder build` writes the
static build, including the self-contained `offline.html`, to `dist/`.

The package exports the simulation barrels as `@noopolis/builder/live`, `/export`, `/world`, `/summit`,
`/cities` and `/presets` (`simulation/catalog`), the worlds entries as `/worlds` and `/worlds/manifest` (each with a `types`
condition pointing at the declarations `tsc -b` writes to `types/`), the UI test drivers
`scripts/<name>-driver.ts` as `@noopolis/builder/drivers/<name>` and the build as `@noopolis/builder/dist/*`.
Build scripts read `../noopolis/exports/` and the registry (`../registry/`: entry manifests, project files and
organization sources) as data. The builder never imports the `noopolis` CLI package.

## Source folders

Strict TypeScript and React throughout; the three world engines draw with three.js (`docs/three-migration.md`).
The design system is its own package, `@noopolis/ui` (`packages/ui/`): import `@noopolis/ui` for plain helpers and
`@noopolis/ui/react` for components. Layers, lowest first; a folder imports only the ones above it in this table:

| Folder | Holds |
|---|---|
| `worlds/` | The drawing engines behind a typed seam (see Worlds). Other folders import only `worlds/contract/index.ts` (also skins and live-frame helpers) and `worlds/manifest.ts`. |
| `simulation/` | The in-browser bridge to the Simfile and Spawnfile engines, one feature per folder, in order: `live/` (engine payload, session input and runtime, bundled into the engine worker), `export/` (`projectFiles`, downloads, folder saves, export checks), `world/` (population, activities, transport, routines), `summit/` (archive, replay, evaluation), `cities/` (each built-in city's society, places and households, and the grid sample), `catalog/` (registry entries through `#registry`, world generators, templates, project catalog, Library listings), then `scenarios/` (tests only: a preset built, exported and run through the live session). Each imports only earlier ones, tests included. |
| `workbench/` | React feature slices: `editor/` (canvas pane, wires, Add palette), `inspector/` (inspector tabs built on `kit.tsx`, node forms, editing actions; agents are edited inline in the tabs, see `docs/agent-config-map.md`), `library/`, `world-pane/` (hosts a WorldEngine, World builder), `timeline/` (live playback, the law history, replay), `outline/` (the project outline: skin, behavior and contents, with rename and organization removal; other features render sections into it through the app), `civics/` (the Government section, role and rulebook editors, loaded lazily behind a skeleton), `home/`, `agents/`, `debug/` (the debug pointer, loaded only behind `?debug`). Features never import each other; `shared/` holds what two need: routes and navigation, `ViewState`, the `#dialog` host, the Library agent form, the long-text editor, inline project edits (`editProject`), portraits, world covers. |
| `app/` | The shell: boot (`entry.ts`, `main.ts`), the on-demand workbench chunk, the action dispatcher that composes features, page state, workspace storage and events, top bar, the editor deck. |
| `assets/` | Images referenced by `styles/` and `index.html`. |

Each folder (and each simulation and workbench feature, and each folder inside `worlds/`) has an `index.ts` barrel;
files import their own folder directly, never through its barrel, and everything else through barrels, tests also through another folder's `*-test-support.ts` helpers.
Tests sit beside the files they cover and may import higher top-level layers for fixtures, but inside `worlds/`
and `simulation/` they keep the folder order: a test that needs a later folder lives in that folder or in
`scenarios/`, so no two folders import each other. `.dependency-cruiser.cjs` enforces it (`LAYERS`, `SIMULATION`,
`WORLD_LAYERS`, nested barrels, worlds facades, no own barrel, features apart, no JSX behind Node, src imports only leaf scripts;
`scripts/dependency-rules.test.ts` proves the order and facade rules). Harness code that a test bundles with esbuild names module files directly and must not reach the
Node-only marketplace loader behind `simulation/catalog`, so `workbench/shared` never imports the catalog.

## Worlds

```
worlds/
  core/        the lowest layer: WorldEngine and its types, steps, skins and dressing, looks and quality,
               live frame reading, runWorldContractTests; imports nothing else in worlds/
  contract/    the facade other folders import (index.ts): core, layout services (services.ts) and the
               layout preview (preview.ts), on top of the engines
  engines/     street (city, metropolis, real cities), building (building, summit, mind), hierarchy
    <id>/      index.ts (the engine as the contract sees it), and up to three folders:
               layout/  pure geometry: scene builders, router, solids, no vertex buffers, no DOM, no three.js
               three/   DOM-free meshes (vertex buffers, robots, signs) and the three.js renderer
               view/    the DOM side: buttons, labels, input, live overlay, thumbnails
  shared/      the same three folders for what two engines use: layout/ (cameras, city and building layout,
               city solids, interior furnishing, live anchors, walking, weather streams), three/ (cityMesh
               buffers, building and cutaway meshes, signs, robots, traffic, the scene renderer,
               orbit and axis cameras, WebGL surface, strokes) and view/ (scene painter and picking, the
               software painter, live layer, orbit input, camera flight, floor navigation, wall outlines)
  host/        mounts whichever engine the manifest hands it, thumbnails (the pane markup is workbench/world-pane)
  manifest.ts  worldEngines, `as const satisfies Record<EngineId, WorldEngine>`, plus DOM helpers
  scenarios/   tests only: what two engines draw together
```

The folders stack in this order, tests included: `core/`, `shared/`, `engines/`, `host/`, `contract/`, the
files at the root, `scenarios/`. Each imports only the ones before it (`WORLD_LAYERS`), and only through its facade
(`worlds-facades`): `core/index.ts`, `shared/<layout|three|view>/index.ts`, `host/index.ts`, an engine's
`index.ts` and, for code that reads its geometry without drawing it, `engines/<id>/layout/index.ts`. A facade lists
what the other folders use; when a new caller needs a file the facade does not list, add it there.

- A registry skin names its engine (`look.engine`); `manifest.test.ts` fails when an engine folder is
  missing from the manifest.
- An engine mounts with its skin's dressing (vocabulary, transport names and models, network surfaces, street furniture) and returns a view with
  `draw`, `resize`, `zoom`, `fit`, `pick(point)`, `setLiveFrame(frame)` and `dispose`. It draws observed
  frames and keeps no clock. `manifest-browser.test.ts` runs the contract kit against every engine.
- dependency-cruiser keeps `layout/` free of `three/`, `view/`, three.js and DOM modules, `three/` below `view/`
  and the layers above `worlds/`, engines apart, `shared/` free of engines and the host free of engine imports,
  three.js inside the `three/` folders, and everything `simulation/` and the CLI reach free of `three/`, `view/`,
  the host, the manifest and three.js (`session-reads-layout`). ESLint bans DOM globals in `layout/`. `three/` code that needs the DOM
  reaches it only through `globalThis` at call time (native sign glyphs), so plain Node still loads it.
- A real city's layout is its map (docs/cities.md): a folder of data, `packages/registry/cities/<id>/` (`city.json`,
  `areas.geo.json`, the baked `map.json` and `settled.json`), laid out by the general rules in
  `engines/street/layout/city-map-*.ts`; Amsterdam's old centre is the first. A city too large for one map is paged (docs/cities.md,
  "Paged cities"): baked as pages and an overview, laid out on a working map of the pages its society needs
  (`city-paged.ts`, `city-map-merge.ts`) and drawn whole by `three/city-paged-backdrop.ts`, which streams pages in
  as the camera nears them (a `TileLevel`'s `pending` tiles draw their stand-in meanwhile). `city-registry.ts` reads each city's
  configuration and areas and finds the city a layout runs on (`cityOfLayout`). The map is baked once from
  OpenStreetMap: `node scripts/city-map-fetch.ts <id>` downloads into `.local/osm/<id>/`, `node scripts/city-map-bake.ts
  <id>` writes the files; never edit them by hand, and keep the OpenStreetMap credit (ODbL) shown over the view.
  Browsers load each city's map as a lazy chunk of its own (`#city-maps`): await `loadStreetData(project)` before
  laying such a world out. `pnpm city:verify <id>` checks a city against docs/city-fidelity.md
  (`scripts/city-verify-checks.ts`). Decoding settles the buildings OpenStreetMap maps twice
  over (`city-map-settle.ts`: misfiled parts, a building inside or laid across others, crossing walls), so no two
  drawn buildings share more than a sliver of ground; what that changes is worked out once and kept beside the map
  (`settled.json`, written by the bake or `scripts/city-map-settle.ts <id>`, checked by
  `city-map-settled.test.ts`), and decoding applies it; a building it hides is `hidden` and found by nothing that looks
  by place, and drawing code skips it as it skips outlines. Only a whole world runs on the map: a district that sets
  `worldLayout: "amsterdam"` inside a grid world is laid out as any grid district. Places take real buildings by
  the city's anchors or an address, else a free building of their kind near their district; a society with a
  `mapArea` binds only inside that area of the city (`city-map-area.ts`). The walk, road and tram networks are the
  mapped ways pruned to the trips between doors and stops
  (the compiled world stays under 1 MB), and the view draws every other building, the water, land cover and trees as
  a backdrop of tiles (`three/city-backdrop*.ts`): a quadtree in levels of detail (ground at every zoom, plain
  blocks from afar, the 96-unit house tiles nearer with each block tile standing in for its children until they are
  built, street detail zoomed in, `three/city-detail*.ts`). A `MapTiles` (`shared/three/map-tiles.ts`) culls the
  tiles off the canvas, builds those in view nearest the middle first a time slice per frame, keeps them under a vertex
  budget and hands dropped ones back; with a `fade` time it crossfades a tile swap between levels by a screen-door
  dither (`map-tiles-fade.ts`, the `lodFade` uniform) so zooming does not pop; the renderer uploads a tile once, drops its arrays and frees its buffers when it
  comes back. The building a cutaway opens is left out of its tiles, and the map buildings in front of its open floor
  draw as faint ghosts with their contours (`backdrop-painter.ts`, `city-backdrop-ghosts.ts`).
  A home's floors follow the city's first matching typology (`city-map-homes.ts`), finished by the skin
  (`city-home-finishes.ts`); the city's signature night light is its `night.windows` (`city-map-night-windows.ts`).
  A place's floors follow its real footprint: `shared/layout/footprint-plan.ts` fixes its plan frame (along the
  footprint's long side), storeys from its height and how its rooms spread over them; `footprint-floor.ts` cuts each
  floor into room pieces. A home room's floor and furniture carry light worked out ahead of time (`room-light.ts`:
  daylight from its outer walls, darker wall feet and contact shade under furniture) as per-corner vertex shade. Floors, seats, walks and guest places are worked out in that plan frame and turned into
  the world where they leave it (`place-frame.ts`); a place without a frame is its own plan, so grid worlds are
  unchanged.
  The great landmarks (Amsterdam's Oude Kerk, Paleis op de Dam, Westerkerk and its tower) are found by the mapped
  names the city's areas give them (`city-map-landmarks.ts`), their builders listed in `city-landmark-builders.ts`
  (`amsterdam-landmark-builders.ts`), and drawn as themselves (`amsterdam-landmark-*.ts`) wherever they appear: as a
  place, opened for a visit, or in the backdrop's tiles. Inside, each lays its floors out by its own program: the plan
  frame takes the landmark's axis and its great hall (a nave, the Burgerzaal) as the spine its rooms open from, and
  floor fixtures furnish what is not a room (pews, pillars, vault, organ, the marble maps). Their colours are the
  skin's (`skin-amsterdam-landmarks.ts`).
  Hilly cities bake an optional elevation grid into `map.json` (`terrain: { cols, rows, heights }` via
  `encodeTerrain` in `city-map-format.ts`). `city-map-terrain.ts` builds a smooth bicubic `TerrainField`
  (`hasTerrain`, `maxGroundOffset`, `groundOffset(x, z)`, `groundNormal(x, z)`, `terrainPlateaus`, exposed as
  non-enumerable properties on `CityMap` so flat-city hashes stay unchanged). Steep outcrops smoothed by 30 m DEMs
  are declared generically in `city.json` under `terrain.plateaus` (`ring`, `elevationM`, `cliffWidthM`) with
  optional slope/elevation shading in `terrain.style` (`baseColor`, `midColor`, `rockColor`, `cliffSlope`) and fine
  sampling step in `terrain.landmarkStep` and, where streets must lie close on
  steep hills, the shortest piece of street in `terrain.streetStep`. `city-backdrop-terrain.ts` streams terrain per 192-unit ground tile with
  adaptive refinement around landmarks and plateau rims, T-junction edge snapping, and smooth per-vertex normals
  through `terrainGroundLayout` (10 floats) and `groundTerrain()` (`ground-shader.ts`, `scene-material.ts`).
  `city-weather-surface.ts` lifts cloud ceilings above elevated terrain peaks automatically. Flat cities omit
  `terrain` and stay on `FLAT_TERRAIN` and 7-float `groundLayout` at zero cost.
- Street layout builds a scene as solids (`shared/layout/city-solids.ts`: faces, owners, no vertex buffers),
  which the session reads for clearance. `three/street-drawing.ts` builds the view's scenes from the same
  builders with names lettered through a `StreetDressing` and derives the vertex buffers (`asMesh`).
- `contract/services.ts` hands the live session, the world builder and the CLI the street scene builders,
  router and pedestrian navigation from `layout/` with their real types.
- Helpers only tests import are named `*-test-support.ts`; the dependency rules treat them as tests.
- A WebGL view reports `memory()`; the contract kit fails if GPU geometry or textures survive `dispose()`.
- Robots, birds, cats, dog breeds and the horse are authored models (`blender/`, its own guide), built headless into
  `shared/three/bodies/*.glb`. They load lazily through `#body-models` (`body-models.ts`): the far file when the first
  quadruped is drawn, an animal's own file when one comes close. Robots, specialist machines and birds each have
  a separate pair of far and close files. Until a model arrives, the look draws its procedural stand-in.
  A four-legged walk reads the model's leg height from its idle frame, so short legs take short steps.
- A person may wear an authored character (`person.character`, such as `almagro/mara`): a `noopolis.person-glb.v1` file
  in `shared/three/characters/`, packed by `scripts/pack-person-glb.ts` (meshopt geometry, WebP pictures, under 1 MB).
  Each is a static asset of its own, fetched through `#person-characters` only when someone wearing it is drawn, so
  worlds without characters pay nothing; the offline file carries none. `person-glb-layer.ts` draws one clone a
  person, posed every frame from the look's own bone matrices (`layout/person-rig-targets.ts`, `person-glb-rig.ts`),
  so it walks, sits, sleeps and applauds where the look would, blinks and breathes through the ARKit shapes, and is lit
  by the scene's sun and sky. Until it loads, and wherever it cannot, the look draws as before. The pane's
  `data-drawn-characters` counts the people drawn as characters. `person-glb-stage-test-support.ts` draws each posture
  as the look and as its character side by side, for tuning the rig.
  The custom man's jacket carries unnamed, numbered morph targets that `person-glb-correctives.ts` drives from his upper
  arms, for that exact build only (a fingerprint of the targets); its fit file `characters/custom-man-correctives.json`
  is written again by `person-glb-correctives.test.ts` run with `NOOPOLIS_UPDATE_CORRECTIVES=1` (or set to a fit's
  JSON path) after the model changes, and any other model draws as plain skinning.
- Room fixtures (kitchens, bathrooms, beds, sofas, desks, cafe tables, stair parts) are the authored interior kit
  (`blender/build_interiors.py`): `shared/three/interiors/{near,far}.glb`, loaded lazily when a cutaway opens, and
  each fixture's sheet in `shared/layout/interior-kit.json`, which layout reads without the models. Furnishing records
  every fixture where it stands (`CitySolids.fixtures`) and draws the kit once it is in, its procedural stand-in until
  then. A fixture someone stands at shows in use (`kit-use.ts`: the fridge door open, the hob aglow), and a TV
  (`home-screen.ts`, the kit's `tv-unit` and console) shows a game while someone sits before it. Screens show pictures
  painted in `home-pictures.ts`; the phone and controller in a hand are the kit's (`look-person-props.ts`). A resident with no trips lives a
  whole day at home (`home-day.ts`): the bathroom, meals cooked and eaten together, work at the table for whoever has a
  laptop, chores at the sink, a repair, calls at a window (`home-windows.ts`), a nap and a book on the bed, the
  household's window moments (`team.homeDay`) and the sofa only in the evening; `home-poses.ts` holds what the hands do.
- Vehicles use paired Blender assets (`blender/build_vehicles.py`). The WebGL painter calls `vehicleFrame` before
  expanding body parts. It requests only the visible model and detail level. The original mesh remains the software
  and loading fallback. `bindFleetPart` ties a train section, door or boat to the mesh the simulation already places.
- Emergency patrols are scenery on the session's directed traffic graph. A home-only world can use the map's
  baked roads. Named hospitals and police stations take priority over projected approaches. The render tick
  drives the patrol, dispatch cycle, yielding, wheels and flashes. The optional fifth argument to `streetLive`
  is a siren mixer callback `(seconds, activeVehicles)`. Use each pose's stable id, at and response.model for
  spatial sound. Replace all sources every call and clear on an empty list. No audio backend is installed.
- To texture another instanced model, set `CityMesh.surfaceData` once before its first draw. Supply four floats for
  each vertex, in the same order as `vertices`: atlas u, v, roughness, metalness. Reuse the mesh across instances.
  The shared atlas in `model-surfaces.ts` has 4 by 4 cells, numbered from zero at the bottom left. Cell 0 is white.
  Inset UVs by one texel. Keep colours in the usual vertex and instance paint fields. Use a separate mesh with
  `alpha` for glass. `BodyDraws` shares one shape stream and batches by opacity as before.
- Only tagged draws on medium and high use the extra shader. It keeps city sun, night lights, shadows and haze,
  adds a prefiltered mipmapped radiance environment (PMREM) and ACES filmic mapping. A lazy Basis worker
  transcodes the model maps and, for the detailed look, both texture arrays. Synchronous draws and blocked workers
  use the procedural fallback. The renderer owns and disposes the textures.
  After editing the generators, run `node scripts/bake-material-textures.ts sample <folder>` on a GPU host and
  `node scripts/bake-material-textures.ts encode <folder>` with Basis Universal 2.50. Check the four KTX2 files
  against the existing renders before replacing them in `src/worlds/shared/three/`.
  Do not set global renderer tone mapping, exposure or environment: the other shaders already produce display colours.

## Loading

The page loads in layers ([docs/loading.md](../../docs/loading.md)); nothing heavy sits in front of the shell.

- The static shell (`src/app/shell-skeleton.ts`) is rendered into every page's HTML at build time and into the dev
  server's `index.html` (`scripts/vite-shell.ts`), so the chrome paints with no JavaScript. Keep its class names,
  labels and markup in step with the real chrome: `scripts/loading-stability-browser.test.ts` fails when a box
  the shell paints moves once the app takes over, when a control moves while the world loads, on any layout
  shift after the shell, and when the preview's camera is not the engine's.
- Nothing moves while the world loads. A control that arrives late gets a stand-in of its size first
  (`data-pending-hud` in `WorldMarkup.tsx`, removed in the same frame the engine or the first live frame adds the
  real one), or stays hidden until the engine is in (the camera row). Text that changes keeps its box (fixed widths
  for the loading line and the playback dock).
- three.js and the world engines load through `workbench/shared/worlds.ts` (`loadWorlds`, `withWorlds`,
  `useWorlds`); never import `worlds/manifest.ts` statically outside type imports. The world pane draws the
  layout preview (`worlds/contract/preview.ts`) until the engine arrives and stamps `data-world-layer`
  (`loading`, `layout`, `meshes`) on `.orbit-pane`. The preview frames the world with the pane's own view state,
  and both it and the street view stamp the projection on the pane (`data-camera`, `cameraKey`).
- A heavy engine also offers `mountInSteps` (a generator; `mount` runs it at once): the pane runs it with
  `runInSlices` (`workbench/shared/slices.ts`) so no long task blocks the page; a step may yield a promise the next
  waits for (shader programs linking off the main thread). Steps before the last leave the pane
  as it was (the contract kit checks it); abandoned steps release what they took in a `finally`. Heavy work does not
  belong at module scope in the entry chunk: build it on first use.
- The live session input compiles on a worker (`simulation/live/session-compiler.ts`, the same `prepareSession`
  the page would run; `session-compile.test.ts` checks byte-identical input for every registry entry), once the
  layout layer is in, while the meshes mount. A built worker keeps compiled inputs in IndexedDB, keyed by its own code and the design. The
  offline file carries the worker as a blob (`scripts/vite-static.ts`). The same worker lays a real-map world out
  as the pane opens it (`layOutWorld`): it posts the layout's parts (numbers and typed arrays, then the planned
  floors) and the page adopts them, so the page never lays Amsterdam out itself; the preview waits for it
  (`streetLayoutHeavy`).
- The Simfile and Spawnfile engine payload is `#engine-payload`: the JSON at once in Node, a lazy chunk in
  browsers. Call `loadEngine()` before any synchronous engine function in browser code.
- The Projects and About pages load only the shell (`app/BrowseWorkspace.tsx`, the home feature). The Library,
  the project pages, the Projects chooser and every action handler come in the workbench chunk (`app/workbench.ts`),
  which `app/lazy-workbench.ts` loads before a page needs it. The build treats editor and model modules as doing
  nothing when loaded (`actsOnLoad` in `vite.config.ts`), so a page carries only what it calls: keep top-level code to
  declarations, build costly values on first use, and keep a helper the shell needs out of a file that reaches the
  catalog, the cities or the engines (`scripts/app-shell-browser.test.ts` holds the home page to its budget).
- Work after the first paint reports itself with `trackLayer` (`workbench/shared/loading.ts`); the dock's
  loading line reads it. The build makes two outputs: the split site and, with dynamic imports inlined, the
  offline file, whose shell sits before its code (plain ASCII text) and the one deferred script that runs it from a
  blob, so the browser compiles it off the main thread.
- Display tiers (`worlds/core/quality.ts`, `shared/three/quality.ts`) are looks only. `?quality=low|medium|high`
  pins one; automated browsers default to high, and golden renders pin it. The tier is chosen once per page;
  dynamic resolution steps one size at a time, at most once per 4 s, and back up only after 8 s.

## Debug pointer

`?debug` (or `?debug=1`) docks a panel over the world so the owner can point an engineer at an exact spot or object
(`workbench/debug/`, its own guide). Without the flag `app/main.ts` loads none of it. The panel shows the project,
camera, cutaway and floor, tick and clock, and the ground under the cursor (latitude and longitude on a real map).
Alt+click (or Pick) selects anything the engine can probe: person, robot, animal, vehicle, building, fixture, tree,
street piece. Copy (Alt+Shift+C) puts a text block and a link on the clipboard; the link's `dbg` value opens the same
project, camera, cutaway, floor, tick (and the blend between ticks when paused) and selection. The engine side is
the optional `WorldView.debug()` (`worlds/core/world-debug.ts`; the street engine's is `street-debug.ts`); the dock
side is `workbench/timeline/debug-seek.ts`.

To see a pointer someone pasted, open it headless against a dev server:

```sh
node scripts/open-debug-pointer.ts @pointer.txt --server http://127.0.0.1:5199 --out .local/debug-pointer
```

The pointer may be the copied block, its link, a bare `dbg` value, `-` for stdin or `@file`. It writes `page.png`,
`world.png` (the world without the panel) and `selection.json`, prints the panel's rows and exits 1 unless the
pointer opened in full.

## Rules

- Strict TypeScript: no `any`, no `@ts-nocheck`, no casts through `unknown` (street and shared world tests
  excepted), no JavaScript files in `src/`, no raw HTML writes and no `dangerouslySetInnerHTML` (ESLint). Panes
  are React components; dialogs render through the `#dialog` host in `workbench/shared`.
- Plain Node (`pnpm start`, the CLI server) loads `simulation/` and `worlds/`: no `.tsx` there and no import of
  `@noopolis/ui/react` (`packages/noopolis/server/node-load.test.ts`).
- `scripts/*.mjs` (play session, project wiring, clearance, tool probe, native
  checks) are copied as text into exported projects: plain JavaScript with
  `// @ts-check` and JSDoc. `scripts/marketplace*.js` stay JavaScript because
  the installed CLI loads them at runtime through `#registry`.
- The live engine payload is built from the compiled public browser exports of
  Simfile and Spawnfile: `node scripts/build-browser-engines.ts <simfile> <spawnfile>`. It also pins Simfile's
  engine identity, computed in Node, which a crowd run's record names in its recompute recipe.
  The mind payload is built the same way from Daimon, Spawnfile and Mneme checkouts on their pushed `origin/main`,
  with dependencies installed (Moltnet comes from Daimon's installed `@noopolis/moltnet`):
  `node scripts/build-mind-payload.ts <daimon> <spawnfile> <mneme>`. Each agent's mind wakes while the session plays and
  holds still while it is paused (`workbench/timeline/mind-run.ts`); there is no global run or default model. The city
  clock never waits for a mind; each answer records the tick it was asked on and the tick it was applied on
  (`simulation/live/mind-clock.ts`).
  Each agent's mind is set in its profile (the inspector's Mind tab, `workbench/shared/society-minds.ts`) and saved in
  the design as `person.mind` (`@noopolis/model` `agent-body.ts`): a body (mechanical rules, the default, or an LLM
  agent) and an optional narrator voice whose line takes the agent's sentiment bubble. Only LLM agents carry a
  runtime (Daimon when promoted) and export to the deployable Spawnfile; the live session seats the NPCs on the
  browser-only `mechanical` runtime (`compileBrowserSession`). An LLM body runs only on its own exported model when Settings > Providers has it set up;
  without one it does not think, and its profile and its canvas card say so. Narrator voices speak on the first chat
  model set up in Providers. The real-map city tour tells each chapter on a story card (`city-story-card.ts`) in the words of a storyteller on that
  same model (`city-story-voice.ts` through `workbench/shared/tour-storyteller.ts`: one capped call per chapter, asked
  before the camera lands), kept only when it names nothing the chapter's facts do not, else the authored narration of
  those facts (`city-story-facts.ts`). A design with a family story plays the tour as a short film instead (`city-film*.ts`): the story is
  read from a household's trips (`city-film-story.ts`: someone leaves home for a place where family already is when they
  set out), cast only from people the design draws as people (`bodyLookResolver`), and chosen when the film starts as the
  one the clock reaches soonest, since a jump runs the whole city ahead (about three seconds an hour). The shot list
  (`city-film-plan.ts`) opens on aerials in the low sun, jumps the clock (`noopolis:tour-seek`) behind a title card and
  cuts between window, street and aerial shots, each held to its cap; a shot following the leaver drops out once they
  are inside the meeting place, and the chapters are counted again. The family's messages are written live by Qwen2.5
  0.5B Instruct in the browser model worker (`workbench/shared/family-writer.ts`): the film downloads the model files
  only (no GPU work, so no frame stalls) and sets the model up on the GPU only behind a dark card or a cut's veil,
  playing authored lines until then. A line is kept only when grounded in the story's facts and carrying the story
  (`city-film-messages.ts`: a concrete detail from the facts, such as where, what someone does there or why; no small talk, guidebook lines or facts read back), with one retry, else the authored line, which carries the same detail. A street shot's eye never stands in a building or a drawn vehicle, nor with one between it and its subject (`followPose`, `vehicleObstacles`; `scripts/tour-frames-probe.ts` checks every drawn frame). Each call shows in
  the events console beside the storyteller's (`recordTourCall`). Mind lines show in the Feed of the clock's Session activity panel. Providers (`workbench/providers/`, the store in `workbench/shared/model-providers.ts`)
  holds hosted keys, OpenAI-compatible endpoints and browser models in this browser's storage only; a project keeps
  just the provider and model id. Hosted models go through Daimon's own catalog; endpoints and browser models go
  through `scripts/chat-adapter.ts` (Pi context to OpenAI chat). Browser models fill in one decision per turn
  (`scripts/chat-decision.ts`): an action and its fields, held to the tools' schemas by WebLLM's JSON schema mode or,
  on Transformers.js, by constrained choice (`scripts/transformers-guided.ts`); this turn's targets reach that grammar
  as enums, so the prompt and the schemas never change. Every LLM body gets Daimon's eight world verbs (read, say, go,
  leave, wait, use, hand, take; contract `daimon.world-verbs.v1`, built by the payload's `createWorldVerbSpecs`) with
  `scripts/society-verbs.ts` as the world port behind them, over the world layer (`scripts/society-world.ts`): each
  place's bundles, spots, items, offers and the hearing rule, with every change in the world record
  (`organization/raw/noopolis/world.jsonl` in the run export). `use` runs through `scripts/society-use.ts`, which mechanical
  bodies' bank and card shopping errands share, so every body moves money by the same rules (docs/banking.md); the world
  clock pays wages from tills with payroll (`scripts/society-wages.ts`). The wake's values come from `@noopolis/model`
  `bundles/wake.ts` and Daimon's `formatWorldWake` prints them. Riding (`scripts/society-transit.ts`): `go` to a line
  listed under Exits boards it through Simfile's `affordance:board`, the vehicle is a room while aboard, and `leave`
  gets off at the next stop that serves a place (`affordance:leave`); places with the transit-stop bundle get ride
  routes to each other (`simulation/live/live-steered.ts`). Voiced agents who share a place talk on the narrator's model, each
  line answering what the speaker heard and said through the same hearing rule (`scripts/society-talk.ts`). A person may have an
  inner mind (`person.mind.parts`, edited in the Mind tab's Inner mind section, `workbench/inspector/InnerMind.tsx`): bodiless
  parts, such as the Jungian Persona, Ego, Shadow, Self and Anima or Animus, that each advise once in private before the
  person says one line (`scripts/society-council.ts`), all on one model (an LLM body's own, else the one picked for the
  parts, else the first chat model in Providers; with none the parts stay quiet and the feed says so). Councils reach
  only the observer (the Talk tab's Inner council, the feed), never the world. In a place, whoever said the last line
  waits for a reply, and a line that repeats one said there is turned down and named in the next try's prompt. Browser models run in one worker (`scripts/local-models-worker.ts`) that loads
  Transformers.js or WebLLM only when one of their models is installed or used; the engines are worker chunks of
  their own (`engine-*`), which the offline file imports from jsDelivr at the pinned versions instead of inlining,
  and ONNX Runtime's WebAssembly comes from its CDN path. WebLLM's model list is the committed
  `workbench/providers/webllm-catalog.json` (`node scripts/build-webllm-catalog.ts` after a WebLLM upgrade). The
  run lives in the mind worker (`scripts/society-*.ts`); memories go only through
  Daimon's memory tools into Mneme's IndexedDB ledger, and messages through the in-browser Moltnet. Each LLM body
  is a Daimon agent on the core turn loop (`scripts/society-capture.ts`), so its runtime home holds the causal ledger,
  turn traces and raw training captures that a local Daimon writes; the session recorder's download (`live-log.ts`)
  bundles what a local `spawnfile artifacts export --include-private` holds (causal ledgers, raw training captures,
  each agent's Mneme ledger) into `<project>-run.zip`, at the same paths, with the timeline playback
  (`noopolis/session.jsonl`) and the world's Simfile run record: `simulation/live/live-record.ts` records the session
  through Simfile's own recorder, so `world/` holds the very files `simfile run --local` writes for the same Simfile,
  seed, ticks and acts, and `world-input/` holds that Simfile, its files and `acts.json` to write them again. The
  record worker replays the body acts the live run applied (minds' go, board and leave), at the ticks it applied them,
  so the record holds what happened. A run with road edits keeps only its playback, since `simfile run --local` cannot
  replay them. A long run's record runs to gigabytes: Simfile writes it into spools that deflate as the run steps
  (`run-zip.ts`), the worker writes a ZIP64 archive from them and hands the bytes to the page as blobs, so no host
  holds the record as text. Mechanical
  bodies on fixed rules are the world's own routine; every other body steers its walker: the session names it in
  `liveSession.agents` (`simulation/live/live-steered.ts`), Simfile runs it as an agent with no scripted trips, and
  its go decisions reach the live worker as `affordance:go` acts (`live-acts.ts`).
- Timeline replay: while a session runs, the live world worker sends each settled frame straight to a record worker
  (the shim in `live-engine.ts`, `session-recorder.ts`), which keeps one deflated `noopolis.world-live-frame.v1` line
  per tick, the line a local run writes to `raw/noopolis-world-live-frames.jsonl`, within 128 MB (over it, the older
  half loses every other tick). Dropping the timeline in the past replays those lines read-only
  (`workbench/timeline/live-replay.ts`) while the live run waits at its tick; ahead of now stays a live jump.
- Open-ended sessions: a design with no session length (`liveSession.ticks`) plays until it is paused or reset. Simfile
  bounds one world to 100,000 ticks, so the dock plays it in passes (`playLiveSession`, `simulation/live/live-passes.ts`):
  each pass is a fresh world of whole days (`settings.passTicks`) seeded apart, its roads as the last left them, its ticks
  and clock shifted onto one count, so memory stays what one day holds. `createSession`, exports and the run download
  still play one world of `settings.ticks`, as `simfile run --local` does; the download records every tick played, one
  record per pass (`world/`, `world-2/`, ...). The timeline counts days and, past the first, keeps the last 24 hours.
- Golden renders: `scripts/render-snapshots-browser.test.ts` compares each skin preset
  with `scripts/__snapshots__/<skin>-<platform>.png`. After an intended visual
  change, run `NOOPOLIS_UPDATE_SNAPSHOTS=1 pnpm test:browser`, look at the new
  images and commit them.
- Styles: dark canvas, directional wires, named group frames, character
  portraits, the same group colours and names across views, keyboard
  navigation, compact screens and a self-contained offline build.
- Colours are tokens in `@noopolis/ui` (`packages/ui/src/tokens/`): semantic roles in `colors.css` (surfaces, text, accent, status, groups, data
  series, tonal actions), feature tints in `app-colors.css` and `world-colors.css`, canvas paint in
  `canvas-colors.ts`. `tokens/colors.test.ts` holds the roles to WCAG 2.2 AA and apart under simulated colour
  blindness; `styles/stylesheets.test.ts` rejects raw colours and raw font sizes and weights in stylesheets; ESLint rejects them in app, simulation and workbench code.
  A colour that carries meaning also gets a sign, icon, shape, label or line style. `accessibility-browser.test.ts`
  runs axe-core over the main pages.

## Writing browser tests

Browser tests run against `dist/offline.html` (run `pnpm build` after a source change), one file per two cores less
one, so a 4-core CI runner runs one at a time. Reproduce a slow CI runner with `NOOPOLIS_CPU_THROTTLE=4 pnpm
test:browser` (and `NOOPOLIS_SWIFTSHADER=1` for software WebGL; golden renders then differ from the macOS baselines;
pages then open in the plain look unless the test or page chooses one; `NOOPOLIS_LOOK=current` does the same on a GPU;
`NOOPOLIS_GPU=1` is opt-in only when the user explicitly requests a Linux Vulkan GPU run),
or for real in an Ubuntu 24.04 container with Google Chrome on 4 cores at `--cpus=1.6`, which matches GitHub's
`ubuntu-latest` and its Linux baselines. The golden renders launch with `launchChrome({}, "software")` on Linux,
so their baselines stay SwiftShader images. Dedicated performance tests (load-budget, long-tasks, GPU frame rates,
and timing benchmarks) belong in `performanceTests` in `vitest.shared.ts` and are excluded from routine test runs
and CI defaults; run them only on explicit user request with `NOOPOLIS_BENCHMARKS=1`. Heavy functional tests
(whole-city compiles or real-time timeline checks) join `serialTests` in `vitest.shared.ts` and run one file at a
time in `builder-serial`. Pull requests run only the fast tier (`vitest.fast.config.ts`); a test that boots a whole city, starts Chrome or
takes over 10 s joins its `nightlyOnly` list and runs in the nightly full run. Under software GL every drawn frame is expensive: a page clock that runs
animation frames draws each one, so run it only for the moment a test must freeze. Use the drivers in `scripts/`:

- `launchChrome()` (`chrome-driver.ts`) starts Chrome; never call `chromium.launch` yourself. It keeps `file://`
  pages one origin: headless Linux Chrome otherwise reloads them with an earlier document's `localStorage`.
- `openWithWorkspace(page, url, workspace)` (`workspace-driver.ts`) seeds the saved workspace once. A seed left in
  an init script runs again on every reload and in-app navigation and overwrites what the test saved.
- Wait on what the page exposes: a role or label, `.orbit-pane` data attributes (`data-live-tick`,
  `data-cut-depth`, `data-cutaway`, `data-tour`, `data-closed-roads`), the live dock's `aria-busy="false"` before
  reading a paused or hidden tick, and `painted(page)` (`time-driver.ts`) after input whose result is drawn on the
  next frame. `wheelUntil` turns the wheel one drawn notch at a time.
- On `file://` a page change is a full load. After an action that changes page, wait for the destination
  (`waitForURL` and one of its controls) before reading `localStorage`; a document that is still starting can
  read it empty.
- `playToTick` steps a live session to an exact tick; waiting for a tick and clicking Pause misses it under load.
- To show that nothing happens for a while, install `page.clock` before the page loads and call `idleFor`.
- Compare screenshots with a per-channel tolerance; the compositor may round a colour one level differently.

Banned: `waitForTimeout` and `setDefaultTimeout` (ESLint), sleeps written as `setTimeout` promises, longer
timeouts without a measurement, retries, and skipping or loosening an assertion to get green.
