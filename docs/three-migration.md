# Moving the world engines to three.js

The hierarchy engine was the pilot, the building engine (building, summit and
mind skins) followed, and the street engine (city, metropolis and Roman Empire
skins) finished the move. All three draw through three.js (pinned at 0.187.0);
no `canvas2d/` folder and no JavaScript is left in the builder source.

## The pattern

```
engines/<id>/
  index.ts   the WorldEngine: mount() builds the view, thumbnail() draws a still
  layout/    pure geometry and solids: no vertex buffers, no DOM, no three.js
  three/     DOM-free meshes and frame maths, and the three.js renderer
  view/      the DOM side: node buttons, labels, input, live overlay, thumbnail
shared/layout/  cameras (scene-camera.ts frames cityCamera), city and building layout, city solids,
                interior furnishing, live anchors, walking, weather
shared/three/   cityMesh buffers, building and cutaway meshes, signs, robots, traffic, the scene renderer,
                orbit and axis cameras, surface
shared/view/    the scene painter, picking, software painter, live layer, orbit input, floor navigation
```

- **One projection.** `OrbitCamera` loads a projection matrix built from the
  model's `projectOrbit`, and `AxisCamera` one built from the axis view
  `sceneCamera` frames, so the GPU, picking and labels land on the same
  pixel. Unit tests check both against their projections.
- **A pure frame.** `three/orbit-frame.ts` turns pose, scene and layout into
  screen boxes, lines and shadows with no DOM or GPU. Picking, labels, the live
  overlay and the thumbnail read it; the renderer only draws it.
- **Real depth.** Models are meshes with a depth buffer instead of faces sorted
  by average depth, so overlaps are now correct where the 2D painter guessed.
- **Screen strokes.** Wide or dashed lines and ellipses are one batched
  pixel-space mesh, drawn before the models.
- **The DOM stays.** Buttons, captions, portraits and the live sprite canvas
  are unchanged, so browser tests keep their selectors.
- **No WebGL, no crash.** `createSurface` returns null; only the DOM draws.

## Guardrails

- dependency-cruiser: `three-inside-worlds` (only `three/` folders import
  three.js), `three-below-view` (`three/` never imports `view/` or the layers
  above `worlds/`), `layout-is-pure` (no `three/`, `view/`, three.js or DOM
  modules) and `session-reads-layout` (nothing `simulation/` or the CLI
  reaches is in `three/`, `view/`, the host, the manifest or three.js).
- Tests: `simulation/live/live-graph.test.ts` bundles the live session and its
  engine worker, and `packages/noopolis/scripts/cli-graph.test.ts` the CLI;
  both fail if a `three/` or `view/` module or the `three` package is in the
  graph.
- ESLint: no JavaScript in the builder source, no raw HTML writes, no
  `@ts-nocheck`, and no casts through `unknown` outside street and shared
  world tests.
- World contract: a view may report `memory()`; after `dispose()` its GPU
  geometries and textures must be zero. A renderer that skips disposal fails.

## How the street and building engines draw

- `shared/view/scene-painter.ts` turns a scene (the base model, cutaway layers
  at opacities, hidden figures, moving and seated robots, district titles,
  weather) into a typed `SceneFrame`; `shared/three/scene-renderer.ts` only
  uploads and draws it, in the frame's order. Both engines use the same pair.
- One `RawShaderMaterial` program (the city shader in
  `shared/three/shader-chunks.ts`) serves models, instanced robots and
  weather; materials differ in uniforms and GPU state.
  `sortObjects` is off and every material is opaque to three.js, blending
  through `CustomBlending`, so the draw order is exactly the old painter's.
- A fading floor cover draws a depth pass, then blends once at equal depth.
- `VertexRanges` draws parts of one vertex buffer as separate geometries and
  disposes them together; robot instances get one geometry per shape and draw.
- A street district title is cast once in its own frame; the frame carries its
  local-to-world matrix and the renderer places it with `modelMatrix`, so the
  letters keep the same depth range as the city. The hovered district's wash
  blends over the ground before its line and the titles draw solid.
- A model no frame drew for 30 frames gives its buffers back; a hover or a
  cutaway that toggles a model does not upload it again each time.
- Without WebGL the view falls back to the shared software painter on a 2D
  canvas, so both engines still draw on machines with no GPU.
- Picking (`shared/view/scene-picking.ts`) reads the interpolated depth of the
  visible triangle through the same axis camera, in both painters.

## Checklist for a new engine

1. Draw into `three/` as a pure frame plus a renderer. Reuse `shared/three`;
   move code there only when a second engine needs it.
2. Keep `layout/` free of meshes, DOM and three.js.
3. Keep the controller in `view/` as typed TypeScript; build DOM nodes, never
   `innerHTML`.
4. Expose `memory` from the view so the contract checks disposal.
5. Run its contract test, its browser tests and its golden render. If parity
   is impossible, regenerate only that baseline and look at it side by side.
6. Measure bundle size and frame time against the parent commit.

## Measured cost (hierarchy pilot)

| | before (canvas2d) | after (three.js) |
|---|---|---|
| App bundle, gzip | 1,036,276 B | 1,168,303 B (+132 KB, +12.7%) |
| `offline.html`, gzip | 1,459,669 B | 1,592,049 B (+132 KB) |
| Draw of the snapshot scene, headless Chrome, M5 Pro | 0.30 ms | 0.32 ms |
| Drawing code | 538 lines of JS | 337 in `three/`, 221 in `shared/three` (TS) |

- The bundle cost is three.js itself, paid once; later engines add their own code.
- The darwin golden render changed in 0.25% of pixels (limit 0.1%), all at
  model edges and overlaps where depth is now correct. The linux baseline still
  needs regenerating on CI.
- CI risk: Linux headless Chrome must offer WebGL (SwiftShader). Without it the
  hierarchy draws no models and its golden render fails.

## Measured cost (building engine)

| | before (WebGL 1 painter) | after (three.js) |
|---|---|---|
| App bundle, gzip -9 | 1,168,361 B | 1,173,788 B (+5.4 KB, +0.5%) |
| `offline.html`, gzip -9 | 1,592,100 B | 1,598,360 B (+6.3 KB) |
| Draw of the snapshot scene (median, headless Chrome, M5 Pro): building, summit, mind | 0.8 to 0.9, 0.8 to 0.9, 0.7 to 0.9 ms | 0.7 to 0.9, 0.9, 0.5 to 0.8 ms |
| Drawing code | 785 lines of JS in `canvas2d/` | 539 in `three/`, 1,100 in `view/` (typed, DOM built without `innerHTML`), 189 shared |

- Branch total: 2,269 lines added, 1,252 removed; the three building tests
  moved to TypeScript.
- The building, summit and mind golden renders differ from their baselines in
  0.004% of pixels (the compass icon only): no baseline changed. The old
  painter already used a depth buffer, so there were no painter-order
  artifacts to fix.
- The contract kit now checks the building engine's GPU memory after dispose.

## Measured cost (street engine)

| | before (WebGL 1 painter) | after (three.js) |
|---|---|---|
| App bundle, gzip -9 | 1,173,788 B | 1,176,839 B (+3.1 KB, +0.3%) |
| `offline.html`, gzip -9 | 1,598,360 B | 1,601,391 B (+3.0 KB) |
| Draw of the snapshot scene with one live frame, 1024 by 700, up to GPU completion (median of three runs, headless Chrome, M5 Pro): city, metropolis, Roman Empire | 0.56, 0.60, 0.50 ms | 0.51, 0.54, 0.52 ms |
| The same, CPU side only | 0.05, 0.04, 0.02 ms | 0.07, 0.07, 0.03 ms |

- The WebGL 1 `cityPainter`, its weather and instanced traffic uploads (about
  410 lines of JavaScript) are gone; the shared scene renderer gained district
  titles and washes (about 60 lines).
- The street port also typed every remaining world file: the last 160
  JavaScript files became strict TypeScript, scene builders and meshes moved
  to `three/`, the DOM side to `view/`, and raw HTML writes became DOM nodes. Branch total in
  `packages/builder/src`: 13,706 lines added, 9,551 removed (types, split
  files and the DOM builders account for the growth).
- The city, metropolis and Roman Empire golden renders match their darwin
  baselines within tolerance, so no baseline changed: the WebGL 1 painter
  already drew with a depth buffer. The linux baselines were not touched.
- CI risk: Linux headless Chrome must offer WebGL 2 (SwiftShader) for all
  three engines now; without it the views fall back to the software painter
  and the golden renders fail.

## Street layout apart from its meshes

The street scene builders, router, pedestrian navigation, transit furniture
and interior furnishing moved from `three/` to `layout/`. They build a scene
as solids (`shared/layout/city-solids.ts`): polygons with colour, owner and
figure, grouped by owner, and a running vertex count for shell spans, but no
vertex buffers. The session needs the solids, not just footprints: stop
shelters, waiting bays, lamps and visitor spaces sample the height of every
surface (benches, trees, awnings, walls) to find clear standing room.

- **Buffers in three/.** `asMesh` (`shared/three/city-mesh.ts`) gives solids
  their six-float vertex buffer and figure spans, converting faces as they
  are appended, so a scene keeps its identity, owners and shell spans.
- **Names through a dressing.** Roof, park and station names need the
  browser's fonts, so the layout calls a `StreetDressing` where a name
  belongs; `three/street-drawing.ts` supplies the lettering and builds the
  view's scenes. Faces stay in the same order, so shell spans, sign face runs
  and the drawn mesh are unchanged. The session builds without names: with
  them removed, every registry entry's session output was byte-identical.
- **Same output.** Exported projects and Simfile output of all 30 registry
  entries are byte-identical before and after; golden renders match without
  baseline changes.

| Live session in Node (median of 7 fresh processes, M5 Pro) | before | after |
|---|---|---|
| 200-agent city grid: time | 326 ms | 261 ms (-20%) |
| 200-agent city grid: heap growth / RSS growth | 126 MB / 100 MB | 81 MB / 50 MB |
| 200-agent metropolis grid: time | 817 ms | 811 ms |
| 200-agent metropolis grid: heap growth / RSS growth | 248 MB / 223 MB | 176 MB / 157 MB |
| CLI bundle (`packages/noopolis/dist`), raw / gzip -9 | 1,190,815 / 630,890 B | 1,126,446 / 598,859 B |

- Time is `liveSessionFiles` alone, measured inside `compileProject`. The
  200-agent metropolis spends most of it writing YAML and routing, so the saved
  vertex buffers barely move its time; memory falls in both.

## What remains

- A few typed boundaries still adapt narrower layout types locally (the
  platform crowd's router, the vehicle panel, the live session's street
  reader in `simulation/live/live-streets.ts`); street and shared world tests
  may cast exported world fixtures through `unknown`.
