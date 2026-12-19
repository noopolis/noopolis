# Aventine, Emporium, Testaccio and Piscina Publica (AD 320 Imperial Rome)

This document records the Regiones XII and XIII district build inside Imperial Rome (`packages/registry/cities/rome/`).

## Extent, terrain and AD 320 ground levels

- Extent expanded south from `lat 41.8785` to `lat 41.8718` (`lat 41.8718..41.9122`, `lon 12.4605..12.4988`), keeping `origin: [41.8925, 12.4853]` fixed so Forum Romanum, Campus Martius and Transtiberim coordinates stay unchanged.
- Bare ground adds Regione Lazio CTRN 2002-2003 5 m DTM element `374102` (CC BY 4.0) alongside `374101` and `374062`, with `GRID_ROWS` increased proportionally from `148` to `178` (~25 m cell spacing) and the Tiber channel and fairway traced south to `lat 41.8715`.
- AD 320 alluvial plain caps calibrate modern fill to SITAR Open Geoservices dated imperial altitudes (`sitar:v_st_archaeo_part_altimetry`, Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma, `https://www.archeositarproject.it/open-data/`, CC BY-SA 4.0 `https://creativecommons.org/licenses/by-sa/4.0/`, 1,153 archaeological finds in Regiones XII-XIII): Emporium / Testaccio plain at `13.0 m a.s.l.` (Via Marmorata 13.26 m, Via Galvani 13.05 m, Piazza Ostiense 12.87 m) and Via Nova / Via Appia valley at `18.5 m a.s.l.` (Via delle Terme di Caracalla 17.82 m, P.le Numa Pompilio 21.77 m).
- Greater Aventine (`40.1 to 45.0 m a.s.l.`), Lesser Aventine (`35.1 to 41.3 m a.s.l.`), Monte Testaccio (`38.9 m` DTM base rising to ~35 m above the plain), and the Baths of Caracalla Severan terrace (`25.9 m a.s.l.`) stay at their surveyed heights.

## Street network, AD 320 phases and fortifications

- Streets trace Public Domain Lanciani *Forma Urbis Romae* plates (Tavole 34, 35, 40, 41, 42, 44, 45, 46): Via Ostiensis through Porta Trigemina, Arco di San Lazzaro and Porta Ostiensis; Clivus Publicius up the Greater Aventine; Vicus Armilustri across the temple ridge; Vicus Piscinae Publicae; Via Ardeatina through Porta Naevia and Porta Ardeatina; Via Nova Antoniniana; and Via Appia south along the Baths of Caracalla. Unnamed port and cross-lanes carry no invented labels.
- All 30 named places in `packages/builder/scripts/rome-sources/places-aventine.json`, flagship `Insula Emporii`, the 2 southern Aurelian Wall gates (`Porta Ostiensis`, `Porta Ardeatina`), and the 13-segment southern Aurelian Wall circuit (7.5 m pre-Honorian curtain on Lanciani `MVRI VRBIS`, running straight east of Porta Ardeatina without the 1538 Sangallo bastion) are placed and cross-checked against SITAR `sitar:forma_urbis` (2,000 features, CC BY-SA 4.0).
- AD 320 phase discipline:
  - `Domus di Vigna Guidi` (demolished and buried under the Baths of Caracalla terrace in AD 212) appears only as low unoccupied footing stubs (`use: "ruin"`, `heightM: 1.4 m`, `noDoor: true`).
  - `Piscina Publica` (old Republican pool gone by Festus's time, *De Verborum Significatu* 232 L) appears as an open travertine district square with zero swimming pool.
  - `Porta Ostiensis` and `Porta Ardeatina` stand at pre-Honorian AD 275-320 Aurelian/Maxentian heights (`10.2 to 10.8 m` gatehouse curtains with ~12 m flanking semicircular brick towers), before Honorius's AD 401-403 raising.
  - `Baths of Caracalla` includes its true 35 m circular domed Caldarium projecting SW, three-bay cross-vaulted Frigidarium, Natatio, twin palaestrae, and the Farnese Hercules, Farnese Bull and Farnese Flora sculptures.
  - `Pyramid of Gaius Cestius` stands at its true 29.6 x 29.6 m, 36.4 m white Luna marble pyramid form embedded directly into the Aurelian Wall curtain.
- Plan honesty (`plans-aventine-emporium.json`, `plans-aventine-hills.json`) labels every plan as `excavated`, `reconstructed from a published plan`, `typological`, or `guess`, enforced by `checkPlanHonesty` in `verify-rome-sources.ts`.
- Per-building finishes (`skin-rome-materials.ts`) register all 23 Aventine material profiles under `rome.buildings`. Public Domain CIL VI inscriptions (CIL VI 1374, 30855, 406, 1057, 1647, 167, 30983) and interior opus sectile / mosaic bindings register through `rome-paintings-data.ts`.
