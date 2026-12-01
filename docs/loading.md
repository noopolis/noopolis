# Loading

The builder paints its full chrome first and brings the world in behind it, layer by layer. Nothing heavy
sits in front of the shell, and no full-screen loading state exists.

## Layers

1. **Chrome.** Every page's HTML carries its static shell (`src/app/shell-skeleton.ts`): top bar, rail or
   sidebar, work area, world stage and dock, with skeleton blocks shaped like the content. It paints with
   JavaScript off; the app then renders over it with the same class names.
2. **Workspace and project.** Read from storage (or the folder, under `pnpm start`) into the app.
3. **Layout.** The world pane draws the typed layout (ground and building boxes, through the skin's own
   camera) on a 2D canvas while three.js loads (`data-world-layer="layout"`).
4. **Meshes, signs and fonts.** The world engines and three.js arrive in their own chunk and mount
   (`data-world-layer="meshes"`).
5. **Agents and vehicles.** Drawn from the first observed live frame (`data-live-tick`).
6. **Simulation.** The session input compiles after the world is in; the Simfile and Spawnfile engines
   download meanwhile and a worker starts reading them.

The dock's loading line shows the first unfinished layer and how many started layers are done.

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

Headless Chrome on an M-series Mac, 1280 by 800, medians of 3 to 5 runs, milliseconds
(`node --conditions=noopolis-source packages/builder/scripts/measure-loading.ts static|offline|<url>`).
"World" is the first WebGL draw; "live" is the first observed frame.

| Static site | First paint | Chrome | World | Live | Home JS |
|---|---|---|---|---|---|
| Home, before | 192 | 166 | | | 2.85 MB |
| Home, after | 32 | 16 | | | 1.48 MB |
| Canal Metropolis, before | 1300 | 1271 | 1239 | 1633 | |
| Canal Metropolis, after | 32 | 17 | 305 (layout 160) | 1456 | |
| G20 world, before | 324 | 274 | 234 | 452 | |
| G20 world, after | 32 | 16 | 159 | 317 | |

| Slower conditions, Canal Metropolis | First paint | World | Live |
|---|---|---|---|
| 10 Mbit/s, before | 3792 | 3678 | 4052 |
| 10 Mbit/s, after | 340 | 2448 (layout 1563) | 3742 |
| 4x CPU, before | 5548 | 5361 | 6030 |
| 4x CPU, after | 88 | 1244 (layout 676) | 5375 |
| Offline file, before | 1712 | 1632 | 2119 |
| Offline file, after | 44 | 301 | 1453 |
| `pnpm start` folder, before | 292 ("Opening workspace") | 4280 | 4694 |
| `pnpm start` folder, after | 48 (shell) | 2345 | 3543 |

The live session input still compiles on the main thread (about 0.8 s for Canal Metropolis); moving it to a
worker is the next step.
