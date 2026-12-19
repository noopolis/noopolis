# Caelian, Lateran and Porta Capena, Regiones I and II (AD 320 Imperial Rome)

This document records the Regiones I and II district build inside Imperial Rome (`packages/registry/cities/rome/`).

## Extent, terrain and the district rule

- Extent grows east to `lon 12.5135` (`lat 41.8718..41.9122`, `lon 12.4605..12.5135`); `origin: [41.8925, 12.4853]` stays fixed. Terrain adds Regione Lazio CTRN 2002-2003 5 m DTM elements `374113`, `374114`, `374073` and `374074` (CC BY 4.0) on 52 new columns (`GRID_COLS` 136 to 188) at the same pitch, so every earlier vertex stays where it was.
- The Caelian ridge keeps the surveyed bare ground. No SITAR fill correction is applied there (bedrock hill, no alluvium); the Marrana and Porta Capena valleys are unlowered. This is a stated uncertainty.
- Every Caelian row is district data: map buildings, ways, covers, trees and furniture are appended after the base (no index moves), and the 28 `areas.geo.json` rows are `late` and `outer`. `ROME_HIDE_CAELIAN=1` bakes the base byte for byte; `map.inner` keeps the box that culls the district.

## Streets, places and AD 320 phases

- Streets trace Lanciani Tavole 36, 37 and 42 (Public Domain): Clivus Scauri under the Arcus Dolabellae, Vicus Drusianus, Via Caelimontana to the Lateran and Porta Asinaria, Via dei Laterani, Via Latina from the Via Appia, and the intramural Via Appia. The Aurelian Wall line (OpenStreetMap coordinates only, ODbL 1.0) carries Porta Metronia, Porta Asinaria, Porta Latina and Porta Appia at pre-Honorian 7.5 m with 10 to 14 m gatehouses, and the Aqua Claudia arches (Arcus Neroniani, Arcus Antoniniani) stand on their lines.
- All 32 named places in `packages/builder/scripts/rome-sources/places-caelian.json`, 28 plans in `plans-caelian.json`, 24 finish profiles and the statues of the gods in `statues-caelian.json`. Every plan is labelled `excavated`, `reconstructed from a published plan`, `typological` or `guess`, enforced by `checkPlanHonesty`.
- AD 320 state: the Constantinian basilica at the Lateran is in its last building season (apse and nave walls up, west half roofed, east end in trusses and scaffold) beside a round baptistery and a building yard in the atrium's place. The Castra Nova of the Equites Singulares is pulled down after AD 312 and shows only first courses (1.2 m). The Templum Divi Claudii stands whole. The silver fastigium, the baptistery lamb and stags and the Marcus Aurelius statue are dated near or after AD 324 or to the Middle Ages and are not drawn; the baptistery shape is uncertain and is noted in the plans.
- Lanciani registration: the Lateran sites are fitted to Tavola 37 by a 5-point similarity fit (see the evidence folder). The Castra Nova, Domus Faustae and building yard were moved onto the plate's Equit. Singularium, Lateranorum Aedes and Atrium labels. The Macellum Magnum was moved 75 m toward the round S. Stefano plan of Tavola 36. Castra Peregrina and the Statio of the Fifth Cohort of the Vigiles keep their modern positions; Lanciani's labels lie 60 to 100 m away and the gap is not resolved.
- Society: 10 `ca-*` places and 4 invented households on fabric parcels (Domus Laterani, Domus Claudiana, Insula Clivi Scauri, Insula Vici Drusiani) plus the Castra Peregrina and Case Romane residents.
