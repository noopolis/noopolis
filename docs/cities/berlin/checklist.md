# Berlin Real-City Fidelity Checklist Status

Adapted from `/Users/apresmoi/Documents/noopolis-org/noopolis/docs/city-fidelity.md`.
Items below distinguish what this **research pack covers** (`[x]` researched / specified) from what **remains for the build, calibration, and verification stages** (`[ ]`), plus explicit open gaps.

## 1. Map, baked once

- [ ] OpenStreetMap baked once into a compact file (`berlin-map-fetch.ts`, `berlin-map-bake.ts`, `berlin-map-settle.ts`); the app never calls OSM. *(Build step; bulk OSM fetch intentionally deferred per brief.)*
- [x] **Extent chosen around the historic centre:** `[52.5065, 13.3660, 52.5320, 13.4210]` (`3.73 km x 2.84 km`, `9,826` building/part ways vs Amsterdam's `17,292`). Validated via Overpass count test.
- [ ] Every building footprint with height or levels; building parts filed under the right outline. *(Build step; verified top 9 landmark OSM `name` / `height` / `building:levels` tags via Overpass, noting several monuments like Altes Museum and Rotes Rathaus rely on `building:part` heights or bespoke landmark heights.)*
- [ ] No overlapping buildings (overlap test passes at zero), no underground buildings drawn. *(Build step; critical in Berlin due to extensive underground U-Bahn/S-Bahn stations and Hauptbahnhof subterranean halls.)*
- [ ] Roads with widths and lanes, footways, cycleways, alleys, squares and bridges. *(Build step; Overpass shows `16,216` raw highway ways, so bake script needs footway/cycleway simplification.)*
- [ ] Water: rivers, canals, lakes and quays; land cover: parks, trees, plazas. *(Spree river, Spreekanal/Kupfergraben, Lustgarten, Tiergarten east edge, Monbijoupark identified; `9,200` raw tree nodes need thinning policy in bake.)*
- [ ] Rail, tram and metro tracks on their real alignment; stations and stops. *(All lines and `962` railway ways / `457` PT nodes sized; need tunnel filtering for U-Bahn and Nord-Sued S-Bahn while keeping elevated Stadtbahn viaduct and surface trams.)*
- [x] **Districts and neighbourhoods named; places take real buildings by address or landmark:** 6 Mitte districts mapped to historic quarters and LOR Planungsraeume, with real-building place assignments in `research.md`.
- [ ] OSM attribution shown in the map. *(Build step.)*

## 2. Look

- [x] **Local facade materials, roof shapes and colours checked against reference photos:** Measured in `colours.md` from 20 Wikimedia Commons photos; audited existing `skin-berlin.ts` and listed real-map deltas (stone-grey Altbau stucco, sandstone, Plattenbau concrete, deeper Spree water).
- [x] **Street furniture, lamps and trees in the local style:** Specified gas lanterns (`Aufsatzleuchte` BAMAG U7, `Schinkelleuchte`, `Reihenleuchte`, `Haengeleuchte`), boulevard LED poles, `Berliner Gehwegplatten` (`35 x 35 cm`), `BVG Haltestelle`, `U`/`S` portals, `Litfasssaeule`, `Ampelmann`, and `Tilia` lindens.
- [x] **Night lighting specified:** Fernsehturm red aviation beacons and lit sphere, Reichstag illuminated glass dome, warm monument floodlighting, `2,700 to 3,000 K` gas-lantern residential streets, BVG yellow transit and Spaeti windows. *(Shader/backdrop implementation remains for build step.)*
- [x] **Water reflections at night spec:** Dark Spree base (`#0f1722`) between vertical golden light reflections, verified against `references/20-berlin-night-dom.jpg`. *(Rendering verification remains for build step.)*
- [x] **Weather climate normals collected:** Full 1991-2020 DWD Berlin-Tempelhof (station `00433`) monthly normals, 1996-2020 rain hours, 1991-2008 fog days, and 1991-2020 8-sector wind rose computed from primary DWD CDC data. *(Remaining: run 10-year WGEN calibration loop and add `berlinClimate` + test in `weather-climate.ts`.)*

## 3. Landmarks

- [x] **Top 9 landmarks specified at real dimensions with freely licensed reference photos:** Brandenburger Tor, Reichstag, Fernsehturm, Berliner Dom, Rotes Rathaus, Altes Museum, Berlin Hauptbahnhof, Bahnhof Friedrichstrasse, Konzerthaus/Gendarmenmarkt. All 20 photos saved in `references/` with licences in `references/sources.txt`.
- [x] **Interior programs drafted for all 9 landmarks** (plenary hall & dome ramp, sanctuary & organ loft, rotunda, concert shoebox hall, multi-level train halls, Wappensaal/Festsaal, observation sphere). *(Remaining: 3D mesh builders, interior fixture geometry, walkable-spot tests, and scaled floor plans for detailed room partitioning.)*

## 4. Interiors

- [x] **Local housing typologies with real room programs and era rules:** Gruenderzeit Altbau (`Vorderhaus`, `Seitenfluegel`, `Hinterhof`, `Berliner Zimmer`), GDR Plattenbau `WBS 70` (`6x6 m` grid, internal wet cell, loggia), and Postwar / `Kritische Rekonstruktion` infill, with deterministic year/geometry rules for `berlin-homes.ts`.
- [ ] Variants seeded by building data, never random per render; finishes in the skin. *(Build step.)*
- [ ] Furniture inside rooms, aligned to walls, in scale; residents stand in sensible rooms. *(Build step.)*

## 5. Transport

- [x] **Real lines and services catalogued:** S-Bahn Stadtbahn (`S3/S5/S7/S9`), Nord-Sued (`S1/S2/S25/S26`), U-Bahn (`U2/U5/U6/U8`), Trams (`M1/M2/M4/M5/M6/M8/12`), Buses (`100/200/300/245/147`), Regional (`RE1/RE2/RE7/RE8/RB23`), ICE/IC, Spree boats.
- [x] **Vehicles in real liveries and dimensions checked against photos:** `sbahn-br481`, `sbahn-br484`, `db-ice-3neo` (already in `train-sets.ts`), `db-ice-4`, `odeg-desiro-hc`, `db-twindexx`, `bvg-flexity-f8z`, `bvg-gt6n`, `bvg-enviro500`, `bvg-ubahn-h`, `bvg-ubahn-ik`. *(Remaining: add new train/tram/bus models to `train-sets.ts` and `skin-berlin`.)*
- [x] **Main stations specified:** Berlin Hauptbahnhof (crossing glass vault + office brackets + 3 levels) and Bahnhof Friedrichstrasse (historic arched viaduct shed) documented with photos and platform/contrast guidance. *(Remaining: custom station shed meshes and elevated Stadtbahn viaduct geometry.)*
- [ ] Vehicles sit on the tracks and turn smoothly. *(Build step; note Berlin's elevated Stadtbahn viaduct requires non-zero track height `TRACK_Y` above street crossings.)*

## 6. Budgets

- [ ] First map under `0.7 s`, first live tick under `1.5 s`, no main-thread task over `50 ms` at 1x, compiled Simfile under `1 MB`, no new test failures, before/after screenshots. *(Build & browser benchmark step; building count of `9,826` is well below Amsterdam's `17,292`, giving strong headroom.)*

## 7. Population (after Simfile cohorts land)

- [ ] Neighbourhood statistics baked once (households, ages, jobs) for cohorts. *(Gap: Amt fuer Statistik Berlin-Brandenburg LOR Planungsraum demographic/job CSVs for the 8 overlapping PLRs are identified as the official source in `research.md`, not yet downloaded or parsed.)*
- [ ] Era-appropriate instruments (VBB/BVG journey planner for modern Berlin). *(Build step.)*

## Remaining Unknowns and Gaps to Resolve During Build

1. **Elevated Stadtbahn viaduct rendering:** Unlike Amsterdam's ground-level rail berm, Berlin's Stadtbahn runs on brick viaduct arches (`+6 to +10 m`) with streets passing underneath; the street engine needs viaduct deck/arch support and elevated `TRACK_Y` clearance.
2. **DWD Tempelhof post-2008 fog days:** Station `00433` stopped logging manual `NEBEL` after Tempelhof Airport closed in Oct 2008 (`1991-2008` gives `18.2 d/yr`); cross-check against Berlin-Tegel (`00427`) or BER/Schoenefeld (`00427`/`00420`) automated visibility (`< 1 km`) if a strict `1991-2020` fog series is needed.
3. **Bespoke floor plans for landmark interiors:** Public architectural floor-plan drawings (especially for Rotes Rathaus, Reichstag, and Berliner Dom) were not downloaded as SVGs; room programs are specified in `research.md`, and exact partition coordinates should be derived from the baked OSM footprints and inner courtyard rings.
4. **OSM `start_date` coverage in Mitte:** Need to measure exact percentage of residential buildings carrying `start_date` during the bulk bake to tune the geometry/district fallback heuristics in `berlin-homes.ts`.
5. **LOR cohort statistics:** Download and parse Amt fuer Statistik Berlin-Brandenburg LOR Planungsraum tables (`01100103` to `01100415`) once Simfile cohorts are wired.
6. **Museumsinsel secondary landmarks:** Humboldt Forum, Bode-Museum, Neues Museum, Alte Nationalgalerie, and Pergamonmuseum are mapped as OSM parts in Phase 1; bespoke facades/interiors beyond Altes Museum remain optional follow-up work.
