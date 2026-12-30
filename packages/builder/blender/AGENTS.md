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
Then `node scripts/body-bake-canines.mjs <canine study dir> [breed...]` replaces each dog's `street/near` mesh with
the study's standing geometry. It loads the worlds manifest, so build `@noopolis/model` first. The study stays outside the repo.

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
The close kit uses EXT_meshopt_compression via scripts/pack-people.mjs. Triangle indices can rotate cyclically.
`people_arms.py` shares hands between sleeves and bare arms. `people_figure.py` joins the leg openings,
briefs and pumps at identical positions and skin weights. Run pnpm install before rebuilding.

Both people GLBs use original Noopolis faces, clothing, colours, animation rig and mesh topology (MIT).
The body dimensions and five build presets derive from [MakeHuman hm08](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data)
under [CC0 1.0](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.ASSETS.md).
The inputs are `3dobjs/base.obj`, the female and male young adult African, Asian and Caucasian macro targets,
ideal proportions at average muscle and weight, minimum and maximum weight at average muscle, maximum muscle at
average weight, and the hip width and depth increase targets. The reference sheets also use the CC0
`rigs/default_weights.mhw`. No MakeHuman application code is used.

`sample_human.py` intersects the original mesh with planes perpendicular to the limbs and across the trunk.
`people_anatomy.py` fits the sections to our rig and keeps the original joint order, garment edges and seams.
Build ratios come from measuring the same sections again with the targets applied. Both levels store these
ratios in GLB extras. To refresh the checked-in table, use Python with NumPy and pass the pinned checkout's
`makehuman/data` directory to `sample_human.py`. Its standard output is `people_sections.py`. Routine Blender
rebuilds use that table offline.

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
Append `-- oak birch` to build just those species. Commit the script and its GLBs together.
Each kind has three seeded scaffold arrangements with a flared base, bark, fine twigs and
three groups of leaf sprays. The tree shader fits them to the planted width, fork and height.
Keep Blender models below 2,800 triangles. Elm, plane, linden, maple and blossom use the
Mobile preset from ProcThreeTree. Rebuild them and the distance atlas after any Blender bake
as described in `src/worlds/shared/three/trees/AGENTS.md`.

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
- `fleet_fronts.py` builds the rounded cabs and the stepped doorways of the `-rounded` sets that the detailed Berlin
  Hauptbahnhof draws. A regional pair holds cab and door only; its middle cars come from the plain pair.
- `fleet_line6.py` builds the Paris line 6 train of the Detailed look. A paint that starts with `!` keeps its own colour
  as a lamp after dusk; one that starts with `*` turns to lamplight.
- `fleet_ns_sng.py` and `ns_sng_cab.py` build the detailed NS Sprinter. Its nose is one curved shell. `livery_patch.py`
  cuts the paint, windows and openings into a surface along drawn outlines, so a colour ends where the line runs and
  no part lies over another. The outlines are measured on photographs in rail metres.
- `fleet_heritage.py` builds carts, wagons and the hull kit. The kit is small JSON because a map tile bakes its
  triangles along the exact houseboat perimeter before the tile uploads. The map still owns the cabin and cutaway.
- `vehicle-assets.test.ts` reads the generated files. `street-transit-consists.test.ts` checks the real door,
  passenger and consist paths. See the builder guide for the shared instanced material contract.

### Emergency fleet references

`fleet_rescue.py` uses the cab and wheel geometry of the street kit. Rebuild a pair with
`-- --only=berlin-ambulance,berlin-police`. Side lettering is plain type triangulated in Blender.
The two lens roles (`port` and `starboard`) take independent live colours. Use photographs for
paint blocks and contrast only. Do not copy seals, logos, plates or unit identifiers.

| City | Ambulance | Patrol car |
|---|---|---|
| Buenos Aires, Almagro | [SAME 107](https://www.ambito.com/informacion-general/caba-como-funcionan-los-servicios-el-feriado-sabado-17-agosto-n6049562) | [Policía de la Ciudad](https://commons.wikimedia.org/wiki/File:Patrullero_de_la_Polic%C3%ADa_de_la_Ciudad.jpg) |
| Amsterdam, NDSM | [Ambulance Amsterdam](https://commons.wikimedia.org/wiki/Category:Ambulances_in_Amsterdam), with requested blue checks | [Politie](https://commons.wikimedia.org/wiki/File:Dutch_police_VW_Golf.jpg) |
| Berlin, Zehlendorf | [Berliner Feuerwehr](https://commons.wikimedia.org/wiki/Category:Rettungswagen_of_Berliner_Feuerwehr) | [Polizei Berlin](https://commons.wikimedia.org/wiki/File:Polizei_Berlin_01.jpg) |
| Doral | [Miami-Dade Fire Rescue](https://commons.wikimedia.org/wiki/Category:Miami-Dade_Fire_Rescue_Department) | [Doral Police](https://www.cityofdoral.com/Departments/Police-Department/Connect-Doral) |
| Évian | [Haute-Savoie VSAV](https://up.autotitre.com/d0fad9b1cc.jpg) | [Gendarmerie](https://commons.wikimedia.org/wiki/File:Dacia_Duster_gendarmerie_nationale,_Strasbourg_2019_02.jpg) |
| Florence | [Misericordia](https://commons.wikimedia.org/wiki/File:Ambulanza_misericordia_1.JPG) | [Polizia di Stato](https://commons.wikimedia.org/wiki/Category:Polizia_di_Stato) |
| New York | [FDNY](https://commons.wikimedia.org/wiki/File:FDNY_Ambulance_1432_001.jpg) | [NYPD](https://commons.wikimedia.org/wiki/File:NYPD_Police_Car.jpg) |
| Paris | [Pompiers de Paris](https://commons.wikimedia.org/wiki/File:Ambulance_de_R%C3%A9animation_AR69_des_pompiers_de_Paris.jpg) | [Police nationale](https://fr.wikipedia.org/wiki/V%C3%A9hicules_de_la_Police_nationale_%28France%29) |
| Tokyo | [Tokyo Fire Department](https://www.english.metro.tokyo.lg.jp/documents/d/seisakukikaku/2021cmcreport_en#page=60) | [Metropolitan Police](https://commons.wikimedia.org/wiki/File:Tokyo_Metropolitan_Police_Department_Type_200_Patrol_car.jpg) |

The two sides alternate. Both use the same local service colour for the idle lens,
the flash and the street spill. These choices cover visible all-round lamps. New York
permits blue to the rear only, so the all-round bar uses red. In Florida the table
selects one permitted colour per service.

| Country and fleet | Ambulance | Police | Basis |
|---|---|---|---|
| Argentina, Buenos Aires and Almagro | Green | Blue | [Ley 24.449 art. 32 e, g](https://www.argentina.gob.ar/normativa/nacional/818/actualizacion), [city inspection manual](https://documentosboletinoficial.buenosaires.gob.ar/publico/PE-RES-MIGC-SECT-52-25-ANX-1.pdf#page=168) |
| Netherlands, Amsterdam and NDSM | Blue | Blue | [Rijksoverheid, blue warning lights](https://www.rijksoverheid.nl/themas/verkeer-en-vervoer/verkeersveiligheid/vraag-en-antwoord/verkeersveiligheid/wanneer-is-het-gebruik-van-zwaailichten-en-sirenes-toegestaan) |
| Germany, Berlin and Zehlendorf | Blue | Blue | [StVZO §52(3)](https://www.gesetze-im-internet.de/stvzo_2012/__52.html) |
| France, Paris and Évian | Blue | Blue | [Arrêté du 30 octobre 1987 art. 2](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049856778) |
| Italy, Florence | Blue | Blue | [Codice della strada art. 177](https://www.aci.it/fileadmin/cds/art-177.php) |
| Japan, Tokyo | Red | Red | [MLIT art. 153(1)](https://www.mlit.go.jp/jidosha/content/S153.pdf#page=1) |
| US, New York City | Red | Red | [NY VTL §375(41)](https://www.nysenate.gov/legislation/laws/VAT/375) |
| US, Doral | Red | Blue | [Florida §316.2397](https://www.leg.state.fl.us/Statutes./index.cfm?App_mode=Display_Statute&URL=0300-0399%2F0316%2FSections%2F0316.2397.html) |

## Street cars

- `build_cars.py` makes the close file of a street car: the measured body of its near file at its true width, with a cabin
  (`car_seats.py`, `car_dash.py`, `car_trim.py`), lamps behind lenses and wheels with brakes (`car_outside.py`). All
  measures live in `car_specs.py` and `car_fleet.py`, in metres along the left, up and forward axes.
  `car_cockpit.py` fits the dash to the screen and seat tracks. `car_shell.py` separates the glass, lamps and body skin.
- Light is worked out for each corner by rays against the whole car and saved with the corner. The build stops when a part
  cuts into another that does not hold it: name every part and list what may meet it in `car_fit.py`.
- The commands are in `src/worlds/shared/three/street-cars/AGENTS.md`.

## Landmarks

Run from `packages/builder`, then pack with `pack-landmark-glb.ts` (deduplicates textures and adds `EXT_meshopt_compression`):

```sh
blender -b --factory-startup --python-exit-code 1 --python blender/build_berlin_hbf.py -- [--render=<dir>]
node scripts/pack-landmark-glb.ts src/worlds/shared/three/landmarks/berlin-hbf-near.glb src/worlds/shared/three/landmarks/berlin-hbf-near.glb
node scripts/pack-landmark-glb.ts src/worlds/shared/three/landmarks/berlin-hbf-phone.glb src/worlds/shared/three/landmarks/berlin-hbf-phone.glb
```

Commit `berlin-hbf-near.glb` and `berlin-hbf-phone.glb` with the scripts. The station frame is centred on the
Hauptbahnhof OSM centre at `GROUND_Y`, in real metres (`s` along E-W, `t` across N-S, `z` up), split into four
top-level groups (`Hbf_UpperStadtbahn`, `Hbf_MainHall`, `Hbf_Exterior`, `Hbf_Tiefbahnhof`) for per-floor cutaways.
No real brand logos, video frames, or baked people are included.

| File | Holds |
|---|---|
| `hbf_graphics.py` | Pure-Python RGBA PNG generator for departure board, signs, clocks, posters, and invented shop fascias. |
| `hbf_materials.py` | Procedural PBR granite slabs, ribbed tactile strips, concrete, architectural steel, and clear float glass. |
| `hbf_mesh.py` | The mesh bucket (one mesh for each group and material), the station frame and the portal lines. |
| `hbf_tracks.py` | The six tracks and three platforms, read from the table that the running trains also follow. |
| `hbf_trains.py` | Imports finished vehicle GLBs: the parked ICE of the lower hall and the taxis of the square. |
| `hbf_upper.py`, `hbf_platforms.py` | Curved 321 m steel-and-glass vault; tracks, platforms, clocks and boards under it. |
| `hbf_stairs.py` | Fixed and moving stairs on every level. |
| `hbf_hall.py`, `hbf_hall_fixtures.py`, `hbf_shops.py` | The hall: galleries, glass lifts, boards, and shop rooms with goods behind glass. |
| `hbf_exterior.py`, `hbf_portal.py` | The cross vault with its trusses, the curtain walls, and the north glass front. |
| `hbf_south.py`, `hbf_south_basement.py` | The south glass front, canopy, tower legs, stair tower, square and the level below it. |
| `hbf_north.py`, `hbf_north_props.py` | The north half of the hall, its galleries, the book tower and loose furniture. |
| `hbf_tief.py`, `hbf_tief_upper.py` | The lower platforms with lamps and tunnel mouths, and the floor between them and the hall. |
| `hbf_lightmap.py`, `hbf_lightmap_ops.py` | The light bake: sky and lamp pictures for each group, and the two pictures that glass and floors mirror. |
| `hbf_palette.py` | Joins every plain painted part of a group into one mesh with small swatch pictures, after the light bake. |
| `hbf_glow.py` | Puts all glowing pictures and lamps of a group into one atlas, so that they cost one draw. A picture that repeats has no place there. |
| `build_berlin_hbf.py` | Entry point: Cycles GPU proof renders and near/phone GLB export. |

## Station halls

Run from `packages/builder`, then pack. The bake needs a GPU and takes about a minute.

```sh
blender -b --factory-startup --python-exit-code 1 --python blender/build_paris_bir_hakeim.py
node --conditions=noopolis-source scripts/pack-landmark-glb.ts /tmp/paris_bh_bake_tex/paris-bir-hakeim-raw.glb \
  src/worlds/shared/three/landmarks/paris-bir-hakeim-near.glb
```

Commit the GLB with the scripts. Metres: `s` along the hall, `t` across it, height from the platform. The rails,
platform edges and train width must match `paris-bir-hakeim-track.ts`; `station-place-paris.test.ts` checks them. Live
trains run through the hall, so the model holds no train.

| File | Holds |
|---|---|
| `build_paris_bir_hakeim.py` | The entry: materials, the order of the parts, the bake and the export. |
| `paris_bir_hakeim_plan.py` | Every size of the hall and the mesh helpers. People walk by the same sizes in `paris-bir-hakeim-plan.ts`. |
| `paris_bir_hakeim_geo.py` | Platforms, stair wells, flights, tracks and benches. |
| `paris_bir_hakeim_roof.py` | Ribs, trusses, girders, glass, boards, lamps and the coloured ends. |
| `paris_bir_hakeim_ext.py`, `paris_bir_hakeim_posters.py` | Inner walls, name signs and our own posters; outer brick walls and the street girders. |
| `paris_bir_hakeim_under.py` | Vaulted deck, columns, stone pillars, corner towers, street fence and the galleries to the street. |
| `build_berlin_friedrichstrasse.py` | The entry for Berlin Friedrichstraße: materials, the bake and the export. |
| `berlin_friedrichstrasse_plan.py` | Reads the exported shapes; the station frame and the mesh helpers. |
| `berlin_friedrichstrasse_base.py` | The stone ground floor under the glazed walls. |
| `berlin_friedrichstrasse_hall.py` | Roof lights, platforms, tracks, wires and stairs. |
| `berlin_friedrichstrasse_fittings.py` | Signs, clock posts, lifts, seats, bins, lamps and banners. |
| `build_berlin_alexanderplatz.py` | The entry for Berlin Alexanderplatz: materials, the bake and the export. |
| `berlin_alexanderplatz_plan.py` | The hall's sizes as measured on pictures; reads the mapped platforms, tracks and stairs. |
| `berlin_alexanderplatz_hall.py`, `berlin_alexanderplatz_base.py` | Ribs, boards, roof lights, glass walls and ends; the ground floor under them. |
| `berlin_alexanderplatz_fittings.py` | Signs, posts, seats, bins, canopies and stairs of its two platforms. |
| `station_kit.py` | Shared by the Berlin halls: the mesh bucket (one mesh for each material) and the shape helpers. |
| `station_platforms.py`, `station_signs.py`, `station_fittings.py` | Shared: platforms with stair wells and tracks; signs; lifts, stairs, seats and bins. |
| `station_surfaces.py` | Shared: the pictures of concrete, slabs, edges, beds and stone, and the materials made of them. |
| `station_pbr_maps.py`, `station_iron_maps.py` | Surface maps. |
| `station_bake_utils.py`, `station_bar_light.py` | The two light maps (sky and lamps; with `day_lamps`, day and night). Every thin bar gets its own strip of the map. |

The Berlin halls take their mapped shapes from the city code, so that the plain station of the tiles and the baked inside
stay the same. Export them first. Clocks, screens and trains are live, so the model holds none.

```sh
node --conditions=noopolis-source scripts/city-map-bake-friedrichstrasse.ts /tmp/friedrichstrasse.json
FRIEDRICHSTRASSE_SHAPES=/tmp/friedrichstrasse.json blender -b --factory-startup --python-exit-code 1 --python blender/build_berlin_friedrichstrasse.py
node --conditions=noopolis-source scripts/pack-landmark-glb.ts /tmp/berlin_friedrichstrasse_bake/berlin-friedrichstrasse-raw.glb \
  src/worlds/shared/three/landmarks/berlin-friedrichstrasse-near.glb
node --conditions=noopolis-source scripts/city-map-bake-alexanderplatz.ts /tmp/alexanderplatz.json
ALEXANDERPLATZ_SHAPES=/tmp/alexanderplatz.json blender -b --factory-startup --python-exit-code 1 --python blender/build_berlin_alexanderplatz.py
node --conditions=noopolis-source scripts/pack-landmark-glb.ts /tmp/berlin_alexanderplatz_bake/berlin-alexanderplatz-raw.glb \
  src/worlds/shared/three/landmarks/berlin-alexanderplatz-near.glb
```

## Stone landmarks

Buildings of cut stone in the Detailed look: one mesh each and no picture. A corner holds a finish number, the open sky it
sees, a seed and an optional index into a list of posed figures. `landmark-stone-shader.ts` draws blocks, joints and weather by the building's own metres, in the city's
light. Run from `packages/builder`, then pack. Names after `--` build only those.

```sh
blender -b --factory-startup --threads 2 --python-exit-code 1 --python blender/stone_cast.py
node --conditions=noopolis-source scripts/pack-landmark-glb.ts /tmp/stone-casts/stone-casts-raw.glb src/worlds/shared/three/landmarks/stone-casts-near.glb
node --conditions=noopolis-source scripts/pack-landmark-glb.ts /tmp/stone-casts/stone-casts-mobile.glb src/worlds/shared/three/landmarks/stone-casts-phone.glb
blender -b --factory-startup --threads 2 --python-exit-code 1 --python blender/build_gendarmenmarkt.py
for name in franzoesischer-dom deutscher-dom konzerthaus; do
  node --conditions=noopolis-source scripts/pack-landmark-glb.ts /tmp/gendarmenmarkt/$name-raw.glb src/worlds/shared/three/landmarks/$name-near.glb
done
```

Commit the GLBs with the scripts. The finish names must match `STONE_FINISHES` in number and order. Where people stand, and
the ground a model covers, is repeated in `berlin-stone-models.ts`: change both together.

| File | Holds |
|---|---|
| `build_gendarmenmarkt.py` | The entry: open sky at each corner, the export, each building's stone tone and floodlights. |
| `gendarmenmarkt_dome.py` | The Französischer Dom and the Deutscher Dom: one design, two sets of measures. |
| `gendarmenmarkt_theatre.py`, `gendarmenmarkt_monument.py` | The Konzerthaus with its porch and great stairs; the monument before it. |
| `masonry_mesh.py` | The mesh, flat and round walls with openings, turned bodies and mouldings. |
| `masonry_orders.py` | Columns, capitals, pilasters, cornices, gables, window frames, balusters and steps. |
| `../scripts/stone-people.ts`, `stone_hair.npz`, `stone_pose.py` | Read the people library and pose the hands, heads and bodies. The hair file holds the adult oval head’s long and curly waves and full beard, with split corners. |
| `stone_drapery.py`, `stone_cast.py`, `stone_library.py` | Fit the robes, bake the normals and pack the desktop and phone versions. Only the matching file loads near a figure. |
| `stone_poet.py`, `stone_beasts.py` | Fit the poet, seated figures, riders and chariot to the square. |
| `masonry_figures.py` | Fit the reduced shadows and record the scale and location of each full casting. |
| `masonry_carving.py` | Carved faces, robes and reclining figures in the east porch of the French tower. |

## Carved stones of the Colosseum

`build_colosseum_stones.py` makes the capital, the griffin, the dolphin, the scroll and the tendrils of the balustrades:
the shapes of four levels, and one map of the fine cuts for each stone. `scripts/pack-stones.mjs` lays them in the one file
that the street engine fetches near the building. No materials: the page's own stone shader paints them.

| File | Makes |
|---|---|
| `stone_field.py` | Solids as distance fields: tubes, eggs and boxes that melt together, and patterns on their skin. Needs numpy only. |
| `stone_sculpt.py` | Skins, thinning, the map of the cuts, the light that reaches each corner, and the packed numbers. |
| `colosseum_capital.py`, `colosseum_griffin.py`, `colosseum_ends.py` | The capital; the griffin; dolphin, scroll and tendrils. |

```sh
blender -b --factory-startup --python-exit-code 1 --python blender/build_colosseum_stones.py -- --out=<folder> [--only=griffin] [--look]
SHARP=<path of sharp> node scripts/pack-stones.mjs <folder> src/worlds/engines/street/three/stones/colosseum.bin
```
