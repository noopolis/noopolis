# Loading

The builder paints its full chrome first and brings the world in behind it, layer by layer. Nothing heavy
sits in front of the shell, and no full-screen loading state exists.

## Layers

1. **Chrome.** Every page's HTML carries its static shell (`src/app/shell-skeleton.ts`): top bar, rail or
   sidebar, work area, world stage and dock, with skeleton blocks shaped like the content. It paints with
   JavaScript off; the app then renders over it with the same class names.
2. **Workspace and project.** Read from storage (or the folder, under `pnpm start`) into the app.
3. **Layout.** The world pane draws the typed layout (ground and building boxes) on a 2D canvas while three.js
   loads (`data-world-layer="layout"`), through the camera the street view will open with: the pane's own view
   state, and the drawn scene's framing height remembered from the last visit (roof signs need the browser's
   fonts, so a first visit frames by the layout's height, within a tenth of a percent).
4. **Meshes, signs and fonts.** The world engines and three.js arrive in their own chunk and mount
   (`data-world-layer="meshes"`). The street engine mounts in steps that yield to the page between them (the drawn
   scene, the WebGL context, its drawing buffer, the vertex array, then the controls with the first frame), so no
   step of the mount is a long task of its own; nothing on screen changes before the last step.
5. **Agents and vehicles.** Drawn from the first observed live frame (`data-live-tick`). Until then the world is
   lit as the session opens (`openingDaylight` in the model: night, dawn, day or dusk, lamps on or off), so that
   frame changes no lighting.
6. **Simulation.** The session input compiles on a worker once the layout is in, while the meshes mount (the same
   function the page would run, byte-identical for every registry entry); a built worker keeps compiled inputs in IndexedDB, so a
   second visit skips the compile. The Simfile and Spawnfile engines download meanwhile and a worker starts
   reading them.
7. **Crowd.** A design with a population and nothing kept from an earlier visit plays first without its crowd:
   the page's compile worker compiles the same session with no crowd placed (`crowdLater`), so the city, its transit
   and its agents play within a second or two, while a second worker compiles the whole session. That worker picks the
   tick the crowd comes in at (`crowdStart`: the clock's tick now plus the time it still needs, measured on this
   computer) and works the crowd's day out as one that has run until then, riders on their way included. The session
   stores that tick (`settings.crowdFrom`) and hides the crowd before it, so named people, edits and accidents run as
   they did. The dock opens the whole session on a spare worker, plays it to that tick off screen and takes it over there; the
   clock never waits. If the clock passes the tick first, the session compiles again for a later one. A saved visit
   keeps the tick, and a record without one has its crowd from the start. The dock reads as busy
   (`aria-busy`) until the swap, and a second visit plays the kept whole session at once.

The dock's loading line shows the first unfinished layer and how many started layers are done.

## Nothing moves

The layers fill in; they never move what is already on screen. `scripts/loading-stability-browser.test.ts`
guards it for Amsterdam and Imperial Rome.

- The shell paints the real chrome: the view picker and project actions with their labels, the world card's
  lines and the playback dock where the app draws them. A local fallback font sized to DM Sans (preloaded)
  keeps text in place if the font arrives after the first paint.
- Controls that arrive later get a stand-in of their size first: the live figures and the street toolbox's
  search. The camera row waits, hidden, for the engine; the loading line and the playback clock keep fixed boxes.
- The preview and every drawn frame stamp their projection on the pane (`data-camera`); the test requires the
  same axes and viewport and the same scale and origin within 0.1% and a third of a pixel.
- Layout shift after the shell is 0 (it was 0.004: the toolbox dropped by 100 px when the figures arrived).
- Dynamic resolution steps one size at a time, at most once per 4 s and back up only after 8 s of fast frames;
  the tier itself is chosen once.

## Chunks

| Chunk | Size | Loaded |
|---|---|---|
| entry (`index`) | 1.48 MB | every page |
| `manifest` (three.js, world engines) | 0.82 MB | a page that draws a world, or on intent (pointing at a project) |
| `engine-payload` (Simfile, Spawnfile) | 0.42 MB | a live session, a world check, an export |
| `check-payload` (exported checks) | 0.34 MB | an export |

The offline file inlines all of them in one deferred script placed after its shell.

## Display quality

A tier (high, medium, low) is picked from the device and a WebGL probe, then dynamic resolution keeps
frames on budget. Tiers change looks only. Settings (Simulation tab) overrides it; `?quality=` pins it.

## Measurements

Headless Chrome on an M-series Mac, 1280 by 800, milliseconds
(`node --conditions=noopolis-source packages/builder/scripts/measure-loading.ts static|offline|<url>`, with
`--only <slug>`, `--second` for a second visit, `--frames <dir> --every 50` for a frame strip and
`NOOPOLIS_CPU_THROTTLE=4` for a slow CPU). "World" is the first WebGL draw, "meshes" the engine's mount, "live"
the first observed frame, "longest" the longest main-thread task after the chrome.

### Shell and lazy chunks (first pass)

| Static site | First paint | Chrome | World | Live | Home JS |
|---|---|---|---|---|---|
| Home, before | 192 | 166 | | | 2.85 MB |
| Home, after | 32 | 16 | | | 1.48 MB |
| 200-agent metropolis, before | 1300 | 1271 | 1239 | 1633 | |
| 200-agent metropolis, after | 32 | 17 | 305 (layout 160) | 1456 | |
| G20 world, before | 324 | 274 | 234 | 452 | |
| G20 world, after | 32 | 16 | 159 | 317 | |

| Slower conditions, 200-agent metropolis | First paint | World | Live |
|---|---|---|---|
| 10 Mbit/s, before | 3792 | 3678 | 4052 |
| 10 Mbit/s, after | 340 | 2448 (layout 1563) | 3742 |
| 4x CPU, before | 5548 | 5361 | 6030 |
| 4x CPU, after | 88 | 1244 (layout 676) | 5375 |
| Offline file, before | 1712 | 1632 | 2119 |
| Offline file, after | 44 | 301 | 1453 |
| `pnpm start` folder, before | 292 ("Opening workspace") | 4280 | 4694 |
| `pnpm start` folder, after | 48 (shell) | 2345 | 3543 |

### Session worker and stability (second pass)

The machine was shared with other builds, so each figure is the median of runs that alternate the two builds
(3 to 5 each; `.local/` A/B scripts, not committed). Before is the first pass.

| Static site | Layout | Meshes | Live | Longest task | Layout shift |
|---|---|---|---|---|---|
| 200-agent metropolis, before | 159 | 333 | 1459 | 808 | 0.004 |
| 200-agent metropolis, after | 167 | 321 | 1494 | 154 | 0 |
| 200-agent metropolis 4x CPU, before | 603 | 1211 | 5146 | 3370 | 0.004 |
| 200-agent metropolis 4x CPU, after | 685 | 1241 | 2542 | 523 | 0 |
| 200-agent metropolis second visit, before | 115 | 238 | 1321 | 785 | 0.004 |
| 200-agent metropolis second visit, after | 109 | 276 | 607 | 163 | 0 |
| Roman Empire, before | 134 | 190 | 385 | 91 | 0.004 |
| Roman Empire, after | 141 | 212 | 402 | 97 | 0 |
| Roman Empire 4x CPU, before | 740 | 1033 | 1716 | 555 | 0.004 |
| Roman Empire 4x CPU, after | 590 | 911 | 1263 | 434 | 0 |
| G20 world, before / after | | 163 / 168 | 311 / 301 | 91 / 93 | 0.002 / 0 |

Per change, 200-agent metropolis:

- Session input on a worker: the 0.8 s main-thread task is gone (longest 808 to 154 ms; at 4x 3370 to 523 ms,
  live 5146 to 2542 ms, since the worker is not throttled with the page).
- Compiling as the page opens instead of after the world: dropped. Under load it slowed the meshes (413 against
  318 ms) and won nothing on live (1597 against 1542 ms); starting the worker early was no better (353 ms).
- Compiled inputs kept in IndexedDB: a second visit plays at 607 ms instead of 1321.
- Mounting the engine in a task after its chunk evaluates: dropped, Roman Empire's meshes came later
  (368 against 209 ms) and the longest task did not shrink.
- The longest task left is the street engine's mount: building the drawn scene (about 95 ms) and its first draw
  with shader compilation (about 65 ms) in one task. The third pass splits it.

The offline file grew by 0.65 MB (0.29 MB gzipped): it carries the compile worker as a second copy of the
session code. The split site loads it as its own file on project pages only.

### Mount in slices (third pass)

GitHub's 4-core runner (software WebGL) measured a 799 ms task where the Mac measured 150: the street engine's
mount, one task. It now runs in slices (`runInSlices` in `workbench/shared`, the engine's `mountInSteps`), and the
Library's society templates, which generated every registry world as the entry chunk evaluated, build on first use.
Worst main-thread task over five 200-agent metropolis loads (`.local/` script), median and range:

| Headless Chrome on an M-series Mac | Before | After |
|---|---|---|
| 1x CPU, GPU | 199 (144 to 256) | 88 (81 to 143) |
| 4x CPU, software WebGL (SwiftShader) | 858 (659 to 963) | 369 (310 to 684) |

The first WebGL context in a fresh browser on SwiftShader takes about 2 s in one call, before and after; it is
the browser's and cannot be split. `app-shell-browser.test.ts` holds the longest task under 16 runs of a reference
workload timed in the same page: now 3.5 to 7.6 runs, and 35 to 51 with the session compiled on the main thread.

### Amsterdam (fourth pass)

The real-map city opened slowly: its layout was built on the main thread and again on the worker (about 1.3 s
each, half of it planning 40 buildings' floors), the session compiled only after the mount, and the first live
frame switched the city from neutral light to night. Static site, headless Chrome on an M-series Mac under load,
median of three to five fresh visits (`.local/` scripts, not committed):

| Amsterdam | First map | First live tick | Longest task |
|---|---|---|---|
| Before | 2029 | 4232 | 1656 |
| After | 1273 | 1706 | 415 |

- A building's floors are planned when it is opened or the session seats its people (`lazyFootprint`); its windows
  follow the storeys its height holds. Footprint grids are kept by layout and ring, rectangle tests run on flat
  edges, street frontage uses a segment grid and shortest paths keep their costs in flat arrays.
- One layout per design and thread (`cityMapLayout`): the preview, the view and any other scene on the page
  share it (the fifth pass moved it to the worker).
- The session compiles once the layout is in, while the meshes mount; the worker no longer parses back the world
  it just wrote. The 200-agent metropolis plays sooner too (515 to 366 ms).
- Each live tick works out its vitals once for the frame and the points of view.

### Amsterdam on the worker (fifth pass)

The layout still ran on the main thread in one task of about 400 ms, and the offline file never played Amsterdam: its
compile worker, a blob, could not import the map chunk. Headless Chrome on an M-series Mac shared with other builds
(load 12 to 20), offline file, a fresh browser per visit, median of five to eight:

| Amsterdam | First map | First live tick | Long tasks (count, longest) |
|---|---|---|---|
| Before | 748 to 788 | never (session issue) | 2 to 6, 452 |
| After | 790 (604 to 1003) | 1610 (1241 to 1825) | 1 to 3, 57 to 69 |

- The session worker lays the world out (`layOutWorld`): the layout as numbers and typed arrays first, then each
  building's planned floors; the page assembles the same layout from them (`city-map-layout.ts`) in about 7 ms.
  Node and workers build through the same parts, so every Node test covers the hand-over.
- The networks are pruned with flat path searches that stop once their terminals settle, and map lines are looked up
  by numeric cells: the layout takes 220 instead of 370 ms, with the same output.
- The app reads the workspace and paints in the task after the modules evaluate; the registry index is parsed once;
  the engine source is unpacked by the platform's streams; the map decodes in a task of its own; the mount derives
  its vertices a few thousand faces a step and reads the opening light in a step of its own; the floors people stay on
  and the weather's ground are worked out while the page is idle before the first live frame.
- Left over a 50 ms task: the mount's last step (first frame, labels, icons, the first floor plan, shader set-up,
  about 55 to 70 ms here) and at times the scene step (about 45 to 55 ms). Under a 4x CPU throttle most steps pass
  50 ms (`scripts/amsterdam-long-tasks-browser.test.ts` measures 14 tasks, the longest 248 ms).


### No long task (sixth pass)

The owner's bar is no freeze at all: `scripts/amsterdam-long-tasks-browser.test.ts` fails on any main-thread task over
50 ms from navigation through the first live tick, opening a building and a pan. Each task was read from a CPU profile
laid over a trace's task list (`.local/` scripts, not committed). Offline file, headless Chrome on an M-series Mac
shared with other builds (load 8 to 12):

| Amsterdam | Long tasks (count, longest) | Test passes | 4x CPU (count, longest) | First map | First live tick |
|---|---|---|---|---|---|
| Before | 0 to 2, 51 to 78 | 1 of 3 | 13 to 15, 225 to 259 | 692 (599 to 737) | 1416 (1281 to 1628) |
| After | 0 | 6 of 6 in a row | 11 to 12, 200 to 220 | 614 (590 to 678) | 1309 (1210 to 1356) |

- Shader programs link off the main thread (`compileAsync`, KHR_parallel_shader_compile) in a mount step that waits
  for them (a step may yield a promise), read their uniforms in a step of their own, and the base model uploads
  through an empty scissor box before the first frame; the first frame links nothing (it took 40 to 70 ms).
- A slice ends when its next step, taken to last as long as the one before, would overrun the budget.
- The map decodes a few hundred shapes a task; the scene builds a few places a step; the backdrop index (junctions,
  red-light fronts, detail lines, roads) pauses every few hundred items; a map's tile work skips a view's first paint.
- The floors people stay on are planned and furnished a room a step, in idle slices of at most 10 ms with a 100 ms
  timeout, after the worker's planned floors arrive (the page planned them again meanwhile, 20 to 40 ms a building).
- The offline file runs its code from a blob module, which the browser compiles off the main thread (an inline module
  compiled on it: 45 to 80 ms), and is plain ASCII, so it decodes and tokenizes as 8-bit text (one decode took 56 ms).
- A camera flight draws its first pose in the next frame, not in the click; the layout worker starts in a task of its
  own; the behavior presets are read on first use; ground triangles copy without a view each.

Left: at 4x CPU the boot (module evaluation, first render), the mount's last step, the first live frame and the place
finder still pass 100 ms; at 1x the busiest tasks are 30 to 45 ms (first render, the mount's last step, opening the
place finder, choosing a place).

### Amsterdam again (seventh pass)

Amsterdam took long to open again after the building overlaps, the interiors, the trains and sheds, the canal
reflections and the dependency upgrade landed. Static site, headless Chrome on an M-series Mac shared with other builds
(load 12 to 37), nine fresh visits each, alternating the builds; median (range). "Sixth pass" is its commit (c5ef760),
"before" is main with the landmarks (8f45e83). A long task is one over 50 ms from navigation to the first live tick.

| Amsterdam, static site | First map | First live tick | Visits with a long task (longest) |
|---|---|---|---|
| Cold, sixth pass | 551 (461 to 872) | 1509 (1157 to 1847) | 2 of 9 (85) |
| Cold, before | 1100 (684 to 1427) | 1740 (1410 to 1974) | 6 of 9 (129) |
| Cold, after | 621 (510 to 780) | 1502 (1358 to 1677) | 1 of 9 (63) |
| Second visit, sixth pass | 549 (439 to 721) | 658 (547 to 882) | 9 of 9 (157) |
| Second visit, before | 747 (568 to 784) | 872 (660 to 904) | 9 of 9 (128) |
| Second visit, after | 519 (443 to 602) | 763 (736 to 944) | 1 of 9 (96) |

| Amsterdam, Vite dev server (two restarts each) | First map | First live tick | Longest task |
|---|---|---|---|
| Cold after `--force`, before | 1728, 1903 | 2536, 2238 | 102, 64 |
| Cold after `--force`, after | 1255, 1144 | 2233, 2025 | 87, 0 |
| Warm, before (six visits) | 913 to 1617 | 1670 to 2385 | 0 to 117 |
| Warm, after (six visits) | 705 to 1064 | 1488 to 1919 | 0 |

The dev server re-optimized no dependency during these loads; the upgrade (Vite 6.4.6, esbuild overrides) was not the
cause. `measure-loading.ts` printed nothing for `--only amsterdam`: it only knew three registry slugs. It now measures
any registry society and a Vite dev server with seeded projects (`<url> --only <slug>`).

What regressed, bisected over the merges with fresh builds of each: the building overlaps (8faa2c6) settle the map's
17,000 buildings as it decodes, about 100 ms more on the worker, done twice there and twice on the page (the preview and
the layout each decoded the map). That exposed a race on the worker: the page asks for the session as soon as the
layout layer is marked in, which for Amsterdam is the preview (it draws nothing until the worker's layout arrives), so
the compile request could win the decoded map, lay the world out inside the compile and hold the layout's parts back
until the whole compile was done (0.6 to 0.9 s). From the trains merge (7e5d376) on it lost every time (first map about
200 ms before the first live tick), and the trains, sheds, interiors and reflections added main-thread tasks of 60 to
100 ms. Each fix, read from CPU profiles laid over trace task lists (scratch scripts, not committed):

- The map decodes once per thread (callers share one decoding), and a compile lets the layouts asked for meanwhile go
  out first (`attachCompileWorker`); `session-compile.test.ts` asks for the session first and requires the layout back
  first.
- What settling changes (90 of 17,292 buildings) is worked out once and kept beside the map
  (the city's `settled.json`, written by the bake or `scripts/city-map-settle.ts`, held to the map by
  `city-map-settled.test.ts`); decoding applies it. Settling itself, where it still runs, pauses every 200
  buildings (a step of 1,500 took 40 to 50 ms).
- The homes' footprint grids (canal house, portiek, Amsterdam School) are worked out with the layout on the worker; the
  page adopting the layout built them all again in one task (42 ms).
- The scene's last mount step built the stop scenery's surface index, the backdrop and the train sheds together (about
  100 ms): each is a step of its own now, and the shed columns test only the tracks near their shed (`trackGap` scanned
  every rail of the map for every column, 20 ms).
- The night light (2193 by 1853 texels, four bytes each since the reflections) went up in one 16 MB upload in a paint
  (40 to 56 ms under a trace); it goes up a band of about 1 MB a frame, and the view draws on until it is in.
- The first frame planned the floors of whatever building stood mid-view, open or not, to count its floors; a building
  that is not opening counts none.
- A second visit's session comes from the worker's cache before the worker has sent the floors, and the first live
  frame planned and furnished every occupied floor in one task (100 to 160 ms, already so in the sixth pass). On a real
  map the first frame now waits for that preparation, hurried into tasks of 10 ms; the tick shows about 100 ms later
  than in the sixth pass, with no freeze.

`amsterdam-load-budget-browser.test.ts` guards it in the static site: the first map within 55 and the first live tick
within 110 runs of the reference workload (`workload-driver.ts`, shared with `app-shell-browser.test.ts`; measured 25 to
50 and 55 to 75 after, up to 67 for the map before), and no long task on a second visit.
`amsterdam-long-tasks-browser.test.ts` still covers the cold offline file through opening the Oude Kerk and a pan;
no profile of a load showed the landmarks' work in a long task. On this machine under load
it passes most runs; what it still catches, at 51 to 98 ms, are the boot (module evaluation, first render), a mount
step stretched by load and opening the place finder, all under 30 ms when the machine is quiet.

### Inert city maps in the offline file (eighth pass)

Adding real-city maps pushed `dist/offline.html` to about 22 MB with four cities on `main` (and 13.02 MB with two
cities) because Rollup inlined every city's `map.json` and `settled.json` into the main `noopolis-app` script and
again as escaped JSON inside the session compile worker blob. Every city added ~2 to 5 MB of script text to parse at
boot.

- `city-maps-browser.ts` now imports every city's `map.json` and `settled.json` as lazy URL assets on the static site
  and dev server, and reads them in `offline.html` from inert `<script type="application/json" id="noopolis-city-map-<id>">`
  elements written once per city by `scripts/vite-static.ts`.
- `session-compiler.ts` hands the raw inert JSON string to the worker once per city before its first layout or compile
  request (`city-map` message), so the worker parses it off the main thread without duplicating map bytes in the worker
  blob. `cityMapLoaded` stays false while `decodeSliced` is slicing the map into 8 ms tasks so no caller triggers
  synchronous decoding early.
- `drawIcons` and `paintIcon` in `ui/icons.ts` read `getComputedStyle` ahead of sizing each icon canvas so first
  render avoids interleaving style queries with DOM attribute writes.
- Result with all five cities registered (Amsterdam, Florence, Paris, Berlin, Tokyo): `dist/offline.html` drops from
  ~22 MB (four cities on `main`) to 15.65 MB (5.72 MB gzip) for five cities, while the parsed `noopolis-app` script
  stays flat at 5.64 MB regardless of how many cities are added (the five inert JSON city-map tags total 8.88 MiB and
  are decoded only when opened). Module evaluation in `offline.html` measures ~31 to 32 ms; `tokyo-long-tasks-browser.test.ts`
  (4.25 s, 0 long tasks), `amsterdam-long-tasks-browser.test.ts` (4.39 s, 0 long tasks), `tokyo-load-budget-browser.test.ts`
  (3.58 s), and `amsterdam-load-budget-browser.test.ts` (4.63 s) all pass when run alone.

### Directional sun lighting and view-fitted shadow maps (ninth pass)

Every city now draws directional sunlight from its real latitude, longitude, date and local time (`sun-position.ts`,
`city-lighting.ts`) with golden-hour warmth, cool shadow tint, blue-hour twilight, matched sky/haze grading, water sun
reflections, and building/body cast shadows (`sun-shadow-pass.ts`, `sun-chunks.ts`).

- **Shadow technique:** Because `AxisCamera` is orthographic (uniform world scale across the viewport), a single
  square, texel-snapped orthographic `DepthTexture` fitted tightly to the visible view gives uniform texel density at
  every zoom without per-tile rebaking as the sun moves, and casts shadows from close-up robots and vehicles
  (`across <= 320` world units). Quality tiers (`worlds/core/quality.ts`): `high` uses 2048x2048 with 4-tap
  rotated PCF plus close bodies, `medium` uses 1024x1024 single-tap buildings only, `low` disables the shadow pass.
  Screen-space normals (`cross(dFdx(pos), dFdy(pos))` in GLSL3) leave all vertex buffers and the `amsterdam-golden-*.test.ts`
  session/mesh digests unchanged.
- **Mount and frame-budget guardrails:** `sceneRenderer.use()` warms one shader program per yielded mount step and
  pre-allocates the shadow FBO in its own final step; `SunShadowPass` reuses persistent pooled caster meshes and skips
  detail furniture (`tile.level >= 3`); shadow map rendering defers by one animation frame (`uploading()`) on
  empty-backdrop frame 1 and on frames that upload new backdrop tiles so buffer uploads and depth rendering never land
  on the same task.
- **High-tier panning FPS** (headless Chrome on an M-series Mac, 1280 by 800, `?quality=high`, median of 3 runs):

| City (high tier, continuous pan) | Before (FPS, median / p95 ms) | After (FPS, median / p95 ms) | Delta |
|---|---|---|---|
| Amsterdam | 59.5 (16.7 / 16.8) | 59.0 (16.7 / 16.8) | -0.8% |
| Tokyo | 59.5 (16.7 / 16.8) | 59.5 (16.7 / 16.8) | 0.0% |

- **Loading and bundle size** (`measure-loading.ts static --runs 3` and `dist/offline.html`; before measured on a quiet
  host, after measured on the same M-series Mac shared with other builds at load 22):

| Static site / bundle | Before | After |
|---|---|---|
| Static JS payload | 5,318,832 B | 5,336,191 B (+17.4 KB) |
| `dist/offline.html` (raw / gzip) | 15,743.97 kB / 5,757.56 kB | 15,761.49 kB / 5,763.00 kB (+5.4 KB gzip) |
| Amsterdam (`world3d` / `live` / `longest` ms) | 631 / 1941 / 0 | 1218 / 2670 / 0 (load 22) |
| Tokyo (`world3d` / `live` / `longest` ms) | 825 / 1869 / 57 | 1543 / 2460 / 96 (load 22) |

- **Browser budget checks** (run alone, 3 runs each, host load 22 to 38): `amsterdam-load-budget-browser.test.ts`
  passes 3 of 3 (6.1 to 7.2 s, 0 long tasks on second visit) and `tokyo-load-budget-browser.test.ts` passes 3 of 3
  (5.3 to 8.4 s, 0 long tasks on second visit). CDP CPU profiles of `amsterdam-long-tasks-browser.test.ts` and
  `tokyo-long-tasks-browser.test.ts` record 0 samples in sun/shadow code and 0 long tasks during cutaway paint and
  the 20-step pan; the >50 ms spikes seen under shared load 22 to 38 come from pre-existing boot (`zod`), icon styling
  (`drawIcons`), `WebGLRenderer.setSize`, and building sign/block indexing.

### Starting from home (tenth pass)

The first frame was already fast. The full population could still be absent 100 seconds later. The same headless
Amsterdam click on the first parents of `ui/finetune` showed why. Before 8bd81aa3b the clock held at tick 10 and
the crowd appeared after 7.1 s. With that merge (d874564e3) the clock kept playing during edits and crowd startup.
The worker aimed for tick 12, missed it and aimed for 330. At 34240594c the targets were 12 and 428, at cc15c2d08
15 and 596, and at df9b9bae2 12 and 330. Under load it went from 21 to 998. Opening the engine counted as replay
time, so the estimate could predict a wait of minutes. Now the worker chooses its first target once open and
caps the predicted lead at twice the gap. It still replays every tick and the clock keeps playing.

The Buenos Aires merge cc15c2d08 (694b87ca5) also added 284 eager page URL imports per module graph on Vite.
An Amsterdam run requested 852 to 1,136 such modules across the page and workers, now zero. No Vite reload
followed the initial forced optimization. Keep model kits and page assets lazy, including their URL imports.
The two stories now reserve the place trail, an empty city omits the crowd stand-in and counts reserve two digits.

Before/after, milliseconds from clicking the pick or Create simulation (Berlin preset, Buenos Aires whole city).
Headless Chrome, fresh contexts, 1280 by 800. Vite restarted with `--force` and the source condition before
Amsterdam each pass. Dev shows medians of five passes, offline files one pass each on shared machines.
These are overlapping milestones. Map is the map or overview response, or the offline map message. Layout and
compile are the first worker replies for each. Engine is the warm worker starting after payload unpack. Mesh is
the engine mount, GLB the last initial kit decode starting, frame the first engine reply, live the first painted
tick, tiles the first view with none pending. Task is the longest observed task of at least 50 ms.

| Build | Scene | Map | Layout | Compile | Engine | Mesh | GLB | Frame | Live | Tiles | Task |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Mac dev | Amsterdam | 711/796 | 1415/1483 | 2095/2191 | 868/943 | 1599/1671 | n/a | 2257/2356 | 2307/2405 | 2624/2671 | 67/71 |
| Mac dev | Berlin | 27/28 | 690/694 | 1344/1343 | 223/198 | 919/922 | n/a | 1497/1493 | 1547/1543 | 2145/2097 | 0/0 |
| Mac dev | Buenos Aires | 19/28 | 386/378 | 455/427 | 225/210 | 490/481 | n/a | 512/479 | 528/508 | 1181/1198 | 0/0 |
| Mac dev | Café | 201/199 | 538/530 | 743/741 | 350/350 | 674/668 | 756/760 | 820/803 | 870/875 | 1163/1178 | 63/66 |
| Mac dev | Almagro | 151/173 | 465/507 | 566/625 | 331/343 | 563/623 | 661/677 | 704/755 | 832/837 | 1242/1311 | 64/67 |
| Mac file | Amsterdam | 484/348 | 1334/955 | 2359/1678 | 516/381 | 1587/1145 | n/a | 2589/1842 | 2651/1889 | 3080/2156 | 53/0 |
| Mac file | Berlin | 467/326 | 1310/991 | 2387/1927 | 500/358 | 1686/1290 | n/a | 2657/2124 | 2719/2179 | 3481/2698 | 58/50 |
| Mac file | Buenos Aires | 463/345 | 809/625 | 910/697 | 513/387 | 997/768 | n/a | 948/727 | 1018/788 | 2028/1564 | 60/0 |
| Mac file | Café | 539/404 | 916/678 | 1299/941 | 596/437 | 1206/848 | 1179/845 | 1429/1040 | 1598/1137 | 1854/1359 | 72/0 |
| Mac file | Almagro | 617/428 | 907/640 | 1068/805 | 654/464 | 1166/802 | 1160/798 | 1208/965 | 1550/1087 | 2221/1625 | 105/76 |
| 4090 file | Amsterdam | 651/680 | 1550/1515 | 2574/2451 | 689/717 | 1918/1816 | n/a | 2947/2758 | 3060/2868 | 3662/3401 | 73/60 |
| 4090 file | Berlin | 583/561 | 1368/1316 | 2376/2249 | 622/603 | 1750/1719 | n/a | 2625/2608 | 2692/2671 | 3532/3412 | 68/60 |
| 4090 file | Buenos Aires | 606/586 | 978/1029 | 1105/1166 | 671/650 | 1163/1237 | n/a | 1221/1239 | 1238/1270 | 2315/2341 | 58/0 |
| 4090 file | Café | 684/589 | 1082/898 | 1426/1210 | 727/625 | 1277/1095 | 1272/1091 | 1575/1327 | 1704/1473 | 1907/1793 | 63/73 |
| 4090 file | Almagro | 627/640 | 893/896 | 1055/1041 | 664/677 | 1052/1039 | 1047/1032 | 1284/1221 | 1437/1360 | 2027/1978 | 94/90 |

Amsterdam's full crowd took 8.9 s in dev and 12.9 s offline in separate Mac checks. Median frame interval
stayed 16.7 ms. No layout shift through the first full view, longest task 121 ms across the Mac checks.
On the 4090, before the final two-digit CSS adjustment, all three new serial checks passed. On df9b9bae2
Amsterdam missed the crowd deadline and the café and Almagro each shifted by 0.00358.
