# Classical Athens topography and street layout

The map shows Athens about **400 BC**, after the restoration of the democracy in 403 BC (see `research.md`).
This file records where the ground, the wall, the stream and the main roads come from, how sure each one is,
and what is still missing. Shared source rules are in `docs/cities/ancient-source-atlas.md`.

Generator: `packages/builder/scripts/city-map-generate-athens.ts`. Measured inputs: `athens-geography.ts`,
`athens-terrain.ts`, `athens-copernicus-30m.json`, `athens-open-ground.json`. Test: `athens-geography.test.ts`.

## Sources

| Source | Used for | Licence or terms |
|---|---|---|
| S. Theocharaki, "The Ancient Circuit Wall of Athens", *Hesperia* 80 (2011) 71-156, [PDF](https://ascsa.edu.gr/uploads/media/hesperia/hesp.80.1.0071.pdf) | Wall course, Piraic Gate, find spots Th1 to Th115 | Facts cited; course re-digitized on the EGSA87 grid of Fig. 1, not traced from a restricted plan |
| J. Camp and J. Kroll, "The Agora Mint and Athenian Bronze Coinage", *Hesperia* 70 (2001) 127-162, [PDF](https://www.ascsa.edu.gr/uploads/media/hesperia/2668480.pdf) | Mint size (27.20 x 28.90 m), place east of the Southeast Fountain House, date | Facts cited |
| [Copernicus DEM GLO-30](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N37_00_E023_00_DEM/Copernicus_DSM_COG_10_N37_00_E023_00_DEM.tif) (ESA) | Ground surface, 30 m | Free use with credit to ESA |
| [GEDTM30](https://zenodo.org/records/18887460) (OpenGeoHub, CC BY 4.0) | Tested as a bare-earth model, not adopted | CC BY 4.0 |
| OpenStreetMap contributors (ODbL) | Excavation outlines (relations 4423249, 13139942, 2903266, 11197557; ways 382365831, 31621183, 729674865), Eridanos ways 217230510, 217230509, 62955576, Panathenaic Way path 218660583, Koile road 377040603, landmark footprints | ODbL, credited on the map |
| [Hydria Project](https://www.hydriaproject.info/en/), case study "The river Eridanos of ancient Athens" | Eridanos course: Syntagma, Monastiraki, Kerameikos, Sacred Gate | Facts cited |
| R. Stroud, *The Athenian Grain-Tax Law of 374/3 BC*, Hesperia Suppl. 29 (1998) | "Heliaia" identification is disputed (Aiakeion) | Facts cited |
| T. L. Shear Jr., *Hesperia* 39 (1970) | Eponymous Heroes monument position before c. 350 BC is uncertain | Facts cited |
| K. Kourouniotes and H. Thompson, *Hesperia* 1 (1932) | Pnyx Period II date (404/3 BC) | Facts cited |

Mapping Ancient Athens is for personal, non-public use. Its plans are not copied. Rescue-excavation plans are
cited for facts only.

## What changed, and how sure it is

Confidence: **A** measured on the ground, **B** measured nearby and joined by a short inference, **C** inferred.

| Feature | Before | Now | Confidence |
|---|---|---|---|
| City wall | A compressed circuit framed the map, with two Long Walls inside the extent | Theocharaki's course from Dipylou street to the Dipylon, the Sacred Gate, along Erysichthonos past the Piraic Gate (Th108) to the Hill of the Nymphs. Gates open where roads cross | A for the Kerameikos and Erysichthonos finds; C for the stretch from Th97 to the map edge, which follows Travlos |
| Wall outside the extent | Drawn inside the map | Not drawn. The real north, east and south stretches lie outside the 1.5 x 1.4 km extent | A |
| Long Walls | Drawn inside the extent | Removed. They leave the circuit west of the map | A |
| Eridanos | Ran 100 to 270 m too far north in the east | Through the measured stretches at Monastiraki and in the Kerameikos, out by the Sacred Gate | A at the three measured points; C between them |
| Panathenaic Way | Up to 70 m west of the excavated road | On the excavated road across the Agora, then south past the Mint | A in the Agora; B to the Acropolis foot |
| Koile road | Missing | OSM way 377040603 west of the Hill of the Muses | B |
| Sacred Gate | 20 m off | On its excavated footprint | A |
| Southeast Fountain House | 28 m off | On its excavated footprint | A |
| Mint | 50 m off, 24 x 20 m | 28.9 x 27.2 m, east of the fountain house | A |
| Hephaisteion yaw | About 5 degrees off | Long axis at 100.6 degrees, from its footprint | A |
| Stoa of Zeus yaw | About 10 degrees off | 11.4 degrees, from its footprint | A |

## Ground model

Copernicus GLO-30 is a **surface** model: it includes modern buildings and trees. In Monastiraki square and
Hadrian's Library it reads 62 to 65 m, while the next blocks read 68 to 76 m. That is 5 to 12 m of roofs.

Method now:

1. Keep the raw 30 m crop (66 x 52 pixels, retrieved 2026-12-17) in the repo.
2. Mark open archaeological ground from the OSM outlines above, with a 100 m buffer round the Acropolis. These
   pixels stay as measured.
3. On built pixels only, apply a grey-scale opening (3 x 3 minimum, then 3 x 3 maximum, about 90 m). Blend it in by
   the share of built pixels in each 3 x 3 window.
4. Resample to the 64 x 60 decimetre grid (pixel centres, bilinear) and keep the Acropolis plateau from `city.json`.

Measured effect: built districts drop 0.6 to 1.7 m on average (90th percentile 2.6 to 4.6 m, largest 11 m). Open
ground moves 0.03 m or less. Hilltops keep their measured heights.

Rejected:

- Rome's 3 x 3 25th-percentile filter. It lowers hilltops 3 to 6.5 m (Parthenon -6.5 m, Hill of the Nymphs -5.1 m)
  and built areas only 0.3 to 1.5 m.
- GEDTM30. Against Copernicus it differs by about 0 to -1.2 m median even in dense districts (Plaka 0.05 m,
  Psyrri -0.89 m, Petralona -1.23 m), so it does not remove the buildings.
- FABDEM. Its licence (CC BY-NC-SA) does not fit.

The ground is still **modern**, not ancient. The Kerameikos lies under 7 to 10 m of later fill, the north Agora
under about 2 m. Outside the excavations no measured ancient level exists for this map.

## Agora placement (applied)

Centres and long axes come from the OSM footprints (read as coordinates, ODbL, credited on the map).
`athens-geography.test.ts` holds each to its footprint and checks that no Agora building overlaps another or a street.

| Building | Before | Now | Confidence |
|---|---|---|---|
| Royal Stoa | 22 m off, axis about 5 degrees west of north | On its footprint, long axis 22 degrees, from both long walls of the trace | A for the place, B for the axis |
| Stoa of Zeus | 23 m off | Main hall with its back on the excavated west wall; the wings are not drawn | A |
| Altar of the Twelve Gods | 22 m off | On its footprint | A |
| New Bouleuterion | Long axis east to west | Long axis 9.7 degrees (north to south), porch on the south end toward the Tholos | A for the axis, C for a porch c. 400 BC |
| Stoa Poikile | 16 m east of OSM node 8262155401 | Kept: the node marks the excavated west part; the stoa runs east under Adrianou street and its full length is unknown | B |
| Heliaia | Label "Heliaia" | Label "Rectangular Peribolos · Heliaia or Aiakeion" (Stroud 1998) | A for the building, disputed name |

Roads moved with them: the Panathenaic Way enters the square between the Royal Stoa and the Stoa Poikile, the North
Agora Street leaves the Way south of the Poikile, the West Agora Street runs behind the Stoa of Zeus and in front of
the Tholos, and the Kolonos Ascent ends at the Hephaisteion's east steps. These connecting lines are inferred (C).

## Other findings, not yet applied

- The Eleusinion is missing (OSM 37.97331, 23.72494, about 106 x 45 m). The OSM outline is today's fenced site; the
  Classical precinct size needs Miles, *Agora* XXXI (1998).
- The Eponymous Heroes position for 400 BC is uncertain.
- The Eridanos crosses the City Palaistra footprint (this was true before the change).
- Peak heights in OSM disagree (Areopagus 102 or 115 m, Hill of the Nymphs 85 or 103 to 107 m).
- Eridanos width (6.4 m) and Panathenaic Way width (10 to 20 m in sources) are not verified.

## Gaps and priorities

1. Check the ground against ICESat-2 photons (needs an Earthdata login, owner step).
2. Ask the Hellenic Cadastre for its DEM (application only).
3. Read spot heights from the Curtius and Kaupert survey (1878) for pre-modern ground.
4. Lower the Kerameikos and Agora to excavated ancient levels where reports give them.
5. Add the Eleusinion once its Classical precinct is measured.
6. Draw the Stoa of Zeus wings and the full Stoa Poikile once a measured plan with open terms is found.
7. Ask the Dipylon society about reuse terms for Mapping Ancient Athens.
