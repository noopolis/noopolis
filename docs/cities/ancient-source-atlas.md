# Ancient source atlas: Imperial Rome (AD 320) and Classical Athens (c. 400 BC)

Checked 2026-12-17. A working index of recoverable primary data for the two ancient worlds. It sits beside the
city notes in [rome/sources.md](rome/sources.md) and [athens/research.md](athens/research.md) and does not
replace them. Every link below was opened or queried on the check date unless the entry says otherwise.

## How to read an entry

- **Kind**: measured (survey, excavation record, scan), historic survey (pre-modern map or contour set),
  modern surface (present-day terrain), or hypothesis (a reconstruction).
- **Era fit**: which date the data describes. A reconstruction is only usable for our date if its phase matches.
- **Licence**: `open` (CC0, CC BY, CC BY-SA, ODbL, public domain), `NC` (non-commercial or no-derivatives),
  `restricted` (personal use, permission needed), `unknown`.
- **Confidence**: A = measured and checkable, B = measured but partial or indirect, C = scholarly hypothesis.
- Facts and measurements read from a restricted source may be cited. Its images, plans, vectors and models may
  not be copied into the repository.
- Greek law needs Ministry of Culture permission to reproduce images of monuments, sites and objects, as the
  DAI Athens archive terms state (<https://www.culture.gov.gr/en/service/SitePages/view.aspx?iID=2691>).
  Treat any photo of a Greek monument as restricted unless its licence says otherwise.

## Strongest finds not used by the project yet

1. **SITAR open geoservices, Rome.** The Soprintendenza Speciale di Roma publishes its archaeological GIS
   as WMS/WFS under CC BY-SA 4.0, with no fees or access constraints in the capabilities document.
   - Endpoint: <https://repositar.archeositarproject.it/geoserver/ows> (terms:
     <https://www.archeositarproject.it/open-data/>, layers: <https://www.archeositarproject.it/geoservizi/>).
   - `sitar_potenziale:p_1909_contour_lines_prg`: 13,284 contour lines at 1 m steps from the 1909 Piano
     Regolatore, covering lon 12.421 to 12.541, lat 41.860 to 41.951. 394 lines cross our Rome extent (8 to 50 m).
   - `sitar_potenziale:p_1872_contour_lines_IGM`: 22,200 lines from IGM maps of 1872 to 1894. 90 cross our extent.
   - `sitar_potenziale:p_1924_contour_lines_ptrs` and `..._elevation_points_ptrs` (6,081 spot heights) from the
     1924 Piano Topografico, validated by Sapienza geomorphologists.
   - `sitar:v_st_archaeo_part_altimetry`: 3,784 points with `quota`, `quota_min`, `quota_max` (m a.s.l.) of
     excavated features, plus georeferencing grade and method per record.
   - `sitar:v_st_archaeo_part_chrono`: 2,679 dated partitions with `anno_da` / `anno_a` (negative = BC).
   - `sitar:forma_urbis`: 280 georeferenced Severan Marble Plan fragments plus 7,870 internal line features,
     bbox lon 12.4625 to 12.5020, lat 41.8749 to 41.9028. The georeferencing source is not stated in the layer.
   - Native CRS is EPSG:3004 (Monte Mario / Italy zone 2). Request `srsName=urn:ogc:def:crs:OGC:1.3:CRS84`.
     The `bbox` filter returned whole-layer counts in our test, so clip after download.
   - Kind: historic survey plus measured. Confidence A for heights, B for georeferencing marked `approssimato`.
   - Use: rebuild the Rome terrain from 1909 contours and 1924 spot heights instead of the Copernicus surface,
     then lower excavated valleys to the SITAR feature heights for the AD 320 phase. CC BY-SA means a baked
     terrain derived from it inherits share-alike terms: record that in the city README before baking.
   - Skip the layers that list staff names (`geoserver_funzionari`, `altri_funzionari`).
2. **Mapping Ancient Athens** (Dipylon with the Ephorate of Antiquities of the City of Athens).
   <https://mappingancientathens.org/en/about/>, map at <https://map.mappingancientathens.org/>.
   - 2,666 rescue-excavation sites, 1,076 georeferenced and vectorised excavation plans, classed by 11 periods
     and by use (roads, houses, water works, walls, cemeteries). Sources are Archaiologikon Deltion and journals.
   - Licence restricted: personal, non-public use only without written permission
     (<https://mappingancientathens.org/en/terms-of-use/>).
   - Use: the best index of excavated Classical streets, wells, drains and walls inside our extent. Read it to
     check our lanes and blocks, cite the underlying excavation reports, and ask Dipylon before any reuse.
3. **ASCSA open-access Agora volumes and Hesperia.** <https://www.ascsa.edu.gr/publications/books/open-access-books/athenian-agora-oa>
   - Books are CC BY-NC-ND (no derivatives). Hesperia open-access articles are CC BY-NC
     (<https://www.ascsa.edu.gr/publications/hesperia/open-access>).
   - Directly useful volumes: Agora XIV (city centre, shape and uses), Agora XXVIII (lawcourts, sites and
     buildings), Agora III (testimonia), Agora X (weights and measures), Agora XIX (horoi and public leases).
     Pattern: `https://www.ascsa.edu.gr/pdf/uploads/oa_ebooks/oa_agora/Agora_XXVIII.pdf`.
   - Use: measurements and phase dates as citable facts. Do not trace their plans into geometry.
4. **Rome terrain and geomorphology.**
   - TINITALY 1.1, 10 m bare-ground DTM, CC BY 4.0, GeoTIFF in UTM 32N: <https://tinitaly.pi.ingv.it/>,
     DOI <https://doi.org/10.13127/tinitaly/1.1>. The site states it is bare ground, unlike Copernicus GLO-30.
   - Regione Lazio CTRN 2002 at 1:5,000 with a 5 m DTM (DXF), "Creative Commons Attribution":
     <https://dati.lazio.it/en/dataset/carta-tecnica-regionale-2002-2003-5k-roma>.
   - Vergari, Luberti, Pica, Del Monte, "Geomorphology of the historic centre of the Urbs (Rome, Italy)",
     Journal of Maps 17 (2021) 6-17, CC BY 4.0, DOI <https://doi.org/10.1080/17445647.2020.1761465>.
     It tentatively reconstructs the original landscape inside the railway ring. Kind: hypothesis, pre-urban.
   - ISPRA, *La geologia di Roma*, Memorie descrittive della Carta Geologica d'Italia 80, with a chapter on
     made ground ("riporti") and a fill-thickness map:
     <https://www.isprambiente.gov.it/it/pubblicazioni/periodici-tecnici/memorie-descrittive-della-carta-geologica-ditalia/la-geologia-di-roma-dal-centro-storico-alla>.
     Licence unknown. Fill thickness gives a pre-urban floor, not the AD 320 surface.

## Terrain verdict

- **Copernicus GLO-30 is a surface model.** Its tile names carry `DSM`, and it includes buildings and trees.
- **Rome** filters it with a 3 x 3 25th-percentile pass, then hand-sets valley floors. That is a heuristic.
  Better inputs now exist: SITAR 1909 contours (1 m) and 1924 spot heights for the pre-1930s ground, TINITALY or
  the Lazio 5 m DTM for the present bare ground, and SITAR excavated heights for ancient floors. Confidence for an
  AD 320 surface stays B at best: every source above is post-antique ground or a scatter of control points.
- **Athens** bakes the Copernicus surface with no canopy filter (`athens-copernicus-dem.json`, `heightsDm` read
  straight from the tile), so modern apartment blocks enter the ancient terrain. No open bare-ground DTM was found:
  the Hellenic Cadastre DEMs are released by application only (contact listed on the cadastre INSPIRE page,
  <https://www.gov.gr/en/org/ktimanet/ktematographese/geopule-geokhorikon-dedomenon-inspire-ellenikou-ktematologiou>).
  Short term, apply the same filter as Rome. Better, digitise heights from the 1878 Curtius and Kaupert survey
  (below) and check them against rescue-excavation levels.

## Rome, AD 320

### Plans, excavations and GIS

- **SITAR** (above). Era fit: all periods, each record dated. Licence open (CC BY-SA 4.0). Confidence A/B.
- **SITAR WebGIS and API**: <https://www.archeositarproject.it/webgis/>. The open-data page also documents a
  JSON REST API and vector download from the viewer. Older papers describe the same licence:
  <https://www.archcalc.cnr.it/indice/Suppl_9/09_Serlorenzi_et_al.pdf>.
- **Fasti Online** (AIAC), excavation seasons database, CC BY-SA 4.0: <https://www.fastionline.org/>. The site sits
  behind a bot check. No bulk download was found. Use for season-level reports inside the extent.
- **Stanford Digital Forma Urbis Romae**: <https://formaurbis.stanford.edu/>. Fragment photos and models are for
  research and personal use only (<https://formaurbis.stanford.edu/docs/FURcopyright.html>). Licence restricted.
  Era fit: Severan, AD 203 to 211, not AD 320. Use it to read fragments; take geometry from SITAR's layer instead.
- **Lanciani, Forma Urbis Romae (1893 to 1901)**: public domain by age. Wikimedia Commons holds 19 sheet files
  only, not the full 46: <https://commons.wikimedia.org/wiki/Category:Maps_from_the_Forma_Urbis_Romae_by_Rodolfo_Lanciani>.
  David Rumsey's GeoTIFF needs sign-in. Kind: measured plus 1890s interpretation. Confidence B.
- **Nolli, Pianta Grande di Roma (1748)**: Stanford raster is CC BY-NC-SA 4.0 (<https://purl.stanford.edu/nn217br6628>).
  The map itself is public domain; use a public-domain scan if geometry is traced.
- **Pleiades**: <https://pleiades.stoa.org/downloads>, CC BY. Point gazetteer, not footprints. Confidence B.
- **Platner and Ashby, Topographical Dictionary (1929)** on LacusCurtius, public domain text. Entries checked:
  `Lacus`, `Meta_Sudans`, `Colossus_Neronis` under
  `https://penelope.uchicago.edu/Thayer/E/Gazetteer/Places/Europe/Italy/Lazio/Roma/Rome/_Texts/PLATOP*/`.
  Era fit: compiled 1929, before the 1930s clearances; dimensions predate later excavation. Confidence B.
- **DARMC** (now Mapping Past Societies): the site refused our requests (HTTP 403) and no licence text was read.
  Its layers are empire-scale (Barrington Atlas based). The project claims DARMC gives Rome's regiones, walls and
  aqueduct courses: verify that city-scale layers exist before keeping that citation.

### Streets and roads

- **Itiner-e**, Roman roads around AD 150, CC BY 4.0 per <https://www.itiner-e.org/about>; static release on Zenodo
  (record 17122148, GeoJSON, GPKG, SHP). The Zenodo licence field is empty. Use: consular road exits only.
- **AWMC geodata**, Barrington-derived roads and aqueducts, ODbL (<https://github.com/AWMC/geodata>). Scale too
  coarse for streets inside the extent.
- **Inside the extent** no open vector street network for AD 320 was found. Streets must stay traced from Lanciani,
  SITAR features and the Marble Plan, and should stay marked as inferred where no feature supports them.

### Water and drainage

- **Frontinus, De aquaeductu** (LacusCurtius text): <https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Frontinus/De_Aquis/home.html>.
  Primary text, Flavian date, not AD 320 counts.
- **Aquae Urbis Romae** (IATH, K. W. Rinne): <https://waters.iath.virginia.edu/>. The site states its interactive
  maps stopped working with Flash; its database and bibliography still load. Licence restricted (see project page).
- **Cloaca Maxima laser survey (2012)** for the Soprintendenza: a georeferenced 3D model exists, reported at
  <https://visivalab.com/en/portfolio-item/archeorobot-underground-digitalization-of-the-cloaca-maxima/>. Not public.
  Access unknown.
- **Lacus counts**: the regionary catalogues are the source of the "over 1,300" figure in the Rome notes. Check the
  exact total against the Platner `Lacus` entry before quoting a number.

### Measured 3D and imagery

- **Digitales Forum Romanum** (Humboldt-Universitat Berlin): <https://www.projekte.hu-berlin.de/de/digitales-forum-romanum>.
  Phase reconstructions from the archaic period to late antiquity. Terms found: private, teaching and research use
  with credit, other publication by written permission. Kind: hypothesis. Licence restricted. Use: compare our
  Forum massing for the late-antique phase; do not copy.
- **Gismondi, Plastico di Roma imperiale** (1:250, Rome in the age of Constantine), museum record:
  <https://www.museociviltaromana.it/en/collezioni/percorsi_per_sale/plastico_di_roma_imperiale/plastico_di_roma_imperiale_veduta_generale>.
  Kind: hypothesis built 1933 onward. Photos restricted. Date fit is good, evidence base is pre-war.
- No openly licensed measured scan of a Forum or Colosseum monument was confirmed in this pass.

## Athens, c. 400 BC

### Plans, excavations and GIS

- **Mapping Ancient Athens** (above). Licence restricted. Confidence A for locations, period tags per report.
- **Archaeology in Greece Online / Chronique des fouilles en ligne** (EFA and BSA): <https://chronique.efa.gr/>.
  Free, searchable fieldwork reports with locations. Not formal publication; follow each entry to its report.
- **Archaiologikon Deltion, Chronika**: the primary record of Athens rescue digs. Some older volumes are free in the
  University of Thessaly repository (example <https://ir.lib.uth.gr/xmlui/handle/11615/23910>). Coverage partial.
- **DAI Kerameikos**: series and reports at <https://publications.dainst.org/books/dai/catalog/series/kerameikos>,
  latest field report DOI <https://doi.org/10.34780/d7a2-2a9u>. Licence per item. Not opened item by item here.
- **Pleiades** places, CC BY, as for Rome.
- **Archaeological Cadastre of Greece** (`archaeologicalcadastre.culture.gr`): the host did not resolve from our
  network. Access unknown.

### Walls, streets and civic buildings

- **Theocharaki, "The Ancient Circuit Wall of Athens"**, Hesperia 80 (2011) 71-156, free PDF:
  <https://ascsa.edu.gr/uploads/media/hesperia/hesp.80.1.0071.pdf>. Surveyed wall remains plotted on a modern map,
  four courses and 15 phases. Use: replace the compressed Themistoclean circuit where it falls inside our extent.
- **Costaki, The Intra Muros Road System of Ancient Athens** (PhD, Toronto, 2006): catalogue record
  <https://zenon.dainst.org/Record/000853553>. No free full text found. Restricted.
- **Agora XXVIII, The Lawcourts at Athens** (open PDF above). Needed for the "Heliaia" label.
- **Shear, "The Monument of the Eponymous Heroes in the Athenian Agora"**, Hesperia 39 (1970):
  <https://www.ascsa.edu.gr/uploads/media/hesperia/147592.pdf>. The paper places the Ath. Pol. reference in the
  later 4th century BC and finds an earlier structure under the north end. Needed for the 400 BC Agora.

### Historic topography

- **Curtius and Kaupert, Karten von Attika (1881 to 1903)**, Heidelberg scans (DOI 10.11588/diglit.1556):
  <https://digi.ub.uni-heidelberg.de/diglit/curtius1881ga>. Public domain by age; the scan licence page sat behind a
  bot check. Kind: historic survey before modern Athens grew. Confidence B.
- **Dipylon, Karten von Attika webGIS**: <https://dipylon-kartenvonattika.org/en/>. Georeferenced and merged sheets,
  open access per the project (<https://dipylon.org/en/2021/04/01/karten-von-attika-and-gisc-antiquities-and-topography-of-attica-in-the-era-of-digital-humanities/>).
  Licence for reuse unknown. Paper: <https://mdpi.com/2673-7086/3/2/21>.
- **Curtius and Kaupert, Atlas von Athen (1878)**, city plan at 1:12,500. A PDF copy is at
  <https://omekas.mom.fr/files/original/b7999462a02db257910db3240c27ae44081be07c.pdf> (15 MB, contents not checked).
  A Harvard georeferenced raster "Athens, Greece, 1878" is indexed at
  <https://geodata.libraries.mit.edu/record/gisogm:edu.harvard:8c557acfbb7d>; access terms not checked.
  Whether the city plan carries contours or only hachures is not verified.
- **DAI Athens aerial mosaics 1941 to 1943**, 710 photos rebuilt into mosaics: <https://geoserver.dainst.org/catalogue/#/map/8488>.
  Non-commercial with credit, plus Ministry permission for monument images. The checked map's bbox starts at
  23.741 E, east of the Acropolis; coverage of the centre is unverified.

### Water

- **Peisistratid aqueduct**, Hydria Project: <https://www.hydriaproject.info/en/case-studies/the-peisistratos-aqueduct-of-athens/waterworks>.
  Hymettos springs, tunnel up to 14 m deep, clay pipes about 20 cm bore, sections found in Metro works. Secondary
  summary; dates differ across sources. Confidence B.
- **NTUA ancient hydraulic works database**: <https://www.itia.ntua.gr/ahw/work/12/>. Licence unknown.
- **Klepsydra spring**: Pleiades <https://pleiades.stoa.org/places/538107005> and Parsons, Hesperia 12 (1943).
  The fountain house dates to the 470s or 460s BC, so it stands in 400 BC. It appears only in a builder file here.

### Measured 3D and imagery

- **Parthenon drone photogrammetry**, CC BY 4.0, Zenodo record 10319004 (GLB, 26 MB, sourced via Objaverse and
  Sketchfab). Modern ruin state, maker's capture permit unknown. Use only as a massing and rock-surface check.
- **ASCSA on Sketchfab** (Royal Stoa and others): view-only, no download, no licence in the API.
- **Plan en relief de l'Acropole**, Lyon, CC BY-NC-SA 2.0, Zenodo record 10331374. Hypothesis. NC.
- **Ancient Athens 3D** (D. Tsalkanis): reconstructions, licence not stated. Hypothesis.

## Contradictions with project files

| Project claim | Evidence | Action |
|---|---|---|
| Rome notes: AD 320 is the baseline of "Stanford Forma Urbis". | The Marble Plan is Severan, AD 203 to 211 (Stanford project). The Gismondi model shows the age of Constantine. | Reword: AD 320 follows the Gismondi model; the Marble Plan is a Severan input. |
| Rome and Athens notes call Copernicus GLO-30 a DEM. | The tile name says DSM; Athens bakes it unfiltered. | Call it a surface model; filter Athens; prefer the bare-ground sources above. |
| Athens Agora shows "Heliaia". | Stroud (Hesperia Supplement 29, 1998) reads the 374/3 BC grain-tax law as storing grain in the Aiakeion and identifies the rectangular peribolos as the Aiakeion. See Agora XXVIII. | Label as "Rectangular Peribolos (Heliaia or Aiakeion, disputed)". Confidence C. |
| Athens Agora places the Eponymous Heroes for 400 BC. | Shear 1970: the excavated monument is a 4th-century structure over an earlier one. | Mark position for 400 BC as uncertain, or drop it. |
| Athens: Themistoclean wall compressed to frame the extent. | Theocharaki 2011 plots surveyed wall remains. | Use surveyed course where it crosses the extent. |
| Athens: Theatre of Dionysos rectilinear seating. | A scholarly reconstruction (Gebhard, Hesperia 43, 1974), not settled. | Keep, but label hypothesis. Confidence C. |
| Rome: DARMC gives regiones, walls, aqueduct courses. | Not verifiable from here; layers are empire-scale. | Re-source walls and aqueducts from SITAR or Lanciani, or verify DARMC. |
| Rome: Colossus missing from the map. | Platner `Colossus_Neronis`: restored as the Sun after Commodus "and so remained", citing the Regionary catalogue (Reg. IV) and the calendar of Philocalus; Hadrian's brick-faced pedestal, 7 m square, between the Colosseum and the Temple of Venus and Roma. | Add the pedestal and statue at that spot. Confidence B. |

## Known gaps

- No open bare-ground DTM for Athens, and no verified pre-modern contour vectors for Athens.
- No open vector street network for either city at our dates. Street geometry stays inferred and must be labelled.
- No openly licensed measured 3D scans of the key monuments were confirmed.
- The ASCSA Agora excavation database (`agora.ascsa.net`) and Arachne sit behind proof-of-work bot checks; their
  plan, drawing and image terms were not read.
- Ficuciello's *Le strade di Atene* (2008) and the Greek multi-volume *Topografia di Atene* were not reached.
- SITAR feature heights are mostly modern rescue digs; coverage inside the Forum and Palatine parks is not measured.
- Counts in this file come from the live services on the check date and will drift.

## Recommended next steps

1. Rome terrain: pilot a rebake on one district from SITAR 1909 contours and 1924 spot heights. Compare with the
   current grid at the SITAR feature heights. Decide on the CC BY-SA terms first.
2. Athens terrain: apply a canopy filter now. Then digitise spot heights from the 1878 survey and request the
   Cadastre DEM.
3. Athens Agora: relabel the Heliaia and Eponymous Heroes as above, citing Agora XXVIII and Shear 1970.
4. Athens walls: check the circuit inside the extent against Theocharaki 2011.
5. Ask Dipylon whether street, well and wall vectors from Mapping Ancient Athens can be reused under a licence.
