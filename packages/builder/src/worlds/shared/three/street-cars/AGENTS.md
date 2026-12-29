# Shared Street Cars (`street-cars/`)

Distance-loaded 3-LOD PBR European street vehicles (`<id>-{near,mid,far}.glb`) shared across cities.
Each GLB uses `KHR_mesh_quantization` and `EXT_meshopt_compression`, with neutral semantic materials
(`car_paint`, `car_glass`, `car_tyre`, `car_rim`, `car_chrome`, `car_trim`, `car_interior`,
`car_headlight`, `car_taillight`, `car_plate_yellow`, `car_plate_blue`), blank yellow plates,
and neutral internal node/mesh names. Loaded on demand only in the Detailed look by `street-car-layer.ts`.
