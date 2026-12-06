# Tokyo City-Fidelity Checklist Status

Mapped directly against `/Users/apresmoi/Documents/noopolis-org/noopolis/docs/city-fidelity.md`. Items marked `[x]` are fully specified in this research pack (`research.md`, `colours.md`, `references/`); items marked `[~]` are partially researched or have an existing placeholder in Noopolis; items marked `[ ]` require implementation, OSM baking, or additional data collection.

## 1. Map, baked once

- [ ] **OpenStreetMap baked once into a compact file (fetch, bake, settle scripts); the app never calls OSM.**
  - *Status:* Not yet fetched or baked. Public Overpass API mirrors returned 502/504 timeouts during sizing tests.
  - *Gap:* Need `tokyo-map-fetch.ts`, `tokyo-map-bake.ts`, `tokyo-map-settle.ts`, and a real OSM count/overlap audit (especially Japan MLIT PLATEAU-imported `building:part` trees, which can be very detailed in Chiyoda/Chuo and may require part-simplification to stay under ~18k buildings).
- [x] **Extent chosen around the historic centre, small enough for the size and load budgets below.**
  - *Covered:* Option A recommended (`35.6680, 139.7460, 35.7005, 139.7810`, 3.16 x 3.60 km, clipped along Edo moats/rivers; ~2.1 km^2 open Palace/park buffer keeps building count near Amsterdam's 17k target). Compared against Asakusa and Shibuya.
- [ ] **Every building footprint with height or levels; building parts filed under the right outline.**
  - *Gap:* Must verify OSM `height` / `building:levels` coverage in Chiyoda and Chuo (expected high due to PLATEAU imports) and check how tall towers (150-200 m in Marunouchi/Otemachi) interact with Noopolis street-engine camera framing.
- [ ] **No overlapping buildings (the overlap test passes at zero), no underground buildings drawn.**
  - *Gap:* Tokyo has massive underground malls (Yaesu Chikagai, Marunouchi/Otemachi concourses, Ginza underground passages). Bake script must strictly filter `location=underground` and `layer < 0` (including underground station halls).
- [ ] **Roads with widths and lanes, footways, cycleways, alleys, squares and bridges.**
  - *Gap:* Must decide how to handle elevated **Shuto Expressway** viaducts (notably over Nihonbashi River and Edobashi JCT) so elevated motorways do not visually smother streets or Nihonbashi Bridge.
- [~] **Water: rivers, canals, lakes and quays; land cover: parks, trees, plazas.**
  - *Covered:* Imperial Palace moats (Uchibori, Wadakurabori, Hibiya-bori, Sakuradabori, Otebori), Nihonbashi River, Kanda River, Hibiya Park, Kokyo Gaien, East Gardens, and Tokyo Station Ekimae Plaza identified.
  - *Gap:* Needs OSM water polygon bake + quay/ishigaki stone-wall slope geometry.
- [~] **Rail, tram and metro tracks on their real alignment; stations and stops.**
  - *Covered:* All JR surface/elevated tracks (Yamanote, Chuo, Keihin-Tohoku, Tokaido, Tokaido & Tohoku Shinkansen) and 8+ subway lines mapped, including Ochanomizu's daylight Marunouchi Line bridge.
  - *Gap:* Needs OSM rail extraction separating elevated viaducts (`layer=1`/`bridge=yes`) from underground subway tunnels (`tunnel=yes`/`layer < 0`).
- [x] **Districts and neighbourhoods named; places take real buildings by address or landmark.**
  - *Covered:* 2 wards (Chiyoda-ku, Chuo-ku), 6 districts, and real *chome* subdivisions listed in `research.md`.
- [ ] **OSM attribution shown in the map.**
  - *Gap:* Wired during map-format creation (`TOKYO_ATTRIBUTION`).

## 2. Look

- [~] **A city skin with the local facade materials, roof shapes and colours, checked against reference photos.**
  - *Covered:* Existing placeholder `packages/registry/skins/tokyo/entry.json` found in repo; full measured sRGB palette from 19 Wikimedia Commons photos documented in `colours.md` and `research.md`.
  - *Gap:* Need full Tokyo artSet shader/material implementation, ceramic-tile facade textures, curtain-wall towers, and *kawara* pitched roofs.
- [~] **Street furniture, lamps and trees in the local style.**
  - *Covered:* Dimensions and colours for concrete *denchu* utility poles (backstreets only; buried on Marunouchi/Ginza arterials), vending machines, koban, tenji yellow tactile paving, guardrails, street lamps, and 4 tree species (ginkgo, zelkova, black pine, sakura).
  - *Gap:* 3D solid builders (`tokyo-streetscape.ts`) and overhead-wire span generation not yet built.
- [~] **Night lighting: street lamps, lit windows, local signature light.**
  - *Covered:* Four signature light layers specified with measured emissive hexes: vending machines (`#e8f6ff`), yokocho *chochin* lanterns (`#f5a631`, `#e04628`), vertical *kanban* signs, and 24 h *konbini* strips, plus Tokyo Station warm floodlighting.
  - *Gap:* Requires district/street-keyed night light emitter (analogous to `amsterdam-red-light.ts`).
- [~] **Water reflections at night that stay dark between lights.**
  - *Covered:* Imperial Palace moats and Kanda/Nihonbashi rivers selected specifically for wide dark reflective surfaces bordering bright Marunouchi/Otemachi towers.
  - *Gap:* Must verify dark moat reflection shader tuning against unlit Palace forest silhouettes.
- [~] **Weather climate preset for the city calibrated to its weather records.**
  - *Covered:* Complete 12-month JMA Tokyo (47662, 1991-2020) observed normals compiled (mean/max/min T, diurnal range, rainfall, rain days, humidity, wind speed, fog days, seasonal monsoon wind shift).
  - *Gap:* Need to run 10-year Simfile calibration loop (per `docs/weather.md`) to fit `fronts`, `frontHours`, `frontRate`, `cells`, `cellRate`, `convection`, `drizzle`, and `fog` arrays, AND decide whether to extend `ClimatePreset.prevailing` from a single scalar angle to a seasonal curve to represent Tokyo's winter NNW / summer S monsoon reversal. Also need JMA hourly rain-hours normal (not in summary table; available from JMA AMeDAS daily/hourly CSV).

## 3. Landmarks

- [~] **The city's top landmarks built bespoke, outside and inside, at real dimensions, from freely licensed reference photos and plans kept with their sources and licences.**
  - *Covered:* 9 primary landmarks inside Option A specified with real dimensions, materials, coordinates, and 19 freely licensed Wikimedia Commons photos (`references/` + `sources.txt`), plus comparison specs for Senso-ji, Skytree, Tokyo Tower, and Shibuya Crossing.
  - *Gap:* Detailed architectural floor plans (scaled CAD/plan drawings) are still needed for Bank of Japan's exact linear wing lengths, Ginza Wako's irregular curved corner dimensions, and Tokyo Station's exact platform-shed truss geometry. No 3D landmark builders written yet.
- [~] **Each landmark's interior program with walkable spots and fixtures inside walls.**
  - *Covered:* Real interior room programs written for all 9 primary landmarks (e.g., Tokyo Station rotundas and hotel corridor, Meiji Seimei Kan Marble Sales Hall & Allied Council room, Bank of Japan Banking Hall & Vault, Kabuki-za auditorium + *mawari-butai* + *hanamichi*, International Forum 60 m atrium skybridges, Palace *masugata* gates).
  - *Gap:* Procedural `LandmarkPlan` + fixture builders not yet implemented.

## 4. Interiors

- [~] **Local housing typologies with real room programs.**
  - *Covered:* 5 Tokyo typologies (*machiya*/*kanban-kenchiku*, *nagaya*, 1K/1LDK *manshon*, 2LDK/3LDK family *manshon*, *ikkodate* urban detached house) specified using *Edoma* tatami modules (`0.88 x 1.76 m`) with deterministic era/shape selection rules.
  - *Gap:* `tokyo-homes.ts` footprint-grid room allocator and Japanese interior furniture kit (tatami mats, *kotatsu*, *genkan* step, *unit bath*, sliding *fusuma*/*shoji* screens, *oshiire* closets) not yet built.
- [ ] **Variants seeded by building data, never random per render; finishes in the skin.**
  - *Gap:* Implementation step.
- [ ] **Furniture inside rooms, aligned to walls, in scale; residents stand in sensible rooms.**
  - *Gap:* Implementation step.

## 5. Transport

- [~] **Real lines and services: tram, bus, metro, suburban and main-line trains, ferries where they exist.**
  - *Covered:* JR Yamanote, Chuo Rapid, Keihin-Tohoku, Tokaido/Ueno-Tokyo, Tokaido & Tohoku Shinkansen, 8 Tokyo Metro/Toei subway lines, Toei buses, taxis, *mamachari* bikes, and Nihonbashi water bus documented.
  - *Gap:* No tram line runs inside Option A (Tokyo's sole remaining streetcar, Toden Arakawa Line, is 4 km north; note existing `skin/tokyo` lists `Toden tram` as a generic label). Multi-level elevated JR viaduct rendering + station deck separation need design.
- [~] **Vehicles in their real liveries and dimensions (cars per train, length, height), checked against photos.**
  - *Covered:* Real car lengths, widths, heights, formations, and photo-checked liveries documented for N700S, E5, E235-0, E233-0, E233-1000, and Tokyo Metro 1000/2000/13000/15000/16000/17000/18000 series.
  - *Gap:* Need 3D train mesh definitions in `@noopolis/model` (`trainModels` currently only holds 5 European trains) and Shinkansen streamlined nose geometry (15 m E5 nose, dual-wing N700S nose).
- [~] **Main station built with platforms, sheds and correct contrast so trains read clearly.**
  - *Covered:* Tokyo Station platform layout documented (14 elevated conventional + 10 Shinkansen tracks behind the 335 m Marunouchi brick facade).
  - *Gap:* Contrast tuning for white N700S and stainless JR cars against concrete viaduct decks and grey platform canopies; Yaesu GranRoof sail canopy optional detail.
- [ ] **Vehicles sit on the tracks and turn smoothly.**
  - *Gap:* Implementation step; check tight Ochanomizu curves and 400 m 16-car Shinkansen articulation on platform approaches (may scale scenic Shinkansen consists to 8-10 cars if curves clip, or keep real 10-car E5 / 16-car N700S on the straight Tokyo Station spine).

## 6. Budgets

- [ ] **First map under 0.7 s and first live tick under 1.5 s (static build, M-series Mac), no main-thread task over 50 ms at 1x.**
  - *Gap:* Unmeasured until baked; PLATEAU building-part count in Chiyoda/Chuo is the top budget risk to audit first.
- [ ] **Compiled Simfile under 1 MB.**
  - *Gap:* Unmeasured until baked.
- [ ] **No new test failures against main; screenshots before and after for every section.**
  - *Gap:* Implementation step.

## 7. Population (after Simfile cohorts land)

- [~] **Neighbourhood statistics baked once (households, ages, jobs) for cohorts.**
  - *Covered:* 2020 Japan Census ward totals gathered for Chiyoda-ku (66.7k night / 903.8k day) and Chuo-ku (169.2k night / 633.4k day).
  - *Gap:* Need *cho-cho-moku* (chome-level) age-band, household-size, and industry/job tables from Japan e-Stat (2020 Population Census & 2021 Economic Census) to model the dramatic weekday commuter inflow into Marunouchi/Otemachi.
- [ ] **Era-appropriate instruments (a journey planner for modern cities).**
  - *Gap:* JR/Tokyo Metro journey planner (Suica/IC transfer graph) once cohort instruments land.
