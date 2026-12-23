# Pompeii (AD 79): Sources and Reconstruction Choices

This document records the open, citable sources behind the Pompeii AD 79 city world in Noopolis and separates archaeologically attested evidence from inferred reconstructions. All geometry, palettes and materials are authored from scratch from published plans and GIS footprints; no third-party 3D models or textures are copied.

## Open and Citable Sources

1. **Pompeii Bibliography and Mapping Project (PBMP) / Pompeii Linked Open Data (P-LOD)**
   - Repository: `https://github.com/p-lod/p-lod-data` and `https://github.com/p-lod/p-lod-csv` (directed by Eric Poehler, University of Massachusetts Amherst, and Sebastian Heath, NYU ISAW).
   - License: Creative Commons CC BY (verified on `https://p-lod.org/`: "All RDF data is published under a Creative Commons CC-By license, with use of the URNs themselves counting as attribution", e.g. `urn:p-lod:id:pompeii`).
   - Used for: exact 472-point fortified city perimeter (`city.ttl`), all 9 Regiones (`region.ttl`), 107 Insulae (`insula.ttl`), and 1,101 surveyed AD 79 property footprints with functional classifications (`property.ttl`: private dwellings, shops, workshops, public buildings, temples, guilds, market gardens, urban supply system).

2. **OpenStreetMap Archaeological Park of Pompeii**
   - Attribution: Map data (c) OpenStreetMap contributors (ODbL).
   - Used for: excavated ancient street network (Via dell'Abbondanza, Via Stabiana, Via di Nola, Via della Fortuna, Via delle Terme, Via di Mercurio, Via Consolare, Via Marina including its western approach ramp, Via del Foro, Via di Nocera, vicoli), stepping-stone crossings, 7 principal city gates (Porta Marina, Porta Ercolano, Porta Vesuvio, Porta Nola, Porta Sarno, Porta Nocera, Porta Stabia), 11 standing wall towers (Torre II to XII; Torre I was overbuilt by Casa a tre piani VIII.2.39 by AD 79), and building outlines where PBMP lacked polygon geometry (Temple of Jupiter VII.8.1 normalized to its published 37 m x 17 m podium, Large Theatre, Odeon VIII.7.17, Castellum Aquae VI.16). OSM coordinates are registered onto the P-LOD/PBMP survey frame with a citywide 2D affine fit over matched Fiorelli-addressed polygons, removing the ~4 m northward datum offset and slight east-west drift between OSM WGS84 and P-LOD. Street widths are measured directly from wall-to-wall gaps between opposing P-LOD parcel footprints where both sides are excavated, falling back to class defaults only for open plazas, extramural approaches, and projected unexcavated alleys.

3. **Eschebach Urban Plan and Pleiades Gazetteer**
   - Hans Eschebach, *Die staedtebauliche Entwicklung des antiken Pompeji* (Heidelberg, 1970); Pleiades Place 433032 (`https://pleiades.stoa.org/places/433032`, CC-BY 3.0).
   - Used for: Regio and Insula numbering (Fiorelli system), projected unexcavated street grid in Regiones III, IV, V and IX, and ancient gate/road nomenclature.

4. **Roman Traffic and Street Infrastructure**
   - Eric E. Poehler, *The Traffic Systems of Classical Pompeii* (Oxford University Press, 2017); Sumiyo Tsujimura, "Ruts in Pompeii" (*Opuscula Pompeiana* 1, 1991).
   - Used for: attested pedestrianization of the Forum (blocking stones and steps on Via Marina, Via dell'Abbondanza west, and Via del Foro), east-west vehicular break on Via dell'Abbondanza, one-way vicoli circulation (`WAY_ONEWAY`), ~1.35 m cart wheel-rut gauge, raised sidewalks (*crepidines*), and basalt stepping stones (*pondera*).

5. **Water Supply, Architecture, Gardens and Society**
   - Christoph Ohlig, *De Aquis Pompeiorum* (2001): Aqua Augusta (Serino aqueduct), Castellum Aquae at Porta Vesuvio (tripartite sluice chamber, 42 m elevation), water towers (*castella secundaria*), and ~42+ public street fountains (*lacus*).
   - August Mau, *Pompeii: Its Life and Art* (1899); Roger Ling, *Pompeii: History, Life and Afterlife* (2005); John J. Dobbins and Pedar W. Foss (eds.), *The World of Pompeii* (Routledge, 2007); Andrew Wallace-Hadrill, *Houses and Society in Pompeii and Herculaneum* (1994); Wilhelmina Jashemski, *The Gardens of Pompeii* (1979).
   - Used for: published plans and real dimensions of the Forum (142 m x 38 m), Basilica (55 m x 24 m, 28 columns), Temple of Jupiter, Temple of Apollo, Building of Eumachia, Macellum, Stabian Baths (~3,300 m2), Forum Baths, Amphitheatre (135 m x 104 m, ~20,000 seats), Large Theatre, Odeon, Quadriporticus (Gladiators' Barracks), Temple of Isis, Palaestra Grande, House of the Faun (~2,930 m2), Bakery of Modestus (VII.1.36), Fullonica of Stephanus (I.6.7), and Thermopolium of Vetutius Placidus (I.8.8).
   - Epigraphy (*CIL* IV): *programmata* (red/black painted election notices on main-street plaster), attested Pompeian names (Aulus Vettius Conviva, Marcus Holconius Rufus, Gaius Cuspius Pansa, Lucius Caecilius Iucundus, Umbricius Scaurus, Stephanus, Modestus, Vetutius Placidus, Asellina, Celadus Thraex, Crescens Retiarius).

6. **Pre-Eruption Mount Vesuvius Profile, Ancient Coastline, Sarno River & Regional Elevation (DEM)**
   - Raffaello Cioni, Roberto Santacroce & Alessandro Sbrana, "Pyroclastic deposits as a guide for reconstructing the multi-stage evolution of the Somma-Vesuvius Caldera", *Bulletin of Volcanology* 60 (1999), 207-222 (Fig. 12: pre-AD 79 asymmetric single-cone Somma-Vesuvius edifice rising to ~1,900 m ASL); Roberto Santacroce et al. (2003); Haraldur Sigurdsson et al., *The Eruption of Vesuvius in A.D. 79* (1985); Strabo *Geography* 5.4.8; *Bacchus and Vesuvius* lararium fresco from the House of the Centenary (IX.8.6).
   - Paleogeography of the AD 79 Sarno plain and coastline: Tullio Pescatore et al. (2001), Grete Stefani & Giovanni Di Maio (2003), Aldo Cinque & Giuseppina Irollo (2004, "Il paleo-ambiente costiero di Pompei", *Il Quaternario*).
   - Regional elevation: AWS Open Terrain Terrarium DEM tiles (z12 tiles `2212/1538..2213/1539`, EU-DEM / SRTM), sampled at 1:1 scale for the far horizon. Produced using Copernicus data and information funded by the European Union - EU-DEM layers. SRTM data courtesy of the U.S. Geological Survey.
   - Used for: pre-AD 79 Mount Vesuvius / Monte Somma at its exact measured place (`40.8225 N, 14.4265 E`, 9.52 km NNW, bearing 326.6 deg from centre; 9.49 km, bearing 328.8 deg from the Forum; Punta Nasone crest 9.95 km), 1,900 m ASL height with real DEM outer flank gullies and Strabo's flat-ish ash-rock summit; the AD 79 Bay of Naples shoreline (~750-950 m SW of Porta Marina); and the AD 79 Sarno River channel (~900-1,100 m south of the southern walls via Bottaro river port).

## Attested vs. Inferred

| Feature | Attested (Archaeology / Primary Sources) | Inferred / Modeled for AD 79 |
|---|---|---|
| City perimeter, walls, 7 gates, 11 standing towers | 3.2 km fortification circuit, gate locations and Torre II-XII positions from PBMP and OSM; west and south cliff segments overbuilt by AD 79 terrace houses (VI.17, VII.16, VIII.1-2, Temple of Venus) omitted where attested parcels occupy the perimeter. | Intact AD 79 masonry rampart height (~7.5 m) and vaulted gate passages restored where modern ruins are truncated. |
| Excavated parcels (Regiones I, II, VI, VII, VIII, parts of V, IX) | 1,101 surveyed footprints and functional types from PBMP + OSM key monuments. | Upper-storey heights (*cenacula* / *pergulae*, 5.5-8.5 m) and low-pitched terracotta *tegulae* roofs reconstructed from wall thickness and Campanian comparanda. |
| Unexcavated insulae (Regiones III, IV, northern V, eastern IX) | Outer insula blocks and projected street grid from PBMP / Eschebach. | Subdivided into plausible courtyard domus, tabernae and market-garden parcels matching adjacent excavated densities. |
| Street network and traffic | Excavated basalt paving, stepping stones, wheel-rut gauge (~1.35 m), Forum vehicular blocks, major one-way vicoli (Poehler 2017). | Complete directed graph connectivity for unexcavated alleys so carts can circulate without dead-end traps. |
| Bespoke landmarks (15+ complexes) | Ground plans, footprints, column counts, basins and orientations from published surveys. | Full AD 79 superstructures: upper colonnades, timber trusses, terracotta roofs, vaults, stucco finishes and *velarium* masts on the Amphitheatre. |
| House interiors (domus and tabernae) | Axial sequence (*fauces*, *atrium*, *impluvium*, *tablinum*, *triclinium*, *cubicula*, *culina*, *peristylium*) and masonry shop counters with *dolia*. | Standardized shared Roman room programs (`atrium-domus`, `insula`) fitted to each real parcel footprint and seeded deterministically. |
| Mount Vesuvius, Sarno River & AD 79 coast | Measured distance (~9.5-10 km NNW, bearing ~327-329 deg), ~1,900 m pre-79 height (Cioni et al. 1999), AD 79 coastline (~750-950 m SW of Porta Marina) and Sarno River channel (~900-1,100 m S). | Rendered at true 1:1 world coordinates as a far regional horizon pass (never moved closer), blending real DEM flank relief with the reconstructed pre-79 upper cone above the Somma caldera rim. |
| Hinterland roads, necropolises & agriculture | Extra-mural consular exits from all 7 gates, attested roadside necropolises (Via dei Sepolcri, Porta Nocera, Porta Vesuvio, Porta Nola, Porta Sarno, Porta di Stabia), centuriated Campanian vineyards and olive groves. | Near-hinterland olive groves, roadside cypresses and coastal pines rendered through the instanced tree pipeline; varied roadside tomb silhouettes and vineyard trellis blocks fill the extra-mural apron outside the city walls. |
| Sarno River Port (Bottaro candidate, conjectural) | Geoarchaeological evidence for an AD 79 fluvial-lagoon port system along the lower Sarno and coastal dunes (Pescatore et al. 2001; Stefani & Di Maio 2003; Cinque & Irollo 2004; Moregine Sulpicii finds). Exact harbor location remains debated across Bottaro, Moregine and the lower Sarno lagoon. | Explicitly conjectural illustrative river port on the north Sarno bank at the Bottaro candidate (~940 m south of Porta di Stabia, connected via Via Stabiana South and a conjectural coastal shore track): sandy foreshore, ashlar quay, timber jetties, horrea warehouses, cargo stacks, crane, watchtower and moored Roman ships. Never placed inside walls or claimed as an exact excavated harbor plan. |
| Society and daily rhythm | Roman hour structure (*prima hora* to *cena*), civic offices (*decuriones*, *duoviri*), guilds, trades, gladiators, cults, water fetching, *programmata*. | Specific household groupings, named daily trips and 60x simulation schedules synthesized from attested Pompeian families and workplaces. |

## Ground inside the city

Use [TINITALY 1.1](https://doi.org/10.13127/tinitaly/1.1), Tarquini et al. (2023), INGV, CC BY 4.0.
Extract [tile w45095_s10](https://tinitaly.pi.ingv.it/Download_Area1_1.html) as
`.local/dem/pompeii/w45095_s10.tif`. Set PYTHON to an interpreter with numpy, pyproj and tifffile.
The Pompeii bake unprojects a grid spaced at most 10 m apart. The reader projects to EPSG:32632,
samples bilinearly at pixel centres and rejects missing data. The bake stores decimetres above sea level.

The modern DTM slopes across the excavated plaza. For a level reconstruction we use the median
(26.0 m) of samples inside a 78 by 194 m rectangle aligned to urn:p-lod:id:r7-i8-p1,
centred 3 m west and 5 m south of its minimum rectangle centre in the Forum frame.
This includes the colonnade, adjoining thresholds and a sampling margin. A cubic blend
returns to the DTM over 94 m north, 75 m across and 40 m south. These inferred
distances distribute the rise beyond the baths and Macellum. A uniform 40 m blend left
a 5.87 m retaining wall at the baths. The revised wall reaches 3.29 m. Modern fill in unexcavated areas
remains uncertain. The far relief and Vesuvius use the original regional grid.

P-LOD RDF attribution follows [the project's CC BY terms](https://p-lod.org/).
The AWS [source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
apply to the regional layer. GLO-30 and the old in-city surface tiles were rejected for
local ground because they include above-ground features.

The Large Theatre, its venue schedule and the Odeon roof are sourced in [theatre.md](theatre.md).
The people of the amphitheatre, the baths and the temples are sourced in [venue-crowds.md](venue-crowds.md).
