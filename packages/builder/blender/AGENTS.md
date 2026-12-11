# Authored models (Blender)

The authored bodies (robots, birds, cats, eleven dog breeds and the horse) and the interior kit (kitchens, bathrooms, beds,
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
| `quadrupeds.py` | Measurements in metres fitted to the walk frame. |
| `canine.py`, `coat_detail.py` | Dog and cat proportions, limbs, toes, heads and tails. |
| `equine.py` | The horse's topline, joint profiles, pasterns, hooves and locks. |
| `body_mesh.py` | Quad loops, limb openings, subdivision for close views and decimation for crowds. |
| `build_bodies.py` | Poses, budgets and four coat fields (shade, stripes or spots, patches, underside). |
| `body_glb.py` | The GLB writer: quantised positions, four 8-bit fields, a part number per vertex, 16-bit indices. |

Rules:

- The frame is fixed: feet at 0, ahead along +x, front legs at x > 0, hind legs at x < 0, body over x in
  [-0.42, 0.42]. The walk and idle shaders bend the model by these regions, so keep every animal in them.
- `look-pets.ts` `authoredSizes` repeats each animal's scale and leg height so looks can size an animal before its
  file loads. `body-models.test.ts` fails when the table and the build differ: copy the printed values across.
- Keep a far model under 420 faces and the near model detailed; `body-models.test.ts` checks both.

## People

Run `blender -b --factory-startup --python-exit-code 1 --python blender/build_people.py` from `packages/builder`.
Commit both `people-mid.glb` and `people-near.glb` with the scripts. A body faces +X with Y up, Z to its right.
`people_tailoring.py` refines the close surfaces, sculpts muscle and fabric and bakes the shade fields.
`people_mesh.py` binds the parts to the armature. The joint table in extras uses the order of `body-skeleton.ts`,
starting at 1. COLOR_0 holds shade, two joint numbers in bytes and the weight of the second joint. The renderer
fits the parts to the build and seat before instancing them. The head frame carries hats, hair and expressions.
The renderer adds a jaw under the head after the last exported joint. It weights the lower lip and chin at fit time.
The close kit uses lossless EXT_meshopt_compression via scripts/pack-people.mjs. Run pnpm install before rebuilding.
Close meshes use the right edge of atlas tile 0 for grain. Negative surface W selects skin, hair, cloth, eyes or lips in person-surface.ts.
`look-portrait.ts` samples the close head surface to fit the eyelids, eyes, brows and lips. After changing the head,
check both open and closed eyes in `people-motion.test.ts`. The plain crowd model needs no download.

## Machines and birds

From `packages/builder`:

```sh
blender -b --factory-startup --python-exit-code 1 --python blender/build_creatures.py
```

Commit all six GLBs. Each family loads its own `-far.glb` and a separate close file through `#body-models`.
The shared frame faces +X with +Y up. The part names in `creature_mesh.py` are pigment values, `enamel` for
instance paint, or a hex colour prefixed by `!` for a lamp. Keep inward winding for baked light.

- `machines.py`: chassis, legs, arms, helmet, ear modules and sensor panels. The seeded display lights and aerial
  stay on the head. Preserve the contacts from `robot-measures.ts` and the elbow and hand locations.
- `automata.py`: the ten specialist machines in their own gait frames. Only the bipeds and robot dog need folded
  models. The barista is fixed to a counter, with arm joints in the frame of `barista-gait.ts`.
- `plumage.py`: one mesh per flock pose, in metres relative to the flock point. A standing or resting bird can
  also be worn as a body look. Keep each distant bird under 200 triangles.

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

## City trees

From the builder folder, run `blender -b --factory-startup --python-exit-code 1 -P blender/build_trees.py`.
Append `-- elm linden` to build just those species. Commit the script and its GLBs together.
Each kind has three seeded scaffold arrangements with a flared base, bark, fine twigs and
three groups of leaf sprays. The tree shader fits them to the planted width, fork and height.
Keep near models below 2,800 triangles. Mid and far stand-ins need no file.

## Vehicles

Run from `packages/builder` with the workspace dependencies installed and Node on PATH:

```sh
blender -b --factory-startup --python-exit-code 1 --python blender/build_vehicles.py
```

For a pilot, append `-- --only=gvb-15g,sedan --out=/tmp/fleet-pilot`. Commit the generated pairs in
`src/worlds/shared/three/vehicles` with the scripts. The build reads the city's existing vehicle sizes, train sets
and bike saddles through Node. Models are in metres with +X forward, +Y up, +Z right, y=0 at the street, rail head
or waterline. The renderer converts to model units once. A train's car origin is the centre between its couplers.

- `fleet_mesh.py` triangulates Blender meshes. Each part name pairs its paint role with an atlas cell. The four
  normalized COLOR_0 fields carry local UV, roughness and metalness. Paint comes from the part or live palette.
- `fleet_street.py` builds cars, bikes and boats. `fleet_transit.py` builds cabs, intermediate cars, sliding leaves
  and pantographs. The near files carry seat contacts and wheel axes in extras. Distant wheels stay in the model.
- `fleet_heritage.py` builds carts, wagons and the hull kit. The kit is small JSON because a map tile bakes its
  triangles along the exact houseboat perimeter before the tile uploads. The map still owns the cabin and cutaway.
- `vehicle-assets.test.ts` reads the generated files. `street-transit-consists.test.ts` checks the real door,
  passenger and consist paths. See the builder guide for the shared instanced material contract.
