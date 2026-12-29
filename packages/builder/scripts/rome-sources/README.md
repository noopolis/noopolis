# Imperial Rome (AD 320) Sources Dataset

Machine-readable archaeological, spatial, sculptural, interior, workshop, material, and licence datasets for growing Imperial Rome (AD 320, Reign of Constantine I) inside the Aurelian Walls (`lon 12.4580..12.5200`, `lat 41.8700..41.9160`).

Campus Martius (Regio IX Circus Flaminius plus western Regio VII Via Lata) is complete across places, architectural plans, statues, and per-building materials. Transtiberim, Aventine, Caelian, Esquiline, Quirinal, Central Core, and the Aurelian Wall perimeter all carry located master place lists, cult statues, typological interiors, workshops, and materials.

## Coordinate Frames and Status Conventions

- **Coordinate Frame**: All coordinates are WGS84 (`lon`, `lat`) derived from Pleiades (`CC BY 3.0`), OpenStreetMap (`ODbL 1.0`), or Lanciani 1:1000 plates (`Public Domain`). Every record declares `coord_frame` and `footprint_source`.
- **Pleiades Legacy Centroids**: Pleiades assigns rough hill centroids to some unexcavated shrines (for example `41.90000, 12.48333` on the Quirinal or `41.88333, 12.48333` on the Aventine, and a misplaced Caelian centroid for Horrea Galbana). Where excavation or Lanciani locates the real site, we record the real WGS84 coordinate and document the Pleiades discrepancy in `footprint_source`.
- **Status Enum**: Every record carries one of four strict statuses:
  - `excavated`: Standing remains or archaeologically excavated foundations.
  - `attested_fur`: Footprint or layout directly attested on the Severan Marble Plan (*Forma Urbis Romae*, AD 203-211).
  - `reconstructed`: Ancient site or statue attested in primary texts, inscriptions, coins, or historic drawings without full excavated plan.
  - `guessed`: Approximate placement or interior detail inferred from regional catalogues or comparative Roman typologies.

## Files and Fields

| File | Contents | Key Fields |
|---|---|---|
| `districts-regiones.json` | 7 builder districts mapped to the 14 Augustan *Regiones*, build order, WGS84 bounds/polygons, Lanciani sheet index, and 4th c. *Notitia* counts | `id`, `name`, `build_order`, `regiones`, `bbox`, `polygon_wgs84`, `lanciani_sheets`, `notitia_counts`, `source`, `licence`, `status` |
| `plans-open-sources.json` | Audited open plan/spatial sources (Pleiades, Lanciani 46 sheets, OSM, Lazio CTRN DTM, TINITALY, Wikidata, SITAR CC BY-SA 4.0) plus rejected list | `id`, `name`, `url`, `licence_url`, `coverage`, `plan_types`, `usable_directly`, `caveats`, `licence`, `status` |
| `places-aurelian-walls.json` | Aurelian Wall circuit (AD 320 Maxentian phase), Servian remnants, and 17 principal gates/posterns | `id`, `name`, `regio`, `district`, `type`, `lon`, `lat`, `coord_frame`, `footprint_source`, `dimensions_m`, `date_fit_ad320`, `source`, `licence`, `status` |
| `places-campus-martius.json` | Complete master list of 62 Campus Martius & western Via Lata monuments, temples, baths, theatres, porticoes, insulae, horrea, workshops, bridges, and streets | Same place schema as `places-aurelian-walls.json` |
| `places-transtiberim.json` | Master list of 26 Transtiberim & Tiber Island places (Regio XIV) | Same place schema |
| `places-aventine.json` | Master list of 30 Aventine, Emporium & Piscina Publica places (Regiones XII-XIII) | Same place schema |
| `places-caelian.json` | Master list of 33 Caelian, Lateran & Porta Capena places (Regiones I-II), each with its AD 320 state | Same place schema |
| `plans-caelian.json` | 28 plans for the baked Caelian buildings, each labelled `excavated`, `reconstructed from a published plan`, `typological` or `guess` (checked by `checkPlanHonesty`) | `id`, `baked_names`, `plan_basis`, `rooms`, `status` |
| `materials-caelian.json` | 24 per-building material profiles for the Caelian (registered in `skin-rome-materials.ts`) | Same material schema |
| `statues-caelian.json` | 12 cult statues and statue groups of the Caelian and Lateran, with what is attested and what is drawn from a type | Same statue schema |
| `aurelian-wall-caelian-line.json` | The Aurelian Wall line east of the Caelian (OpenStreetMap coordinates only, ODbL 1.0) | `points`, `era`, `changes` |
| `places-esquiline.json` | Master list of 32 Esquiline, Oppian, Subura & Sessorium places (Regiones III-V; all built) | Same place schema |
| `plans-esquiline.json` | 19 architectural plans for Esquiline Part A (Colosseum valley, Velia, Oppian, Subura), each labelled honestly (checked by `checkPlanHonesty`) | `id`, `baked_names`, `plan_basis`, `rooms`, `status` |
| `materials-esquiline.json` | 18 per-building material profiles for Esquiline Part A (registered in `skin-rome-materials.ts`) | Same material schema |
| `statues-esquiline.json` | 11 cult statues and sculptural groups of Esquiline Part A (Constantine, Roma, Venus, Pax, Nile, Sol, Tellus, Concordia, Romulus, Mithras, Dacians) | Same statue schema |
| `plans-esquiline-b.json` | 15 architectural plans for Esquiline Part B (plateau, gardens, Sessorium), each labelled honestly (checked by `checkPlanHonesty`) | Same plan schema |
| `materials-esquiline-b.json` | 17 per-building material profiles for Esquiline Part B (registered in `skin-rome-materials.ts`) | Same material schema |
| `statues-esquiline-b.json` | 16 statues and groups of Esquiline Part B (Isis, Serapis, the Esquiline Venus group, garden gods, trophies, house gods) | Same statue schema |
| `places-quirinal.json` | Master list of 26 Quirinal, Viminal, Pincian & eastern Via Lata places (Regiones VI-VII; all built) | Same place schema |
| `plans-quirinal.json` | 51 plans for the sites of Regiones VI and VII, each labelled honestly (checked by `checkPlanHonesty`) | Same plan schema |
| `materials-quirinal.json` | 56 per-building material profiles for Regiones VI and VII (registered in `skin-rome-materials.ts`) | Same material schema |
| `statues-quirinal.json` | 78 statues of gods, emperors and heroes in Regiones VI and VII, all chosen by type | Same statue schema |
| `places-central-core.json` | Master list of 38 Forum, Capitoline, Imperial Fora, Palatine & Circus places (Regiones VIII, X, XI) | Same place schema |
| `plans-campus-martius.json` | Room-level and structural plans for 18 flagship Campus Martius temples, baths, theatres, porticoes, stadium, mausoleum, horrea, and insulae | `id`, `name`, `type`, `lon`, `lat`, `footprint_m`, `plan_source`, `rooms[]`, `source`, `licence`, `status` |
| `interiors-housing-civic.json` | Floor-by-floor insula apartments, late-antique senatorial domus, basilicas, thermae, temples, theatres, libraries, and mithraea with furniture and fittings | `id`, `building_type`, `floor_level`, `attested_examples`, `rooms`, `fittings_and_furniture`, `goods_and_finishes`, `source`, `licence`, `status` |
| `workshops-shops-horrea.json` | Fullonicae, Janiculum watermills, bakeries, popinae, macella, luxury/book/bank tabernae, craft shops, marble yards, grain/oil horrea, tanneries, faction stables | `id`, `kind`, `name`, `attested_sites`, `rooms`, `fittings_and_tools`, `goods`, `source`, `licence`, `status` |
| `materials-campus-martius.json` | Per-building wall, cladding, plaster/colour, floor, and roof material specifications for 20 Campus Martius monuments and insulae | `id`, `name`, `lon`, `lat`, `walls`, `cladding`, `plaster_colours`, `floors`, `roofs`, `source`, `licence`, `status` |
| `materials-typologies-citywide.json` | Reference palette of Roman masonry, travertine, 5 tufas, basalt, 12 marbles/granites/porphyries, stucco, pigments, roofs, plus 6 outer-district landmarks | `id`, `category`, `name`, `origin`, `colour_and_finish`, `rome_examples`, `source`, `licence`, `status` |
| `statues-campus-martius.json` | 26 attested deity cult statues and public monuments in Campus Martius (Pantheon, Largo Argentina, Apollo Sosianus, Porticus Octaviae, Pompey, Iseum, Hadrianeum, Columns) | `id`, `deity_or_figure`, `temple_or_place`, `lon`, `lat`, `classical_type`, `placement`, `material`, `size_m`, `source`, `licence`, `status` |
| `statues-forum-capitoline-palatine.json` | 26 attested cult statues and public monuments in Forum, Capitoline, Imperial Fora, Palatine, and Forum Boarium | Same statue schema |
| `statues-outer-districts.json` | 20 attested cult statues and public monuments across Transtiberim, Aventine, Caelian, Esquiline, and Quirinal | Same statue schema |
| `images-statues.json` | Verified PD/CC0/CC BY/CC BY-SA classical statue type reference images downloaded locally + rejected log | `id`, `kind`, `subject`, `target`, `local_file`, `commons_title`, `url`, `author`, `licence`, `licence_page_checked`, `status`; plus `rejected` |
| `images-materials-plans.json` | Verified PD/CC0/CC BY/CC BY-SA Roman materials, workshops, monuments, and Lanciani plate images + rejected log | Same image schema |
| `licence-log.json` | Master audit of accepted open sources (including SITAR CC BY-SA 4.0 and Commons CC BY-SA 3.0/4.0), facts-only restricted sources, and rejects | `items[]`, `rejected[]` |
| `../verify-rome-sources.ts` | Standalone validation script checking schema, coords, licences, exclusions, 399-line cap, em dashes, and local images | Run via `pnpm vitest run packages/builder/scripts/verify-rome-sources.test.ts` or `node packages/builder/scripts/verify-rome-sources.ts` |

## Credits and Licences

- **Pleiades Gazetteer** (`pleiades.stoa.org`): CC BY 3.0.
- **Lanciani, *Forma Urbis Romae* (1893-1901, 46 plates)**: Public Domain (all 46 sheets verified PD on Wikimedia Commons).
- **OpenStreetMap**: (c) OpenStreetMap contributors, ODbL 1.0 (coordinates only).
- **Regione Lazio CTRN 5 m DTM & INGV TINITALY 1.1**: CC BY 4.0.
- **Primary Ancient Texts (*Notitia*, *Curiosum*, Pliny, Vitruvius, Strabo, Cassius Dio, Suetonius, Martial, Juvenal, CIL VI) & Platner and Ashby (1929)**: Public Domain.
- **SITAR Open Geoservices (Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma, `https://www.archeositarproject.it/open-data/`)**: CC BY-SA 4.0 (`https://creativecommons.org/licenses/by-sa/4.0/`). Owner approved ShareAlike on 2026-12-18; used for AD 320 Campus Martius / Via Lata floor medians (`sitar:v_st_archaeo_part_altimetry`) and Severan Marble Plan cross-checks (`sitar:forma_urbis`). Derived `packages/registry/cities/rome/map.json` carries CC BY-SA 4.0 with full credit and changes in its `attribution` field; Lanciani PD plates remain the base for streets.
- **Wikimedia Commons Reference Images**: Public Domain, CC0 1.0, CC BY 2.0-4.0, or owner-approved CC BY-SA 3.0-4.0 (39 images), stored out of git under `.local-evidence/cities/rome/sources/images/` with `credits.csv`.
- **Rejected**: Google Earth / Google Maps / Google 3D Tiles, Stanford Digital Forma Urbis (restricted copyright; facts only), Digital Augustan Rome (copyrighted / Google Maps API / AD 14), DARMC (CC BY-NC-SA 4.0 / HTTP 403), Italian ministerial museum catalogues, CC BY-NC images, and all explicit/sexual works.
