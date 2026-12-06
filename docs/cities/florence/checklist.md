# Florence City Fidelity Checklist Status

Mapped directly against `/Users/apresmoi/Documents/noopolis-org/noopolis/docs/city-fidelity.md`. Legend: `[x]` covered by this research pack (ready for implementation); `[~]` partially covered (data gap or calibration work noted); `[ ]` implementation/testing step not yet executed.

## 1. Map, baked once

- [ ] OpenStreetMap baked once into a compact file (fetch, bake, settle scripts); the app never calls OSM. *(Not fetched yet; Overpass count-only sizing verified on `maps.mail.ru` mirror because `overpass-api.de` returned HTTP 502 during probing.)*
- [x] Extent chosen around the historic centre, small enough for the size and load budgets below. *(BBox `43.7575,11.2360,43.7845,11.2735` clipped to the Viali di Circonvallazione + Oltrarno walls; ~10,840 raw buildings, ~7,500 to 8,500 clipped, well below Amsterdam's 17,292.)*
- [~] Every building footprint with height or levels; building parts filed under the right outline. *(MAJOR GAP IDENTIFIED: only 12 OSM ways carry `height`, 1,152 carry `building:levels`, 22 carry `roof:shape`, and 162 are `building:part`. Must either join Regione Toscana GEOscopio DB Topografico 1:2,000 CC BY 4.0 eave heights during the bake or synthesize heights deterministically by typology and zone. 819 courtyard multipolygons need clean hole handling.)*
- [ ] No overlapping buildings (the overlap test passes at zero), no underground buildings drawn. *(To verify once baked and settled; check underground SMN pedestrian passages and Fortezza/station sub-levels.)*
- [~] Roads with widths and lanes, footways, cycleways, alleys, squares and bridges. *(7,833 OSM `highway` ways verified present; exact `width`/`lanes` tag completeness in medieval alleys remains to be audited on full fetch.)*
- [~] Water: rivers, canals, lakes and quays; land cover: parks, trees, plazas. *(Arno, 6+ bridges, Boboli north edge, and 12,477 OSM tree nodes verified; verify Arno multipolygon continuity and check whether Boboli tree density needs thinning to stay under load/size budgets.)*
- [x] Rail, tram and metro tracks on their real alignment; stations and stops. *(264 rail/tram ways, 26 tram stops, 230 bus stops, 43 rail platforms verified in OSM. Note: T2 was extended to Piazza San Marco in Jan 2025; verify OSM has the latest VACS loop track and marks the old `Unita` stop inactive.)*
- [x] Districts and neighbourhoods named; places take real buildings by address or landmark. *(4 historic quartieri and 12 neighbourhoods mapped with centroids and anchor buildings in `research.md`.)*
- [x] OSM attribution shown in the map. *(Standard ODbL attribution; add Regione Toscana CC BY 4.0 attribution if GEOscopio heights are joined.)*

## 2. Look

- [x] A city skin with the local facade materials, roof shapes and colours, checked against reference photos. *(18 verified Wikimedia Commons photos in `references/`, measured hex palette and skin tokens in `references/colours.md`.)*
- [~] Street furniture, lamps and trees in the local style. *(Visual specs documented for wall-mounted *lanterne*, Lungarno *lampioni*, *pietra serena* bollards, *panca di via*, *persiane*, cypresses/plane trees. GAP: OSM only maps 338 `street_lamp` nodes in the bbox, so procedural street-lamp placement is required.)*
- [x] Night lighting: street lamps, lit windows, local signature light. *(Warm 2200 to 2700 K *lanterne*, monument floodlighting on Duomo dome, Palazzo Vecchio tower, Ponte Vecchio, and SMN canopy cove lighting documented and measured from `18-ponte-vecchio-night.jpg`.)*
- [x] Water reflections at night that stay dark between lights. *(Verified from `18-ponte-vecchio-night.jpg`: `#080703` dark water between `#6d3e05` to `#d29a2f` vertical Lungarno/Ponte Vecchio streaks.)*
- [~] Weather climate preset for the city (temperature, rain, fog, wind) calibrated to its weather records. *(1991 to 2020 WMO/AM/LaMMA monthly normals for Firenze Peretola LIRQ gathered in `research.md`. REMAINS UNKNOWN: exact daily LIRQ series needed to calibrate `fronts`, `frontRate`, `cells`, `convection`, `drizzle`, and `fog` generator rates, plus exact monthly fog-day counts and whether `ClimatePreset` should support Florence's bimodal W-summer / E-winter wind reversal.)*

## 3. Landmarks

- [x] The city's top landmarks built bespoke, outside and inside, at real dimensions, from freely licensed reference photos and plans kept with their sources and licences. *(10 landmarks specified in `research.md` with OSM IDs, real heights/footprints, materials, and freely licensed exterior photos in `references/`; REMAINS UNKNOWN: exact CAD/scaled architectural floorplans for interior bay dimensions of Uffizi, Palazzo Pitti, and SMN ticket hall.)*
- [~] Each landmark's interior program (halls, chapels, galleries) with walkable spots and fixtures inside walls. *(Room-by-room floor programs and key fixtures specified for all 10 landmarks in `research.md`; exact room coordinate polygons remain to be laid out against baked OSM footprints.)*

## 4. Interiors

- [x] Local housing typologies with real room programs (Renaissance palazzo, medieval casa-torre, casa a schiera, plus 19th-c palazzina). *(Room programs, floor heights, and geometry-based classification rules specified in `research.md`.)*
- [~] Variants seeded by building data, never random per render; finishes in the skin. *(Finishes specified in `research.md`; because OSM has only 4 `start_date` tags, seeding must rely on footprint area, aspect ratio, courtyard hole presence, zone, and building index.)*
- [ ] Furniture inside rooms, aligned to walls, in scale; residents stand in sensible rooms. *(Implementation and visual verification step.)*

## 5. Transport

- [x] Real lines and services: tram (T1, T2), bus (Autolinee Toscane / ex-ATAF including ZTL C1 to C4 minibuses), and main-line/regional trains (Frecciarossa, Italo, Regionale Rock/Pop). *(No metro or river ferries exist in Florence.)*
- [x] Vehicles in their real liveries and dimensions (cars per train, length, height), checked against photos. *(Sirio tram, urban AT/ex-ATAF Citaro bus, Frecciarossa ETR 400, Regionale Rock ETR 521 verified against photos in `references/`; Italo EVO/AGV photo not yet downloaded.)*
- [~] Main station built with platforms, sheds and correct contrast so trains read clearly. *(Firenze SMN architecture, 19 terminal tracks, cantilevered canopies, and green buffer stops photographed and documented. ARCHITECTURAL GAP TO SOLVE IN CODE: `amsterdam-map-trains.ts` assumes through-running tracks; Firenze SMN is a dead-end terminus, so scenery train routing needs an arrive-dwell-reverse state machine.)*
- [ ] Vehicles sit on the tracks and turn smoothly. *(Implementation step; pay special attention to the tight Tramvia T1/T2 curves around Piazza della Stazione and the San Marco one-way loop.)*

## 6. Budgets

- [ ] First map under 0.7 s and first live tick under 1.5 s (static build, M-series Mac), no main-thread task over 50 ms at 1x; the load budget and long-task browser tests pass. *(Implementation and benchmark step.)*
- [ ] Compiled Simfile under 1 MB. *(~7,500 to 8,500 clipped buildings suggests strong headroom vs Amsterdam's 17,292, provided 12,477 tree nodes are budgeted.)*
- [ ] No new test failures against main; screenshots before and after for every section. *(Implementation step.)*

## 7. Population (after Simfile cohorts land)

- [~] Neighbourhood statistics baked once (households, ages, jobs) for cohorts. *(Comune di Firenze Quartiere 1 total ~62,400 residents and CC BY 4.0 open demographic portal identified. REMAINS UNKNOWN: sub-quarter / census-section (*sezioni di censimento* ISTAT) household size, age pyramids, and workplace/tourism commuter counts for each of the 12 neighbourhoods.)*
- [ ] Era-appropriate instruments (a journey planner for modern cities). *(Autolinee Toscane / GEST Tramvia / Trenitalia journey planner to be configured when cohorts land.)*
