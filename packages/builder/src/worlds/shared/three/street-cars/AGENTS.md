# Shared Street Cars (`street-cars/`)

Street vehicles with three distance levels (`<id>-{near,mid,far}.glb`) shared across cities.
Each GLB uses `KHR_mesh_quantization` and `EXT_meshopt_compression`, with neutral semantic materials
(`car_paint`, `car_glass`, `car_tyre`, `car_rim`, `car_chrome`, `car_trim`, `car_interior`,
`car_headlight`, `car_taillight`, `car_plate_yellow`, `car_plate_blue`), blank yellow plates,
and neutral internal node/mesh names. Loaded on demand only in the Detailed look by `street-car-layer.ts`.

Each car in `street-car-catalog.ts` also has a `<id>-close.glb` file with a cabin,
lamps behind lenses, brakes and see-through glass. It takes the near file's place within 15 m of the eye, eight cars at
most. The nearest four kinds share those eight places. Each file loads on demand and leaves memory after its last use. Its other materials are the rows of `street-car-close.ts`. A name may end in `@hand`
(mirrored for a driver on the right) or `@shift` (moved across, not mirrored: dials and pedals). `COLOR_0` is no colour:
rgb is the side its light comes from, alpha the root of how much of it arrives. The files are never edited by hand:

```sh
node scripts/street-car-glb.ts open src/worlds/shared/three/street-cars/<id>-near.glb open.json
blender -b --factory-startup --python-exit-code 1 --python blender/build_cars.py -- --car=<id> --body=open.json --out=raw.json
node scripts/street-car-glb.ts close raw.json src/worlds/shared/three/street-cars/<id>-close.glb
```

Measures are in `blender/car_specs.py` and `blender/car_fleet.py`. The build stops when a part cuts into another that does not hold it (`car_fit.py`).
