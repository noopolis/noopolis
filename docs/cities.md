# Real cities

A real city is a folder of data. The street engine lays any of them out with the same general rules; what a city
adds in code is a few bespoke landmark builders. Amsterdam was the first and is the reference: the checklist in
[city-fidelity.md](city-fidelity.md) is the bar, and `pnpm city:verify <id>` checks what a machine can check.

The three world axes stay apart ([WORLD_ONTOLOGY.md](WORLD_ONTOLOGY.md)). The city's map and its rules are the
Layout axis: a city names the layout id whose worlds run on it. The skin it is drawn in and the behavior it runs by
are named for the verifier and the Library's preset; neither lives in the city folder.

## The folder

```
packages/registry/cities/<id>/
  city.json         the configuration, hand-edited (schema: @noopolis/model cityDefinitionSchema)
  areas.geo.json    GeoJSON areas, hand-edited: the extent, districts, neighbourhoods and landmarks
  map.json          the baked OpenStreetMap extract, written by the bake; never edited by hand
  settled.json      what settling the map's overlapping buildings changes, written by the bake
  transit.json      optional baked real public transport lines and ordered stops, written by the transit bake
  roofs.json        optional baked roof shapes from the city's 3D building model, written by the bake (map.roofModel)
  roof-faces.json   optional surveyed roof faces with their colours, loaded and drawn in the Detailed look only (map.roofFaces)
  README.md         optional: the city's sources and the credits their licences ask for
```

Cities sit beside the registry's entry kinds but are not Library entries: a city is reached through its layout.

### city.json

Shortened from Amsterdam's (`packages/registry/cities/amsterdam/city.json`):

```json
{
  "format": "noopolis.city.v1",
  "id": "amsterdam",
  "name": "Amsterdam",
  "layout": "amsterdam",
  "skin": "amsterdam",
  "behavior": "amsterdam-cycle",
  "climate": "amsterdam",
  "map": {
    "origin": [52.3731, 4.8929],
    "fetch": [[52.355, 4.872, 52.3625, 4.9]],
    "clip": { "hull": { "waterways": ["Singelgracht", "Lijnbaansgracht"], "points": [[52.3812, 4.88], [52.3812, 4.915]], "grow": 18 } },
    "maxBytes": 3000000
  },
  "arrival": [52.377888, 4.900451],
  "numbering": [52.381727, 4.8929],
  "quarters": [[52.3757, 4.8795]],
  "labels": { "aliases": { "Nationale Opera en Ballet": "Stopera · Stadhuis en Opera" }, "skip": "^(gebouw|parking)\\b" },
  "anchors": { "oude-kerk": { "building": "Oude Kerk" }, "dam-square": { "cover": "Dam" }, "cafe-t-mandje": { "street": "Zeedijk", "number": 63 } },
  "typologies": [
    { "id": "canal", "program": "narrow-house", "when": { "builtBefore": 1860 } },
    { "id": "portiek", "program": "flats", "when": { "builtFrom": 1860, "builtBefore": 1915 } },
    { "id": "amsterdam-school", "program": "flats", "shower": true, "when": { "builtFrom": 1915, "builtBefore": 1940 } },
    { "id": "canal", "program": "narrow-house", "when": { "yearUnknown": true, "maxWidth": 10.08, "minDepthRatio": 1.4 } }
  ],
  "landmarks": { "oude-kerk": "amsterdam/oude-kerk", "paleis": "amsterdam/paleis" },
  "transport": {
    "tram": true,
    "bus": true,
    "trains": { "from": [52.3731, 4.890783], "to": [52.3731, 4.907719], "count": 3, "headway": 120,
      "rotations": [["intercity", "high-speed", "intercity", "sprinter"]] }
  },
  "night": { "windows": [{ "streets": ["Oudezijds Achterburgwal"], "uses": ["house", "shop"] }] }
}
```

- `format`, `id`, `name`: the id is the folder name.
- `layout`, `skin`, `behavior`: registry slugs. Worlds laid out on `layout` run on this map. The skin and behavior
  are what the city is checked against; a project may still choose any other.
- `climate`: a climate preset id in `@noopolis/model` (`climatePresets`), calibrated to the city's records.
- `map.origin`: latitude and longitude of the scene's origin. Every city shares the street engine's scale of 2.4 m a
  unit (`CITY_UNIT`), so lots, rooms, vehicles and cameras compare across cities.
- `map.fetch`: the Overpass boxes (south, west, north, east) the fetch downloads into `.local/osm/<id>/`.
- `map.clip`: what the bake keeps. `"extent"` clips to the `extent` area of `areas.geo.json`; `{ "hull": ... }`
  takes the convex hull of the named waterways and the extra points, grown by `grow` units (Amsterdam's
  Singelgracht ring closed along the IJ).
- `map.maxBytes`: the bake's size budget, checked by the verifier.
- `map.treeRegister` (optional): the city's open tree register (`url`, and the `attribution` its licence asks for).
  `format` is `dso` (a DSO REST endpoint, Amsterdam's, the default) or `wfs` (an OGC WFS with GeoJSON output, read
  `layers` by layer: Berlin's Baumbestand, its street and park trees). The bake then takes every register tree inside
  the outline with its species and height (the metres a WFS gives, else the height class), keeps the mapped trees the
  register lacks, and the view draws each tree as its species (`city-tree-*.ts`). The verifier checks the credit.
- `map.roofModel` (optional): the city's 3D building model with real roof shapes (`source: "3dbag"`, the Dutch 3D
  BAG; `tiles`, its tile index; `idTag`, the OpenStreetMap tag naming each building's id in it, `ref:bag`; and the
  `attribution` its licence asks for). The bake matches each building by that tag, else by footprint overlap, fits a
  few roof planes to the model's LoD2.2 roof faces (`city-roofs-fit.ts`: one piece over the footprint, or pieces over
  convex hulls of the faces for wings, dormers and set-backs, never joined so as to stand over a real face) and writes
  them compactly to `roofs.json`, which loads beside the map. The view draws each such building with its real roof at
  every level of detail (`layout/city-map-roof-*.ts`, `three/city-backdrop-real-roofs.ts`), the main forms only from
  afar; the others keep their guessed roofs. Planes fitted over part of a footprint stop on a flat base at the lowest
  real roof corner, so no roof sinks into the ground. Each real roof is laid by its pitch and its house
  (`three/city-roof-covers.ts`): red or glazed black pantiles or slate on pitched slopes, slate on a mansard's sides,
  zinc on low slopes and bitumen on flat ones, each house a little off its neighbour's colour. The scene shader draws
  the courses from the plane each vertex carries (`shared/three/roof-cover-chunks.ts`), fading them out with
  distance. The street detail adds caps on the ridges (`layout/city-map-roof-ridges.ts`) and an overhang, fascia and
  gutter on open eaves (`three/city-roof-trim.ts`, `three/city-roof-eaves.ts`); a party wall follows the roof lines on both its sides, so where neighbours step it
  closes the gap (`three/city-backdrop-roof-line.ts`, `three/city-roof-joins.test.ts`). Close up, a dated house whose roof turns a gable end to a road wears the period gable
  of its year (step, spout, neck or bell; `layout/city-gable-shapes.ts`), a hoisting beam and a chimney
  (`three/city-canal-gables.ts`). The verifier checks the share of real roofs and the credit.
- `arrival`: where visitors enter the world (Amsterdam: the Stationsplein). `numbering`: the end streets number
  from (Amsterdam numbers from the IJ). `quarters`: where a society's districts settle, in the order they are met,
  when the city has no area of their id. Points in the configuration snap to the map's tenth-of-a-unit grid.
- `labels`: the names people use where the map's differ (`aliases`) and the mapped names a visitor would not look
  for (`skip`, a regular expression, case-insensitive), for the map's landmark labels.
- `anchors`: places of the city's reference society at their real addresses: a named building, a named open space
  (`cover`) or a house number on a named street. Any other place with an address in its description
  ("Singel 140") is found there; the rest take a free building of the right kind near their district.
- `typologies`: the housing types in order; the first whose `when` holds lays a home out. Conditions: `builtFrom`,
  `builtBefore` (the mapped year), `yearUnknown`, `maxWidth` (metres, the footprint's short side),
  `minDepthRatio` (long side over short), `uses` (mapped building uses), `districts` (area ids). A program is a
  room program in code (`narrow-house`, `flats`); `shower` adds the shower room to each flat. A building that
  matches none keeps the plain flats. The finishes are the skin's, by typology id (`layout/city-home-finishes.ts`).
- `landmarks`: landmark area ids to bespoke builders (`<city>/<name>`, registered in code). The landmark's name in
  `areas.geo.json` is the mapped name the builder is found by.
- `streetscape` (optional): street-level dressing by flag. Besides the Tokyo, classical and Rio de la Plata sets,
  `altbauFronts` gives house and shop fronts Gruenderzeit stucco (window surrounds, hoods, string courses, a
  rusticated ground floor), Altbau balconies and a main cornice, and Plattenbau slabs their loggia stacks;
  `litfassColumns` stands advertising columns on street corners and `metroEntrances` a U-Bahn entrance on the
  pavement either side of the street over each mapped metro station. `monuments` places what the map holds as no
  building (Berlin's Neptunbrunnen) by `id`, `at` (latitude, longitude) and `builder` (`layout/city-monument-builders.ts`),
  drawn on the street detail tiles.
- `plates` (optional): the number plates of the city's vehicles in the Detailed look, always without a number: their
  `color`, and `strip` for a blue strip on the `left` (Germany) or on `both` ends (France, Italy). Without it the
  vehicles keep the yellow plates of their models.
- `canals.quayDropM`: how far, in metres, the canal water lies below the street (Amsterdam: 2). The view sinks the
  water by it behind brick quay walls with a stone coping, lifts the bridges on arches over it, floats the houseboats
  on it and sails boats along the canals. Omitted, the water lies flush with the street.
- `transport`: `lines` lists the city's real baked public transport lines (mode, name, colour, headway by time of day,
  vehicle model and capacity) synced from `transit.json` and lowered to ridable Simfile 0.2 services with real stops,
  timetables and transfers (timetables and sources live in `docs/cities/<id>/transit.md`). Each line runs the vehicles
  its peak headway needs (at most one a stop), since the route planner's timetable
  is the vehicles themselves; metro and rail rides add a minute between street and platform on boarding, so a change of line costs one such walk, not two
  (`STATION_ACCESS_SECONDS`), tram, bus and ferry stops none.
  `city-mode-share.test.ts` holds each city's boardings by mode to its operators' published shares. Cities not yet converted
  fall back to `tram` (joining mapped tram stops nearest each district) and `bus` (nearest mapped stop on a drivable
  street). `trains` run ambient scenery trains through the main station on the real tracks, from the track ends west of
  `from`'s longitude to those east of `to`'s, `count` at a time, each `headway` seconds apart, their services in
  `rotations`. Vehicle looks and liveries are the skin's (`transport`).
- `drive`: cars drive the streets between every place's door, not only the bus circuit (a summit's motorcades). Off by
  default: the compiled world carries every door's route.
- `night.windows`: the city's signature light: ground floors of buildings of `uses` fronting the `streets` (the
  whole street) or `stretches` (`{ "street", "northOf": [cross streets] }` or
  `{ "street", "between": [two cross streets], "side": units }`) glow after dusk. The colour is the skin's.

### areas.geo.json

A GeoJSON `FeatureCollection` in longitude, latitude order. Each feature has a string `id` and `properties.role`:

| role | geometry | holds |
|---|---|---|
| `extent` | Polygon | the baked area (one) |
| `district` | Polygon | a named district; `name` is shown, the id matches a society district id |
| `neighbourhood` | Polygon | a named part of a district (`district`: its id) |
| `landmark` | Point or Polygon | a landmark by its mapped `name`; `config.landmarks` names its builder |

Every district and neighbourhood has a `name`. Areas are where things go: a society's district with no address
settles in the area of its id, and a transplanted society is laid out inside one.

## Commands

```sh
node packages/builder/scripts/city-map-fetch.ts <id>     # Overpass into .local/osm/<id>/ (once)
node --conditions=noopolis-source packages/builder/scripts/city-map-bake.ts <id>     # writes map.json, settled.json
node --conditions=noopolis-source packages/builder/scripts/city-map-settle.ts <id>   # settled.json alone
node --conditions=noopolis-source packages/builder/scripts/city-trees-fetch.ts <id>      # the tree register into .local/trees/<id>/ (once)
node --conditions=noopolis-source packages/builder/scripts/city-map-bake-trees.ts <id>  # its trees into map.json (city-map-bake.ts runs it too)
node --conditions=noopolis-source packages/builder/scripts/city-roofs-fetch.ts <id>     # 3D BAG tiles and OSM ids into .local/3dbag/<id>/ (once)
node --conditions=noopolis-source packages/builder/scripts/city-map-bake-roofs.ts <id>  # writes roofs.json (city-map-bake.ts runs it too)
node packages/builder/scripts/city-transit-fetch.ts <id> # Overpass OSM route relations into .local/osm/<id>/transit.json
node --conditions=noopolis-source packages/builder/scripts/city-transit-bake.ts <id> # writes transit.json and syncs transport.lines
node --conditions=noopolis-source packages/builder/scripts/city-map-bake-clear-lanes.ts <id> # last: moves lamps, posts, racks and lights out of the lanes that cars drive
pnpm city:verify <id> [--browser]                        # the fidelity checklist, pass or fail per line
```

The verifier marks each line `[pass]`, `[FAIL]` (with what it measured), `[look]` (a person compares a screenshot
with references) or `[run]` (the city's `<id>-load-budget-browser.test.ts` and `<id>-long-tasks-browser.test.ts`,
which `--browser` runs against the static build). It exits 1 on any failure; `city-verify.test.ts` holds Amsterdam
to it.

The app never calls OpenStreetMap, a tree register or the 3D BAG. Keep the ODbL credit, the 3D BAG's and the register's credit (`attribution` in
the baked file) shown over the view.

### Detecting building drift in Amsterdam

Run `pnpm city:drift` after fetching the survey tiles and building the builder. The command writes
`ranked.csv`, `summary.json`, and `index.html` with headless views of the first 50 to
`.local/building-drift/`. An optional first argument sets the directory. Use `--only=0,1,11352` for
a pilot, `--extra=123,456` to capture the same buildings on a later run, or `--no-shots` for measurements only.

Each row represents one rendered house tile span or station vault. Landmarks drawn as one model get
one row. Outlines, hidden duplicates and parts replaced by a landmark have no separate geometry.
Coordinates are WGS84. The map index identifies the building even without a matched way or survey.
OSM way ids come from the cached tagged outlines. A part uses its parent's survey, excluding samples
under a higher roof of the same building. The bake and
detector share registration and matching. The detector measures the original LoD2.2 triangles.

- Compare the highest roof hits on a grid inside the settled OSM rings. Report mean absolute error
  above 0.6 m and uncovered or excess area above 0.5% of the footprint. A blank mean means no
  common samples. Fitted roof trim and street decorations are outside the house mesh.
- Sample the wall triangles about every 38 cm. Allow 15 cm of vertical mismatch, accounting for
  material hidden by neighbours. Check facade coordinates, backing across window and door bays,
  shopfronts and the mapped red doors. Custom landmarks and open station vaults have no facade shader.
- Check zero-area triangles and adapt [val3dity shell checks](https://github.com/tudelft3d/val3dity/blob/main/docs/errors.rst)
  302, 303 and 307 to surfaces with open bottoms. Flag edges with more than two faces, wrong winding
  and exposed internal roof steps longer than 25 cm. This is a sampled audit, not a solid certification.

Each count is the number of affected rows. A row can fail several checks. The nightly drift test
checks every class against the recorded baseline. With no survey cache it checks a digest of sampled
roof heights instead of the survey error. Run the full comparison before accepting changed heights.

## General rules

What the street engine does for every city, from `layout/city-map-*.ts`:

- Decoding settles the buildings OpenStreetMap maps twice over, so no two drawn buildings share more than a
  sliver of ground; the changes are kept in `settled.json`.
- Places take real buildings by anchor, address or kind; doors open on the nearest connected walkway; the walk,
  road and tram networks are the mapped ways pruned to the trips between doors and stops, so the compiled
  Simfile stays under 1 MB.
- A home's floors follow its footprint and the first matching typology; other places plan their rooms over the
  footprint's storeys; a landmark with a builder lays its floors out by its own program.
- The backdrop draws every other building, water, land cover and trees in tiles with levels of detail.

## Paged cities

A city too large for one map (Buenos Aires, 203 km²) sets `map.pages` in `city.json`
(`{ "size": 384, "maxBytes": ..., "overviewBytes": ... }`). It is baked as square pages and one overview instead of
`map.json`:

- `pages/<column>-<row>.json`: each page a whole map file with its settlement (`{ map, settled }`), baked by the same
  rules as any map over its square of `size` units (922 m), counted from the extent's near left corner snapped down
  to the size, so every backdrop tile falls in one page. Pages thin sidewalks, trees and furniture as a dense city
  must (`dense` in `city-map-bake-core.ts`).
- Settling runs over the whole city at once (`city-map-settle-pages.ts`), so buildings either side of a page edge are
  settled against each other, and each page keeps the changes to its own buildings.
- `overview.json`: the whole city from afar. Each block of the city's blocks survey (`map.imports` kind `blocks`) is
  one mass at the median height of its built ground; every building of 36 m and more stands on its own; water,
  parks, avenues and rails are thinned to what reads from a kilometre up.

A world is laid out on its working map: the pages under the society's `mapArea`, else under the areas its districts
are named for, else under the area where visitors arrive, at most 36, joined into one map (`city-paged.ts`,
`city-map-merge.ts`). `crop` is ignored. The view draws the whole city around it (`three/city-paged-backdrop.ts`):
the overview up to 0.9 pixels per unit, and nearer each page by its own backdrop, loaded when a tile of it comes into
view, indexed a step a frame and dropped past 24 pages; the overview stands in while a page loads. The view zooms
out to the whole city (`Backdrop.extent`).

A city can borrow another's landmark builders and landmark areas with `landmarksFrom` (Buenos Aires takes
Almagro's), and a layout can be `partOf` a larger one: New simulation then offers the whole city, with what runs on
the part among its starts, and lets an empty simulation start in one of its districts.

```sh
node packages/builder/scripts/city-map-fetch.ts <id>
node --conditions=noopolis-source packages/builder/scripts/city-map-import.ts <id>    # open data, split by fetch box
node --max-old-space-size=16000 --conditions=noopolis-source packages/builder/scripts/city-map-bake-pages.ts <id> [column-row ...]
node --max-old-space-size=24000 --conditions=noopolis-source packages/builder/scripts/city-map-settle-pages.ts <id>  # the whole city at once
node --conditions=noopolis-source packages/builder/scripts/city-map-overview.ts <id>
```

## Moving a society to another area

A society is world-agnostic: districts, places, households and routines, no coordinates. `mapArea` on the society
lays it onto a part of the city's map: `{ "area": "jordaan" }` (an area id of `areas.geo.json`) or
`{ "polygon": [[lat, lon], ...] }` (a drawn area). Places then bind only inside the area: an anchor or address that
falls inside keeps its building; everything else takes the nearest free building that fits its kind (homes in
houses, worship in churches, schools and halls in civic buildings, shops in shops) and holds its rooms, around its
district's share of the area. The result is deterministic: the same society, city and area give the same world.

## Traffic

Cars, vans and taxis drive in a modern city at every hour. The trips of the residents come first; through traffic fills
the streets up to a measured day (`layout/through-traffic.ts`). The world worker counts the drivers every quarter of an
hour and writes the through traffic into the flows, so a recording holds it. An older recording has none.

- **The day** is that of Paris: how full its streets are by the hour, from 15.3 million counts of November 2025 to
  December 2026 (opendata.paris.fr, "Comptage routier"). Noon has 87 percent of the fullest hour (18 h), 3 h has 24.
- **The number** is vehicles per kilometre of lane in the fullest hour: vehicles an hour on a lane, divided by their speed.

| City | Main streets | Side streets | From |
|---|---|---|---|
| Berlin | 12 | 3 | Leipziger Strasse: four counters, workdays of September 2024, 519 to 1,285 vehicles in the fullest hour on 2 or 3 lanes at 26 to 44 km/h, so 7 to 16, 11 on average (Digitale Plattform Stadtverkehr Berlin, "Verkehrsdetektion") |
| New York | 44 | 4 | Sixth, Seventh and Eighth Avenue in Midtown: about 2,000 vehicles in the fullest hour of 2017 (NYC Open Data, "Automated Traffic Volume Counts") on 4 lanes at 7.1 mph, the mean speed south of 60th Street that year (NYC DOT, Mobility Report 2018) |
| Tokyo, Buenos Aires | 12 | 3 | as Berlin |
| Amsterdam | 11 | 3 | 5 over all its lanes: few cars in the centre, many bicycles |
| Paris | 27 | 27 | what its residents bring in the morning |
| Florence | 5.9 | 5.9 | what its residents bring in the morning; its centre is a limited traffic zone |
| any other | 2.7 | 2.7 | what the residents of Berlin bring in the morning |

- **The pace.** A session steps 5 to 20 seconds of its day at a time, and a car covers about nine metres in a step. Played
  in real time the road runs on its own clock (`layout/street-road-clock.ts`): about 30 to 33 km/h at noon with the
  lights. From one step a second on (19 times real time in Berlin) the road and the session go together.
- **In view** a car keeps its distance to the one before it, stops at a red light, and avoids parked vehicles, buses,
  trams and bicycles (`layout/street-car-following.ts`). Buses, trams and bicycles keep the session's clock.

## Adding a city

1. Make the folder: `city.json`, `areas.geo.json` (extent, districts, landmarks).
2. Register it: a line in `layout/city-registry.ts` (its configuration and areas), a three-line
   `layout/city-map-files-<id>.ts` (its baked files) named in `layout/city-maps-node.ts` and
   `layout/city-maps-browser.ts` (browsers fetch each city's map as a chunk of its own), a layout rule in
   `@noopolis/model` (`layouts.ts`) and a `layouts/<id>` registry entry.
3. Fetch and bake, then add the climate preset, the skin and the behavior it names.
4. Write the bespoke landmark builders and register them (`layout/city-landmark-builders.ts`).
5. Run `pnpm city:verify <id>` until every machine line passes, then take the screenshots it lists.
6. Go through the known gotchas in [city-fidelity.md](city-fidelity.md#8-known-gotchas) and add any new one you find.

Berlin plugs in this way: `cities/berlin/` with its origin at the Lustgarten, `"clip": "extent"` over Mitte, the
Spree as its water, typologies for the Altbau (`builtBefore: 1918`), the Hinterhof block and the Plattenbau
(`builtFrom: 1960`), landmarks (the Brandenburger Tor, the Dom, the Fernsehturm) with builders under
`berlin/`, the S-Bahn through Friedrichstrasse as its `trains`, and the `berlin` skin's BVG liveries.
