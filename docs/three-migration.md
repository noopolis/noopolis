# Moving a world engine to three.js

The hierarchy engine was the pilot. It draws through three.js (pinned at
0.187.0); its `canvas2d/` folder is gone. Street and building follow the same
steps, one engine per pull request.

## The pattern

```
engines/<id>/
  index.ts   the WorldEngine: mount() builds the view, thumbnail() draws a still
  layout/    pure geometry, strict TypeScript, unchanged by the move
  three/     the renderer: DOM-free frame maths, meshes, one renderer object
  view/      the DOM side: node buttons, labels, input, live overlay, thumbnail
shared/three/  orbit camera, WebGL surface, screen strokes (used by every engine)
```

- **One projection.** `OrbitCamera` loads a projection matrix built from the
  model's `projectOrbit`, so the GPU, picking and labels land on the same
  pixel. A unit test checks it against `projectOrbit` in perspective and
  isometric views.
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

## Estimate for the rest

- **Building** (building, summit, mind): 771 lines in its `canvas2d/` plus
  about 2,550 shared (robots, building mesh, floors, interiors), about six
  pilots. Robots need meshes or sprite textures. About 3 to 5 days.
- **Street** (city, metropolis, Roman Empire): 4,463 lines plus about 3,560
  shared (city painter, WebGL atmosphere, signs, weather, traffic), about
  fifteen pilots. Its scene models must first split into layout and dressing
  (`contract/services.ts`). About 2 to 3 weeks, in slices.
