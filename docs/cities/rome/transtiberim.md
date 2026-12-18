# Transtiberim and Insula Tiberina (AD 320 Imperial Rome)

This document records the Transtiberim (Regio XIV) and Tiber Island district build inside Imperial Rome (`packages/registry/cities/rome/`).

## Extent, terrain and AD 320 ground levels

- Extent expanded west and south to `lat 41.8820..41.9122`, `lon 12.4605..12.4988` (keeping `origin: [41.8925, 12.4853]` fixed so Forum Romanum, Campus Martius and existing Rome coordinates do not shift).
- Bare ground uses the existing Regione Lazio CTRN 2002-2003 5 m DTM tiles (`374101` and `374062`, CC BY 4.0).
- AD 320 alluvial plain caps calibrate modern 16.5 to 18.7 m Transtiberim fill to SITAR Open Geoservices dated imperial excavation altitudes (`sitar:v_st_archaeo_part_altimetry`, Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma, `https://www.archeositarproject.it/open-data/`, CC BY-SA 4.0 `https://creativecommons.org/licenses/by-sa/4.0/`): central Transtiberim plain 11.8 m a.s.l. (Excubitorium Cohortis VII Vigilum, S. Cecilia, S. Crisogono, Via G. Induno 4 at 10.80 m), southern Via Portuensis 12.0 m a.s.l. (Mura Portuensi 12.10 to 12.38 m), and riverfront Farnesina / Cellae Vinariae 11.8 m a.s.l.
- Steep Janiculum hill slopes remain unlowered at surveyed DTM heights (Lucus Furrinae 42.9 m, Janiculum Watermills 73.7 m, Aqua Traiana 78.6 m, Porta Aurelia 82.6 m a.s.l., matching SITAR Via Giacomo Medici at 75.3 to 75.7 m).

## Street network, bridges and Aurelian Walls

- Streets trace Public Domain Lanciani *Forma Urbis Romae* plates (Tavole 20, 21, 27, 28, 33, 34): Via Aurelia west to Porta Aurelia, Via Portuensis southwest through Porta Portuensis, Vicus Censorius across Tiber Island, Pons Aurelius joining Campus Martius Regola to Transtiberim, and unnamed intra-mural connecting lanes and extra-mural Janiculum sanctuary footways.
- All 26 named places in `packages/builder/scripts/rome-sources/places-transtiberim.json` plus the 3 Transtiberim Aurelian Wall gates (Porta Septimiana, Porta Aurelia, Porta Portuensis) and the continuous 7-segment Janiculum Aurelian Wall circuit from `places-aurelian-walls.json` are built at true locations and metric scale.
- Generic kits (`ancient-fortification-kit.ts`, `ancient-industry-kit.ts`, `ancient-statue-kit.ts`, `ancient-insula-kit.ts`, `ancient-basilica-kit.ts`, `ancient-baths.ts`) supply the terrain-following city walls, arched gates, Aqua Traiana arcade, tannery, watermills, riverfront wine warehouses, insulae and statues of the gods without city-specific hardcoding.
- Per-building finishes (`skin-rome-materials.ts`) register all 16 Transtiberim material profiles under `rome.buildings`. Public Domain CIL VI inscriptions (CIL VI 1305, 2998, 1117, 8826, 422, 1260) and interior mosaic/opus sectile bindings register through `rome-paintings-data.ts`.
