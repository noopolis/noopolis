# Shared street cars

The Detailed look loads `<id>-far.glb`, `<id>-mid.glb` and `<id>-near.glb` by distance.
Each file uses neutral part names, blank plates and the same dimensions in metres.
The origin is on the road below the centre of the car. Positive x points left and positive z points forward.
Keep materials, body tags and neutral names covered by the street car tests.

Each `<id>-close.glb` adds a cabin, lamps behind lenses, brakes and clear windows.
It takes the place of the near file within 15 m of the eye. Eight cars can show four close kinds at once.
The loader keeps only URLs in the module cache. Releasing a kind also releases its instance and geometry buffers.
All distance files use `KHR_mesh_quantization` and `EXT_meshopt_compression`.

The part tables live in `street-car-paint.ts` and `street-car-close.ts`.
Names ending in `@hand` mirror for a driver on the right. Parts ending in `@shift` move across and keep their order.
For example, the pedals and dials keep the same layout. In a close file the RGB channels of `COLOR_0` store
the light direction. Alpha stores the square root of the visible share.
Door and tailgate seams are 4 mm wide. Their stored direction points across the gap. The paint darkens in the gap and fades to the panel colour at a distance.

## Rebuild

Run from the builder package in a shell with the build dependencies installed.
Set the id to any body in `blender/car_sections.py` to rebuild all four levels.
For earlier cars, keep the original three distance files and rebuild only the close level.
The build checks contacts in `car_fit.py` before it bakes the lighting.

```sh
set -eu
id=saloon-mid
out=src/worlds/shared/three/street-cars
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
if grep -q "\"$id\"" blender/car_sections.py; then
  blender -b --factory-startup --python-exit-code 1 --python blender/build_car_panels.py -- --car="$id" --out="$scratch"
  for level in far mid near; do
    node scripts/street-car-glb.ts distance "$scratch/$id-$level.json" "$out/$id-$level.glb"
  done
fi
node scripts/street-car-glb.ts open "$out/$id-near.glb" "$scratch/open.json"
blender -b --factory-startup --python-exit-code 1 --python blender/build_cars.py -- --car="$id" --body="$scratch/open.json" --out="$scratch/raw.json"
node scripts/street-car-glb.ts close "$scratch/raw.json" "$out/$id-close.glb"
```
Measures are in `blender/car_specs.py`. The build stops when a part cuts into another that does not hold it (`car_fit.py`).

A crash (`layout/car-crash.ts`) takes cars, posts, walls and a seed and gives each car's track, its dents and what broke, the
same every time. A placement with a `wreck` is drawn bent by `street-car-crash.ts`, which loads with the first one; give it
the wreck with share 0 a moment before the blow, so that it is ready. `layout/car-crash-scene.ts` has what stands around:
the pose at any moment, the throw of the riders, the pieces and stains on the road, the cars that wait behind and where
people may stand. `layout/car-panels.ts` says how the sheets fold: each panel stays flat between straight creases and parts
from its neighbour at the seam. New dents go there, not into the drawing.
