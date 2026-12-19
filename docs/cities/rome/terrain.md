# Imperial Rome (AD 320): ground and river

How the Rome map's ground and Tiber are made, what each level rests on, how sure it is, and what stays open.
Code: `packages/builder/scripts/city-map-bake-rome-{dtm,levels,terrain,tiber}.ts`. Check:
`packages/builder/src/worlds/engines/street/layout/rome-geography.test.ts`. Streets are in [streets.md](streets.md).

## Method

1. Start from the present bare ground: Regione Lazio CTRN 2002-2003 5 m DTM, elements 374101, 374062 and 374102 (stitched across northern Campus Martius, core Rome and southern Aventine / Testaccio).
2. Average it over each map cell (about 21 m resolution).
3. Where the published or SITAR-dated AD 320 level differs from today, replace the later fill with that level (table below).
4. Take the river's normal level, 6 m a.s.l., as map height 0.
5. Cut the traced channel to 0, keep the island 4 m above the river, and lower the bank to 10 m a.s.l. at the
   water's edge, rising to the surveyed ground over 45 m.

Nothing is raised or lowered without a cited level. Everywhere else the map is the modern bare ground, which is a
known overestimate in filled valleys (see Gaps).

## Data used in the bake

| Source | Use | Licence |
|---|---|---|
| [Regione Lazio CTRN 2002-2003 DTM 5 m](https://dati.lazio.it/en/dataset/carta-tecnica-regionale-2002-2003-5k-roma), elements 374101, 374062 and 374102, from the [geoportal](https://geoportale.regione.lazio.it/cartografia/2002_2003_DTM_5MT_DXF/Roma/) | Bare ground, 5 m points | CC BY 4.0 |
| [SITAR Open Geoservices](https://www.archeositarproject.it/open-data/) (`sitar:v_st_archaeo_part_altimetry`), by Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma | Dated imperial floor medians for Campus Martius and Piazza Venezia / Via Lata (derived `map.json` carries CC BY-SA 4.0) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [TINITALY 1.1](https://doi.org/10.13127/tinitaly/1.1) (INGV), tile w46075_s10 | Registration check only | CC BY 4.0 |
| [Pleiades](https://pleiades.stoa.org/downloads) | Bridge and gate points | CC BY 3.0 |

Registration: the DXF is Gauss-Boaga east (Monte Mario). The loader uses the EPSG:1660 shift (+104.1, +49.1, +9.9 m)
and then an empirical shift of -10 m east and -110 m north. Correlating with TINITALY raised r from 0.777 to 0.875.
Bridge fits agreed within about 30 m: OSM bridges gave (-25, -95), Pleiades bridges (+25, -125).

The old bake used Copernicus GLO-30. That is a surface model (rooftops), not bare ground, so the old map stood 7 to
12 m too high in the Subura, Quirinal and Campus Martius. Its cache file is gone and it is no longer used.

## AD 320 levels

| Place | Level (m a.s.l.) | Confidence | Source |
|---|---|---|---|
| Tiber, normal flow | 6.0 (5 to 7) | B | Aldrete, *Floods of the Tiber in Ancient Rome* (2007), ch. 1; Ripetta gauge mean 6.7 m 1822-1921, gauge zero 0.97 m ([ilmeteo](https://www.ilmeteo.net/notizie/scienza/tevere-idrometro-di-ripetta-storia-informazioni.html)); [Aldrete 2006 pdf](https://www.ostia-antica.org/fulltext/aldrete/aldrete-2006.pdf) |
| Colosseum valley | 20.0 | A | Asciutti 2015, Neronian-Flavian walking level, after Panella ([pdf](https://iris.uniroma1.it/retrieve/e383531a-976a-15e8-e053-a505fe0a3de9/Asciutti_Restauro-riqualificazione_2015.pdf)) |
| Forum Romanum, Lacus Curtius | 13.0 | B | Nisio and Madonna, Mem. Descr. Carta Geol. d'It. 108 (2021) ([ISPRA pdf](https://www.isprambiente.gov.it/it/pubblicazioni/periodici-tecnici/memorie-descrittive-della-carta-geologica-ditalia/11-2nisio-madonna-curzio_layout-1.pdf)); Augustan paving 11 to 14 m (Aldrete 2007) |
| Circus Maximus arena | 11.0 | C | Bigot sounding, NSc 1884: ancient ground 7.80 m below the modern street ([info.roma](https://www.info.roma.it/monumenti_dettaglio.asp?ID_schede=579)); DTM street about 18.5 m; above the 10 m flood line |
| Velabrum | 12.0 | C | Aldrete 2007; Brock, Motta and Terrenato, JRS 111 (2021) ([Cambridge](https://www.cambridge.org/core/journals/journal-of-roman-studies/article/on-the-banks-of-the-tiber-opportunity-and-transformation-in-early-rome/2102BC2695CC0D6CA991BCCEC3E1C097)): Forum Boarium about 9 m by the mid-Republic |
| Arx (Aracoeli) | 45.5 | B | Platner, *Topography and Monuments* (1911): north summit 39 m above the mean Tiber ([LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Gazetteer/Places/Europe/Italy/Lazio/Roma/Rome/_Texts/PLATOP)). The DTM has no ground points under the church and the Vittoriano. |
| River bank edge | 10.0 | C | Aldrete 2007: 10 m floods overran the Forum Boarium shore |
| Tiber Island | river + 4 | C | No published level found; kept from the old bake |
| Campus Martius central (Pantheon, Largo Argentina, Baths) | 12.16 | A | [SITAR](https://www.archeositarproject.it/open-data/) `sitar:v_st_archaeo_part_altimetry` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), median of 18 dated floors |
| Campus Martius south (Circus Flaminius, Porticus Octaviae) | 12.02 | A | [SITAR](https://www.archeositarproject.it/open-data/) `sitar:v_st_archaeo_part_altimetry` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), median of 7 dated floors |
| Piazza Venezia and Via Lata (Athenaeum, Via Lata south) | 14.60 | A | [SITAR](https://www.archeositarproject.it/open-data/) `sitar:v_st_archaeo_part_altimetry` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), median of 210 dated floors |
| Campus Martius north (Mausoleum of Augustus, Ara Pacis) | 12.0 | B | Excavated Augustan Mausoleum (~10.6 m) and Domitianic Horologium/Ara Pacis (~12.0 m); Claridge 2010; SITAR Via Lata North median 14.34 m east of the basin |
| Transtiberim plain (Excubitorium, S. Crisogono, S. Cecilia, Coriaria) | 11.8 | A | Excavated Excubitorium (~8 m below modern 18.6 m), S. Cecilia/S. Crisogono crypts, and [SITAR](https://www.archeositarproject.it/open-data/) Via G. Induno 4 (10.80 m) |
| Transtiberim south (Via Portuensis, Porta Portuensis) | 12.0 | A | [SITAR](https://www.archeositarproject.it/open-data/) `sitar:v_st_archaeo_part_altimetry` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) Mura Portuensi / Via Portuense 12.10-12.38 m |
| Transtiberim north quay (Cellae Vinariae, Farnesina) | 11.8 | B | Riverfront cellar and villa terraces along the Tiber right bank (Lanciani Tavola 20; Claridge 2010); steep Janiculum hill (42.9-82.6 m) kept unlowered |
| Aventine Emporium & Testaccio plain (Porticus Aemilia, Horrea Galbana, Porta Ostiensis) | 13.0 | A | [SITAR](https://www.archeositarproject.it/open-data/) `sitar:v_st_archaeo_part_altimetry` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)): Via Marmorata 13.26 m, Via Galvani 13.05 m, Piazza Ostiense 12.87 m (21 finds); Monte Testaccio mound kept prominent |
| Via Nova / Baths of Caracalla valley | 18.5 | A | [SITAR](https://www.archeositarproject.it/open-data/) `sitar:v_st_archaeo_part_altimetry` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)): Via delle Terme di Caracalla 17.82 m (49 finds), P.le Numa Pompilio 21.77 m (25 finds); Greater Aventine (40-45 m), Lesser Aventine (35-41 m) and Caracalla terrace (25.9 m) kept unlowered |

## Before and after (map height above the river; a.s.l. = height + 6)

| Place | Old (datum 10 m) | New | New a.s.l. | Published a.s.l. |
|---|---|---|---|---|
| Forum, Lacus Curtius | 2.6 | 6.4 | 12.4 | 13 |
| Colosseum valley | 10.9 | 14.0 | 20.0 | 20 |
| Circus arena | 5.7 | 5.0 | 11.0 | 11 |
| Velabrum | 4.9 | 6.0 | 12.0 | 12 |
| Palatine | 37.6 | 42.9 | 48.9 | 51.2 (Platner) |
| Arx | 35.4 | 39.5 | 45.5 | 45.5 |
| Capitolium | 33.8 | 38.1 | 44.1 | 44.5 (Platner, 38 m above the Tiber) |
| Aventine, S. Alessio | 39.7 | 39.8 | 45.8 | 46 (Platner) |
| Subura | 24.0 | 18.5 | 24.5 | see check below |
| Largo Argentina | 2.4 (in the old river) | 6.8 | 12.8 | not measured |

Grid sampling smooths summits by 1 to 2 m (Palatine).

## SITAR excavation heights (CC BY-SA 4.0)

[SITAR](https://www.archeositarproject.it/open-data/) (Soprintendenza Speciale Archeologia Belle Arti e Paesaggio di Roma) publishes dated excavation heights under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). ShareAlike inputs were approved by the owner on 2026-12-18: Campus Martius central, Campus Martius south, and Piazza Venezia / Via Lata are now calibrated directly to SITAR dated floor medians (`sitar:v_st_archaeo_part_altimetry`), and `packages/registry/cities/rome/map.json` carries CC BY-SA 4.0 with full creator, source URL, licence link, and changes in its `attribution` field.

| Site | SITAR median | New map a.s.l. | Difference |
|---|---|---|---|
| Piazza del Colosseo | 20.1 | 20.0 | -0.1 |
| Via del Velabro | 11.6 | 12.0 | +0.4 |
| Piazza della Madonna dei Monti | 25.0 | 24.9 | -0.1 |
| Via Urbana 152 (Vicus Patricius) | 31.6 | 35.8 | +4.2 |
| Piazza Venezia / Via Lata (210 floors) | 14.60 | 14.60 | 0.0 |
| Campus Martius central (18 floors) | 12.16 | 12.16 | 0.0 |
| Campus Martius south (7 floors) | 12.02 | 12.02 | 0.0 |

## Tiber

The channel is traced from the DTM: ground below 9 m a.s.l. on a 4 m grid, simplified to 6 m. The island is the
land inside it. This is the line of the 1876-1926 embankment walls, which narrowed the river. The ancient banks lay
further out in places and had sloping shores and quays. The traced line is a proxy, confidence B for the course and
C for the exact bank. It replaces the old polygon, which ran north through the Campus Martius and Largo Argentina.

## Gaps, by priority

1. Vicus Patricius and the Subura slopes: the map is about 4 m high at Via Urbana; calibrated to SITAR in a later Subura pass.
2. The Velia: the 1932 cut for Via dei Fori Imperiali removed most of the ridge. The DTM shows the cut.
3. Esquiline and Quirinal districts outside the built ones: imperial levels will be calibrated to SITAR as each district is built. The Caelian (DTM elements 374113, 374114, 374073, 374074) keeps its surveyed ground, with no SITAR fill correction.
4. Ancient bank lines, quays and the Portus Tiberinus shore.
5. The Tiber Island elevation datum (ship-prow revetment and obelisk mast are now modelled in Transtiberim).
