# Real city fidelity checklist

Planned behavior is documented in [Live camera views and simulation detail](world-observation.md).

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

## 8. Known gotchas

What earlier cities got wrong, each found once and fixed in shared code. Check every one on a new city, and add a
line here when a city finds a new one. "Sample" means measure at many points along every line or junction, never
one hand-picked spot.

**Rails and transit**

- [ ] Trams and trains stay on the drawn rails: sample every line on straights, curves, junctions and turnouts,
      with a played stretch at 1x and after a time jump.
- [ ] Vehicles turn along curves and through turnouts, never snapping or jumping at line ends.
- [ ] Bus stops sit on drivable ways (Florence bus 23); stops and waiting riders stay clear of lanes, rails,
      buildings and trees.
- [ ] Platforms keep ground or deck height on sloped ramps; a station landmark and the rail viaduct share one height.
- [ ] Stop-name rules (S+U prefixes, station suffixes, romanized names) live in the city's options, never shared code.
- [ ] Each line runs enough vehicles that a rider waits minutes, not a whole lap.
- [ ] After a transit rebake, rebake the traffic plans too (their stop hash goes stale).
- [ ] A mapped underground entrance often falls on a tram bed, a tree or a facade (Berlin's Alexanderplatz): its
      street stairwell settles to the nearest clear spot (`layout/city-entrance-settle.ts`), so `city:verify`'s stop
      clearances pass as they are.
- [ ] At 08:00 residents and crowds ride several real lines.

**Roads and traffic**

- [ ] Junctions and merges: sample every place where roads of different widths or lane counts meet; no gaps,
      overlaps, lane jumps or sharp direction snaps.
- [ ] Cars keep the city's drive side; signal arms reach over the lanes on either drive side.
- [ ] Parked cars and carts fill free bays without double booking.

**People**

- [ ] Walkers use the sidewalks on both sides and cross at corners, never down the middle of the street; doors
      open onto the sidewalk; T-junctions connect.
- [ ] Crowd routes avoid private interiors; park resting spots stay off paths.
- [ ] Everyone in a room can walk out past the others (bedrooms, venue staff).

**Map and buildings**

- [ ] No overlapping or underground buildings; parts filed under their smallest shell; parts buried in a sibling
      hidden.
- [ ] Landmarks stay inside their footprints with the entrance facing the street.
- [ ] Hills come from elevation data where the city has relief, never flat ground.
- [ ] Every size and location is real: buildings, hills and far features (a volcano, a coast, a river) at their
      measured size, height, distance and bearing from the centre, never moved closer to fit the view.
- [ ] Natural features carry real surface texture (a volcano is rock and ash, not one flat colour).

**Time, light and weather**

- [ ] The session starts at its stated time with the morning still ahead.
- [ ] Clouds drift at real wind speed and stay calm at high playback speeds.
- [ ] Water at night mirrors lamps and windows and stays dark between them; the city's signature light shows.

**Budgets and honesty**

- [ ] The compiled Simfile stays well under 1 MB; large map data goes in sidecar files.
- [ ] First live tick within budget and no load task over 50 ms (split big JSON parses).
- [ ] A real place name only ever sits on its real map, never on a generic grid.
- [ ] Nothing estimated is shown as measured: a missing value says so.
- [ ] No city names in shared code.
