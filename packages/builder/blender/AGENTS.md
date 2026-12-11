# Authored models (Blender)

The authored animal bodies (cats, eleven dog breeds and the horse) and the interior kit (kitchens, bathrooms, beds,
sofas, desks, cafe tables, stair parts and each city's own pieces). Each is built headless from these scripts, so every
model can be rebuilt; nothing here is edited by hand in Blender.

## Bodies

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

## Interior and street kits

```sh
blender -b --factory-startup --python blender/build_interiors.py -- [--out=<dir>]
```

Run it from `packages/builder`. It writes `src/worlds/shared/three/interiors/near.glb` and `far.glb` and each
fixture's sheet (size, wall, contacts, hinge, moving parts) with the part colours in
`src/worlds/shared/layout/interior-kit.json`. The street kit has its own `street-near.glb`, `street-far.glb` and
`street-kit.json` in the same folders. Commit the generated files with each script change.

| File | Holds |
|---|---|
| `kit_mesh.py` | The shapes (bevelled boxes, panels, tubes, lathes, handles), each face tagged with its part. |
| `kit_wet.py` | Kitchen and bathroom fixtures in real metres, with their sheets. |
| `kit_rooms.py` | Living room, bedroom, office, cafe and stair pieces, the Berlin tiled stove and the Buenos Aires water heater. |
| `kit_detail.py` | Soft furnishings, wood grain, lights, pictures, teaching and newsroom pieces. |
| `kit_sofa.py` | Subdivided upholstery, welt cords and turned legs. Seat heights vary. The back keeps its height above the seat. |
| `kit_devices.py` | TV stand, console, controller and phone. The TV and phone take RGBA image data through `placeFixture`'s `image` option. |
| `kit_trade.py` | Shop and bakery fittings, coffee equipment and counters. |
| `kit_coffee.py` | Two espresso groups, portafilters, pressure gauges, steam wands, drip tray, cup warmer and grinder. |
| `kit_street.py` | City variants, street furniture, railings, stops and kiosks. |
| `build_interiors.py` | The entry: near and far models within their triangle budgets, baked ambient occlusion, the sheets. |

Rules:

- The frame is fixed: metres, y up, feet at 0, footprint centred on x and z, back against the wall at -z, front
  toward +z. Layout code (`interior-kit.ts`) places every fixture by this frame and its sheet's contacts.
- A piece that moves (a fridge door, a glowing hob, a tap's water) is its own fixture whose sheet says `moving`.
  Layout draws it twice, at rest under `<id>/off` and in use under `<id>/on` (`kit-furnish.ts`), and the view shows
  one by who stands at the fixture's `use` contact (`kit-use.ts`).
- Keep a far model under 180 triangles and a near model under 2600 (`BUDGET`).
- Sofa contacts use a 47 cm seat from the backrest to the front edge. The sitter's origin sits 24 cm from the backrest.
- A display sheet gives width, height and glass depth in metres. The screen contact centers the image.
  Supply a static RGBA image at placement. The display samples up to 32 pixels along its longest edge.
