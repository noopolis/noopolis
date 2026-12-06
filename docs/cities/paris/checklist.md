# Paris Real-City Fidelity Checklist Status

Adapted from `/Users/apresmoi/Documents/noopolis-org/noopolis/docs/city-fidelity.md`. Items marked `[~]` have complete research/specifications in this pack and are ready for implementation; `[ ]` items require build-time baking, calibration, or remaining research noted under Gaps.

---

## 1. Map, baked once

- [ ] **OpenStreetMap baked once into a compact file (fetch, bake, settle scripts); the app never calls OSM.**
  - *Covered:* Tile strategy, origin (`48.85341, 2.34880`), and Overpass raw counts verified (`research.md` Section 1).
  - *Remains:* Write `paris-map-fetch.ts`, `paris-map-bake.ts`, `paris-map-settle.ts`, and verify baked JSON size and sidewalk/tree pruning.
- [~] **Extent chosen around the historic centre, small enough for the size and load budgets.**
  - *Covered:* Primary extent `48.8405, 2.3280, 48.8685, 2.3775` (3.63 x 3.11 km, 15,645 buildings+parts, below Amsterdam's 17,292) plus tighter fallback `48.8430, 2.3280, 48.8685, 2.3720` (13,109 buildings+parts) and Eiffel-corridor alternative (`research.md` Section 1).
  - *Remains:* Design exact organic clip polygon (analogous to Singelgracht) once raw OSM tiles are fetched.
- [ ] **Every building footprint with height or levels; building parts filed under the right outline.**
  - *Remains:* Audit Paris OSM `height`, `building:levels`, `roof:shape=mansard`, and `start_date` coverage once fetched (Paris cadastre import is thorough on footprints, but `start_date` coverage is partial and needs geometry fallback).
- [ ] **No overlapping buildings (overlap test passes at zero), no underground buildings drawn.**
  - *Remains:* Run `settle` pass and verify zero overlaps; confirm underground Les Halles / Chatelet-Les Halles subterranean malls and Metro halls (`layer < 0` or `location=underground`) are stripped cleanly.
- [ ] **Roads with widths and lanes, footways, cycleways, alleys, squares and bridges.**
  - *Covered:* Overpass count flagged 22,868 raw highway ways (3x Amsterdam) due to granular mapped sidewalks/crossings.
  - *Remains:* Build sidewalk deduplication / simplification in `paris-map-bake.ts` so road network fits budget.
- [ ] **Water: rivers, canals, lakes and quays; land cover: parks, trees, plazas.**
  - *Covered:* Seine channels around Ile de la Cite and Ile Saint-Louis, Canal Saint-Martin / Bassin de l'Arsenal south basin, 13,462 raw trees counted.
  - *Remains:* Verify Bassin de l'Arsenal lock/water polygons and tree thinning budget in bake.
- [ ] **Rail, tram and metro tracks on their real alignment; stations and stops.**
  - *Covered:* Metro 1/4/7/11/14, RER A/B/C/D, Gare de Lyon and Gare d'Austerlitz surface alignments identified (`research.md` Section 5).
  - *Remains:* Decide whether underground Metro/RER tracks are omitted from 3D surface mesh (like Amsterdam tunnels) or exposed in a transit-overlay / cutaway mode; verify Line 5 Viaduc d'Austerlitz elevated alignment.
- [~] **Districts and neighbourhoods named; places take real buildings by address or landmark.**
  - *Covered:* Complete table of arrondissements (1er-6e, edges of 11e-13e), official administrative quartiers, and vernacular neighbourhoods (`research.md` Section 2).
  - *Remains:* Bind society places to real Paris addresses / OSM building IDs once map is baked.
- [ ] **OSM attribution shown in the map.**
  - *Remains:* Wire `PARIS_ATTRIBUTION` into map format and UI.

## 2. Look

- [~] **A city skin with local facade materials, roof shapes and colours, checked against reference photos.**
  - *Covered:* 20 Wikimedia Commons photos downloaded in `references/` with licences in `references/sources.txt`; 40+ measured hex values in `colours.md` covering Lutetian limestone, standing-seam zinc roofs, Angers slate, Place des Vosges brick, terracotta mitrons, and Seine water.
  - *Remains:* Implement `packages/registry/skins/paris/` and Paris facade/mansard procedural shaders; verify zinc roof shader reads clearly from above (not too dark).
- [~] **Street furniture, lamps and trees in the local style.**
  - *Covered:* Real dimensions and measured colours for Wallace fountains (2.71 m), Morris columns (3.6-4.5 m), Guimard Metro entrances, Bouquinistes boxes (2.00 x 0.75 m), Bancs Davioud (2.25 m), candelabres, bollards, and blue enamel street plaques (`research.md` Section 8).
  - *Remains:* Author 3D kit geometry (`paris-streetscape.ts`, `paris-detail-furniture.ts`) and check OSM tag coverage for fountains/kiosks/entrances.
- [~] **Night lighting: street lamps, lit windows, local signature light.**
  - *Covered:* Five-layer "Ville Lumiere" night signature defined (monument floodlighting, Louvre Pyramid glow, cafe/Rivoli arcade strips, Bateaux-Mouches searchlights, Guimard globes + green pharmacy crosses) with measured night hexes from `04-louvre-pyramid-night.jpg`, `05-hotel-de-ville.jpg`, `10-gare-de-lyon.jpg`.
  - *Remains:* Implement Paris night lightmap baker and moving Seine boat searchlight beams.
- [ ] **Water reflections at night that stay dark between lights.**
  - *Remains:* Calibrate Seine night water shader against Pont Neuf / Conciergerie floodlighting and dark inter-bridge river bands.
- [~] **Weather climate preset calibrated to weather records.**
  - *Covered:* Paris-Montsouris (WMO 07156) 1991-2020 monthly normals for Tmean, Tmin, Tmax, precip mm, rain days, humidity, wind, and fog days (`research.md` Section 7).
  - *Remains:* Run Simfile weather calibration script to fit `range`, `fronts`, `frontHours`, `frontRate`, `cells`, `cellRate`, `convection`, `drizzle`, and `fog` arrays for `parisClimate` in `weather-climate.ts`.

## 3. Landmarks

- [~] **City's top landmarks built bespoke, outside and inside, at real dimensions, from freely licensed reference photos and plans.**
  - *Covered:* 10 landmarks specified with exact dimensions, materials, and multi-floor interior programs (`research.md` Section 3): Notre-Dame, Sainte-Chapelle, Louvre + Pyramid, Hotel de Ville, Pont Neuf, Centre Pompidou, Conciergerie, Saint-Eustache, Gare de Lyon, and Forum des Halles Canopee. Freely licensed photos downloaded for 9 of 10.
  - *Remains / Gaps:*
    1. **French Freedom of Panorama gap:** Close-up freely licensed exterior photos of post-1955 copyrighted works (Centre Pompidou by Piano/Rogers, Louvre Pyramid daylight close-up by I.M. Pei, La Canopee by Berger/Anziutti) are restricted on Wikimedia Commons. We included a compliant Marais street view showing Pompidou's blue ducts (`07-centre-pompidou-street.jpg`) and dusk/night Louvre Pyramid panoramas (`03`, `04`), but full close-up Pompidou red/green/yellow pipe photos and a Canopee photo remain absent from the free-licence pack.
    2. **Scaled architectural floor plans** (PDF/SVG/measured room dimensions) for interior walls of Notre-Dame, Louvre wings, Hotel de Ville, Conciergerie, and Saint-Eustache still need to be sourced from public-domain historical plates (e.g., Viollet-le-Duc / Gallica BnF).
    3. Build `paris-landmark-*.ts` exterior and interior geometry modules.
- [~] **Each landmark's interior program with walkable spots and fixtures inside walls.**
  - *Covered:* Floor-by-floor room lists and key fixtures defined in `research.md` Section 3.
  - *Remains:* Translate into `LandmarkPlan` code and verify clearance/walkability tests.

## 4. Interiors

- [~] **Local housing typologies with real room programs.**
  - *Covered:* Full architectural programs, era rules, and geometry fallbacks for Haussmann immeuble de rapport (with 2e etage noble and 6e chambres de bonne), Faubourg pre-Haussmann townhouse, Hotel particulier (entre cour et jardin), and Post-Haussmann/HBM (`research.md` Section 4).
  - *Remains:* Implement `paris-homes.ts` and `skin-paris-interiors.ts` (including Point de Hongrie parquet, cabochon tiles, tomettes).
- [ ] **Variants seeded by building data, never random per render; finishes in the skin.**
  - *Remains:* Implement deterministic seed logic and add `paris-homes.test.ts`.
- [ ] **Furniture inside rooms, aligned to walls, in scale; residents stand in sensible rooms.**
  - *Remains:* Verify furniture placement against Haussmann en-enfilade salons and tight chambres de bonne cells.

## 5. Transport

- [~] **Real lines and services: metro, RER, main-line trains, buses, river boats.**
  - *Covered:* Metro 1/4/7/11/14 (plus edge lines 5/8/10), RER A/B/C/D, TGV Duplex + Transilien R at Gare de Lyon, central RATP bus routes, and Batobus / Bateaux-Mouches / Vedettes du Pont Neuf / peniches (`research.md` Section 5).
  - *Remains:* Confirm exact Batobus hull length/beam (proprietary; estimated ~15-20 m x 5-6 m) and whether any tram line should be omitted cleanly (no Paris tramway enters this central extent; nearest is T3a/T3b on the Marechaux ring).
- [~] **Vehicles in real liveries and dimensions, checked against photos.**
  - *Covered:* Exact car counts and dimensions for MP 05, MP 14 (5/6/8-car), MF 77, MI 09, MI 79, Z 20500, TGV Duplex, Bluebus 12, and Seine vessels; measured hexes from `18-seine-batobus.jpg`, `19-ratp-mp14.jpg`, `20-ratp-bus-idfm.jpg`.
  - *Remains / Gaps:* Need freely licensed reference photos specifically for **legacy RATP jade-green (`#00AA91`) livery** (MP 05 / RATP bus), **RER A MI 09**, **RER B MI 79**, and **TGV Duplex Carmillon** to sample their exact photo hexes before coding `train-sets.ts` entries.
- [~] **Main station built with platforms, sheds and correct contrast so trains read clearly.**
  - *Covered:* Gare de Lyon (67 m clock tower, Hall 1 & Hall 2 glass-and-iron sheds ~220 m x 95 m) fits inside the primary extent (`research.md` Sections 1 and 3.9).
  - *Remains:* Measure exact OSM track/shed spans for Gare de Lyon (and Gare d'Austerlitz) once tiles are fetched; build shed glass vaults and train contrast tuning.
- [ ] **Vehicles sit on the tracks and turn smoothly.**
  - *Remains:* Build `paris-map-trains.ts`, bus routing on Rue de Rivoli / Boulevards, and Seine boat fairway routing around both islands.

## 6. Budgets

- [ ] **First map under 0.7 s, first live tick under 1.5 s, no main-thread task over 50 ms at 1x.**
  - *Remains:* Run `measure-loading.ts` and add `paris-load-budget-browser.test.ts` and `paris-long-tasks-browser.test.ts` after map bake.
- [ ] **Compiled Simfile under 1 MB.**
  - *Remains:* Verify compiled size; primary risk is Paris's 22,868 raw highway ways and 13,462 trees (mitigation plan in `research.md` Section 1).
- [ ] **No new test failures against main; screenshots before and after for every section.**
  - *Remains:* Implementation phase.

## 7. Population (after Simfile cohorts land)

- [ ] **Neighbourhood statistics baked once (households, ages, jobs) for cohorts.**
  - *Remains:* Source INSEE IRIS / arrondissement-level census tables (1er-6e, 11e-13e) for households, age brackets, and jobs (especially high office/retail/tourism job density in 1er-4e vs. residential 5e/6e/12e).
- [ ] **Era-appropriate instruments (a journey planner for modern cities).**
  - *Remains:* Wire Paris Metro/RER/Bus/Batobus journey planner (IDFM-style routing).
