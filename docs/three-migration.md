# Moving a world engine to three.js

The hierarchy engine was the pilot; the building engine (building, summit and
mind skins) followed. Both draw through three.js (pinned at 0.187.0) and have
no `canvas2d/` folder. Street follows the same steps.

## The pattern

```
engines/<id>/
  index.ts   the WorldEngine: mount() builds the view, thumbnail() draws a still
  layout/    pure geometry, strict TypeScript, unchanged by the move
  three/     the renderer: DOM-free frame maths, meshes, one renderer object
  view/      the DOM side: node buttons, labels, input, live overlay, thumbnail
shared/three/  orbit and axis cameras, WebGL surface, screen strokes, shader chunks
shared/layout/scene-camera.ts  the typed axis camera framing (cityCamera) both street and building use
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

- dependency-cruiser: `three-not-canvas2d`, `three-inside-worlds` (only
  `three/` folders import three.js); `layout-is-pure` also bans `three/`.
- ESLint: no casts through `unknown` in `three/` folders and the hierarchy engine.
- World contract: a view may report `memory()`; after `dispose()` its GPU
  geometries and textures must be zero. A renderer that skips disposal fails.

## How the building engine draws

- `view/scene-painter.ts` turns a floor cut (models at opacities, hidden
  figures, moving and seated robots, weather) into a typed `BuildingFrame`;
  `three/building-renderer.ts` only uploads and draws it, in the frame's order.
- One `RawShaderMaterial` program (the city shader, shared as
  `shared/three/shader-chunks.ts` with the street painter) serves models,
  instanced robots and weather; materials differ in uniforms and GPU state.
  `sortObjects` is off and every material is opaque to three.js, blending
  through `CustomBlending`, so the draw order is exactly the old painter's.
- A fading floor cover draws a depth pass, then blends once at equal depth.
- `VertexRanges` draws parts of one vertex buffer as separate geometries and
  disposes them together; robot instances get one geometry per shape and draw.
- Without WebGL the view falls back to the shared software painter on a 2D
  canvas, so the building still draws on machines with no GPU.

## Checklist for the next engine

1. Port the drawing into `three/` as a pure frame plus a renderer. Reuse
   `shared/three`; move code there only when a second engine needs it.
2. Keep `layout/` as it is unless a bug forces a change.
3. Move the controller into `view/` as typed TypeScript; build DOM nodes,
   never `innerHTML`.
4. Expose `memory` from the view so the contract checks disposal.
5. Delete the engine's `canvas2d/` and its lines in both ratchets; move tests
   that only cover layout beside `layout/`.
6. Run its contract test, its browser tests and its golden render. If parity
   is impossible, regenerate only that baseline and look at it side by side.
7. Measure bundle size and frame time against the parent commit.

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

## What the street port should know

- The street engine still draws with the WebGL 1 `cityPainter`; it already
  shares the shader chunks and `sceneCamera` with the building renderer, so the
  same `BuildingFrame` shape (models with spans and opacities, body batches,
  weather) covers its streets, interiors and traffic. Move the renderer to
  `shared/three/` when street adopts it; it is in the building engine now
  because only one engine uses it.
- Still shared with street and left in `shared/canvas2d/`: the scene builders
  (`cityMesh`, `buildingMesh`, robots, interiors), `robotBodyFrame`, the
  weather streams and their sort, picking (`placeAt`), orbit input, camera
  flight, floor navigation, wall outlines (SVG) and the software painter.
  They are engine-neutral but untyped JavaScript; the building view names the
  shapes it reads in `view/scene-types.ts`.
- Test hooks that patch `WebGLRenderingContext.prototype` must patch
  `WebGL2RenderingContext.prototype` too, and must track the GL uniform value
  rather than its transitions: three.js skips uploads of unchanged uniforms
  across frames (`building-walk.test.ts` shows how).
- Not ported: district titles and highlights. The building never draws
  them, so the renderer has no path for them yet.

## Estimate for the rest

- **Street** (city, metropolis, Roman Empire): 4,463 lines plus about 3,560
  shared (city painter, WebGL atmosphere, signs, weather, traffic), about
  fifteen pilots. Its scene models must first split into layout and dressing
  (`contract/services.ts`). About 2 to 3 weeks, in slices.
