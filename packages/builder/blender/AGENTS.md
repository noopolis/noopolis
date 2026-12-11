# Body models (Blender)

The authored animal bodies: cats, eleven dog breeds and the horse. Each is built headless from these scripts, so every
model can be rebuilt; nothing here is edited by hand in Blender.

```sh
blender -b --factory-startup --python blender/build_bodies.py -- [--only=cat,husky] [--out=<dir>]
```

Run it from `packages/builder`. It writes `src/worlds/shared/three/bodies/<animal>.glb` (each pose close up) and
`far.glb` (every animal's far models and its sizes) in about 20 seconds. Commit the GLBs with the script change.

| File | Holds |
|---|---|
| `quadrupeds.py` | Each species in real metres (withers, length, legs, chest, head, ears, tail, coat) fitted to the trot frame of `body-gait.ts`, and its lumps per pose. |
| `body_mesh.py` | Lumps melted into one skin (metaballs), decimation to a triangle budget, ears, eyes and rings, inward winding. |
| `build_bodies.py` | The entry: poses, budgets, ears, eyes, collar and the per-vertex fields (shade, stripes or spots, patches, underside). |
| `body_glb.py` | The GLB writer: quantised positions, four 8-bit fields, a part number per vertex, 16-bit indices. |

Rules:

- The frame is fixed: feet at 0, ahead along +x, front legs at x > 0, hind legs at x < 0, body over x in
  [-0.42, 0.42]. The walk and idle shaders bend the model by these regions, so keep every animal in them.
- `look-pets.ts` `authoredSizes` repeats each animal's scale and leg height so looks can size an animal before its
  file loads. `body-models.test.ts` fails when the table and the build differ: copy the printed values across.
- Keep a far model under 420 faces and the near model detailed; `body-models.test.ts` checks both.
