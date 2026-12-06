# Real city fidelity checklist

The bar a real-city world must meet, taken from what Amsterdam needed. A city is done when every item is
checked, with a screenshot or a test as evidence. Skins stay looks only; layout is structure; behavior is
configuration. A city is a folder of data ([cities.md](cities.md)); `pnpm city:verify <id>` checks every item a
machine can check and lists the screenshots the rest need (`--browser` also runs the load budget tests).

## 1. Map, baked once

- [ ] OpenStreetMap baked once into a compact file (fetch, bake, settle scripts); the app never calls OSM.
- [ ] Extent chosen around the historic centre, small enough for the size and load budgets below.
- [ ] Every building footprint with height or levels; building parts filed under the right outline.
- [ ] No overlapping buildings (the overlap test passes at zero), no underground buildings drawn.
- [ ] Roads with widths and lanes, footways, cycleways, alleys, squares and bridges.
- [ ] Water: rivers, canals, lakes and quays; land cover: parks, trees, plazas.
- [ ] Rail, tram and metro tracks on their real alignment; stations and stops.
- [ ] Districts and neighbourhoods named; places take real buildings by address or landmark.
- [ ] OSM attribution shown in the map.

## 2. Look

- [ ] A city skin with the local facade materials, roof shapes and colours, checked against reference photos.
- [ ] Street furniture, lamps and trees in the local style.
- [ ] Night lighting: street lamps, lit windows, local signature light (Amsterdam: red-light windows).
- [ ] Water reflections at night that stay dark between lights.
- [ ] Weather climate preset for the city (temperature, rain, fog, wind) calibrated to its weather records.

## 3. Landmarks

- [ ] The city's top landmarks built bespoke, outside and inside, at real dimensions, from freely licensed
      reference photos and plans kept with their sources and licences.
- [ ] Each landmark's interior program (halls, chapels, galleries) with walkable spots and fixtures inside walls.

## 4. Interiors

- [ ] Local housing typologies with real room programs (Amsterdam: canal house, portiek flat, Amsterdam School).
- [ ] Variants seeded by building data, never random per render; finishes in the skin.
- [ ] Furniture inside rooms, aligned to walls, in scale; residents stand in sensible rooms.

## 5. Transport

- [ ] Real lines baked once from OpenStreetMap route relations into `transit.json` (tram, bus, metro, suburban rail,
      ferries where they exist), with operator timetables documented in `docs/cities/<id>/transit.md`.
- [ ] Lines lowered to ridable Simfile 0.2 services with real stops, headways, capacities and transfers; residents and
      population cohorts choose travel modes through goals and the route planner with per-person preference traits.
- [ ] Vehicles in their real liveries and dimensions (cars per train, length, height), with visible seated riders.
- [ ] Main station built with platforms, sheds and correct contrast so trains read clearly.
- [ ] Vehicles sit on the tracks and turn smoothly.

## 6. Budgets

- [ ] First map under 0.7 s and first live tick under 1.5 s (static build, M-series Mac), no main-thread task
      over 50 ms at 1x; the load budget and long-task browser tests pass.
- [ ] Compiled Simfile under 1 MB.
- [ ] No new test failures against main; screenshots before and after for every section.

## 7. Population (after Simfile cohorts land)

- [ ] Neighbourhood statistics baked once (households, ages, jobs) for cohorts.
- [ ] Era-appropriate instruments (a journey planner for modern cities).
