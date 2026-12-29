# Doral nature assets (Blender)

Procedural and photo-scanned nature parts for Trump National Doral, Miami:
palms, hedges, flowers, low plants, entrance paving and kerbs, Bermuda lawn,
December Miami HDR sky and horizon, golf course, lakes, stone bridge and roads.

All scripts run headless with Blender (`blender -b --factory-startup --python ...`).
Downloaded photo-scanned PBR maps and botanical meshes stay in an external cache
directory passed via `--assets`. Exported GLB parts and comparison sheets go to
an external output directory passed via `--out`.

| File | Role |
|---|---|
| `fetch_assets.py` | Downloads CC0 PBR maps, HDRIs and plant meshes from Poly Haven and ambientCG. |
| `doral_common.py` | Shared Blender Cycles Metal setup, PBR material builders, GLB export and sheet writer. |
| `palm_textures.py` | Photo-blended bark, crownshaft and leaflet PBR texture maps. |
| `palm_materials.py` | Cycles frond curtain baking and translucent palm materials. |
| `palm_geometry.py` | 3D Cuban royal, Canary Island date and coconut palm geometry (near/mid/far LODs). |
| `build_palms.py` | Entry script that builds, exports and renders all palm species and LODs. |
| `foliage_parts.py` | Botanical leaf, SunPatiens blossom and roundabout flowerbed builders. |
| `garden_pots.py` | Bromeliad rosettes, two-tier hedges, classical urn planters and Ficus trees. |
| `build_foliage.py` | Dense tropical entrance gardens, hedges, urns, flowerbed and wall plants. |
| `paving_materials.py` | Photo-scanned resort stone paver, travertine, kerb and cast-iron drain materials. |
| `build_paving.py` | Main entrance motor court pavers, East drive, West apron, kerbs and drains. |
| `lawn_textures.py` | Bakes seamless 1K Bermuda lawn PBR with mowing bands, dry spots and soil specs. |
| `sky_horizon.py` | Flat 360-degree Miami horizon with tropical treeline, palms, villas and NE Doral. |
| `build_lawn_sky.py` | Bermuda grass tufts, undulating mowing lawn, mulch rings and Dec 14 sky. |
| `course_geometry.py` | Coral-stone lagoon bridge, undulating golf bunker/cart path and street kit. |
| `build_course_water.py` | Golf course, reflective lagoon water, bridge and evening dusk light renders. |
| `render_entrance_nature.py` | Composes exported entrance nature GLBs into the shared hero camera. |
| `build_welcome_spot.py` | Builds Welcome Spot carpet, floral bed, stepped box hedges and 88mm Cycles join. |
| `build_hall_outside.py` | Outside of the plenary hall: foyer, terrace, tile roof and arrival canopy, with the parts of the lodges. |
| `build_arrival_details.py` | Arrival road, kerbs, lawn, hedge, coral hall and pro-shop at the solved camera of the drive photo. |
| `bake_arrival_lightmap.py` | Bakes the day and lamp light of the arrival parts and porch into lightmaps and vertex colours. |
| `arrival_photo_palms.py` | Trunks of the drive photo from its solved camera, the bark picture and the crown places. |
| `arrival_photo_surfaces.py` | Stamped road, single kerb stones and gutter rows of the drive photo. |
| `arrival_photo_objects.py` | Lamp, signs, hydrant, tiered fountain, flower beds and far people of the drive photo. |
| `station_bake_utils.py` | Bake and denoise helpers used by the arrival bake. |
| `prepare_library_palms.py` | Turns the library palms into the near, mid and far palm parts. |
| `palm_library_reduce.py` | Reduces each palm surface by its own share and keeps whole leaf cards. |
| `palm_library_tones.py` | Leaf cut-out, photo tones and leaf light of the library palms. |
