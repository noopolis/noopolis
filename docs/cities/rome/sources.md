# Imperial Rome (AD 320): Sources, Dimensions, and Design Choices

This document records the historical date, open citable sources, published dimensions, and the boundary between what is archaeologically attested and what is inferred in Noopolis's Imperial Rome world (`packages/registry/cities/rome/`). No third-party 3D models, meshes, or textures are copied; all geometry is procedurally constructed from published measurements and plans.

## 1. Stated Date: AD 320 (Reign of Constantine I)

AD 320 is the standard benchmark date used by major reconstructions of ancient Rome (including Italo Gismondi's *Plastico di Roma Imperiale* at the Museo della Civilta Romana and the *Rome Reborn* / Stanford *Forma Urbis* baseline). By AD 320, before Constantine began shifting imperial focus to Constantinople (founded AD 324, dedicated AD 330), the classical monumental core stood at its fullest development:

- The **Arch of Constantine** (dedicated AD 315) stands beside the **Meta Sudans** on the Via Triumphalis.
- The **Basilica of Maxentius and Constantine** (completed AD 312 to 315) dominates the Velian ridge above the Forum Romanum.
- The **Curia Julia** and **Basilica Julia** stand in their Diocletianic restorations (after the AD 283 fire).
- The **Temple of Venus and Roma** stands in Maxentius's vaulted restoration (after the AD 307 fire).
- The **Colosseum**, **Circus Maximus**, **Imperial Fora** (Trajan, Augustus, Nerva, Caesar, Templum Pacis), **Palatine** palaces (**Domus Flavia**, **Domus Augustana**, **Domus Tiberiana**, **Stadium of Domitian**, **Septizodium**), **Capitoline** temples (**Jupiter Optimus Maximus**, **Juno Moneta**, **Tabularium**), **Baths of Trajan**, **Theatre of Marcellus**, **Arcus Neroniani** aqueduct branch, and Tiber bridges (**Pons Fabricius**, **Pons Cestius**, **Pons Aemilius**, **Pons Sublicius**) are all intact and in active use.

## 2. Open Citable Sources

- **Severan *Forma Urbis Romae*** (AD 203 to 211, scale ~1:240): Stanford Digital Forma Urbis Romae Project (`formaurbis.stanford.edu`), used as reference for block grain, portico rhythms, *tabernae* fronts, and Subura / Forum Boarium / Circus Maximus / Baths of Trajan footprints.
- **Rodolfo Lanciani, *Forma Urbis Romae*** (1893 to 1901, 46 sheets at 1:1000, public domain): street alignments (Via Sacra, Argiletum, Clivus Suburanus, Vicus Patricius, Vicus Tuscus, Vicus Iugarius, Via Nova, Via Triumphalis, Via Lata, Via Ostiensis), river quays, and excavated building walls.
- **Pleiades Gazetteer of Ancient Places** (`pleiades.stoa.org`, CC BY 3.0) and **DARMC (Digital Atlas of Roman and Medieval Civilizations)** (`darmc.harvard.edu`, open GIS layers): WGS84 coordinates for Rome's fourteen Augustan *regiones*, Servian and Aurelian wall alignments, aqueduct courses (*Aqua Claudia / Arcus Neroniani*, *Aqua Marcia*), and consular road exits.
- **Digital Augustan Rome** (`digitalaugustanrome.org`, University of Arizona, ed. David Gilman Romano) and **LTUR (*Lexicon Topographicum Urbis Romae*, ed. E. M. Steinby, 1993 to 2000)** / **Platner & Ashby, *A Topographical Dictionary of Ancient Rome* (1929, public domain via LacusCurtius)**: published metric footprints, heights, orientations, and interior functions of the major monuments.
- **Notitia Urbis Romae & Curiosum (Regionary Catalogues, 4th century AD)**: district counts of *insulae*, *domus*, *balnea*, *horrea*, and *lacus* (public street fountains) across Regiones III, IV, VIII, X, XI, and XIV.
- **Roma Ciampino (WMO Station 16239) 1991 to 2020 Climate Normals** (NOAA NCEI / Servizio Meteorologico AM): monthly temperatures, diurnal ranges, precipitation totals, wet days, humidity, and sea-breeze wind speed for the `rome` climate preset.
- **Roman Law & Daily Life**: *Lex Iulia Municipalis* (*Tabula Heracleensis*, 45 BC, banning wheeled supply carts from Rome between sunrise and the tenth hour with exceptions for temples and public works), Martial (*Epigrams* 4.8 on the Roman hourly timetable: *salutatio* at hours 1 to 2, courts and business at hours 3 to 5, midday rest at hour 6, exercise and baths at hours 7 to 8, *cena* from hour 9), Juvenal (*Satire* 3 on Subura *insulae* and nocturnal wagon noise), Frontinus (*De Aquaeductu Urbis Romae* on aqueduct distribution and public *lacus* basins), and Vitruvius (*De Architectura* VI on *domus* room programs).

## 3. Extent, Projection, and Districts

- **Scene origin (`map.origin`)**: `[41.8925, 12.4853]` (Forum Romanum centre), projected at `CITY_UNIT = 2.4` m per scene unit (same metric scale as all other real-city worlds).
- **Extent**: `41.8832` N to `41.8982` N, `12.4738` E to `12.4988` E (~1.67 km N-S by ~2.07 km E-W, ~3.45 km^2).
- **Districts (aligned to Augustan *Regiones*)**:
  - `forum-capitoline` (**Regio VIII: Forum Romanum & Capitoline**): Forum Romanum, Imperial Fora, Tabularium, Temple of Jupiter Optimus Maximus, Vicus Iugarius, Vicus Tuscus.
  - `subura` (**Regio IV: Templum Pacis & Subura**): Argiletum, Clivus Suburanus, Vicus Patricius, Templum Pacis, Basilica of Maxentius, dense brick *insulae* and *tabernae*.
  - `colosseum-oppian` (**Regio III: Isis et Serapis & Oppian**): Flavian Amphitheatre (Colosseum), Ludus Magnus, Baths of Trajan, Baths of Titus, Arch of Constantine, Meta Sudans, Caelian approach of the Arcus Neroniani.
  - `palatine-circus` (**Regio X & XI: Palatine, Circus Maximus & Forum Boarium**): Domus Flavia, Domus Augustana, Stadium of Domitian, Domus Tiberiana, Septizodium, Circus Maximus, Forum Boarium, Theatre of Marcellus, Tiber Island, and the four ancient Tiber bridges.

## 4. What Is Attested vs. What Is Inferred

### Archaeologically Attested (coordinates, footprints, and published dimensions)

| Feature | Published Dimensions (m) | Status / Basis |
|---|---|---|
| **Colosseum (Flavian Amphitheatre)** | 189 x 156 oval, 48.5 m tall; arena 83 x 48 | Extant structure & survey; 4-storey travertine facade (Tuscan, Ionic, Corinthian arcades + Corinthian attic) |
| **Circus Maximus** | ~600 x 140 overall, track ~550 x 80, spina ~335 m | Excavated hemicycle, Forma Urbis fragments, Pleiades/Lanciani alignment |
| **Curia Julia** | 27 x 18 footprint, ~21 m tall | Extant Diocletianic brick hall in the Forum Romanum |
| **Basilica Julia** | ~101 x 49 footprint, ~22 m tall | Excavated podium & pier grid along the south side of the Forum |
| **Basilica Aemilia** | ~94 x 29 footprint, ~22 m tall | Excavated Tabernae Novae portico and nave on the north side of the Forum |
| **Basilica of Maxentius & Constantine** | ~100 x 65 footprint, central vault ~35 m | Extant north aisle vaults, Constantinian south portico, and west apse |
| **Temple of Saturn** | ~40 x 22.5 podium, 11 m columns | Extant Ionic hexastyle pronaos and travertine podium (Aerarium) |
| **Temple of Venus and Roma** | ~145 x 100 platform, double-apsed cella ~28 m | Extant podium and Maxentian coffered apses on the Velia |
| **Temple of Jupiter Optimus Maximus** | ~62 x 53 podium, ~28 m gable | Excavated cappellaccio foundations on the south Capitoline summit |
| **Tabularium** | ~73 x 45 trapezoidal substructure, ~24 m | Extant peperino arcaded gallery overlooking the Forum |
| **Forum of Trajan & Basilica Ulpia** | Forum court ~120 x 90; Basilica Ulpia ~170 x 58; Column 38 m | Excavated hemicycles, Basilica Ulpia columns, extant Trajan's Column |
| **Forum of Augustus & Mars Ultor** | ~125 x 90 enclosure; temple ~36 x 26; 33 m Subura firewall | Extant peperino firewall, Mars Ultor podium, flanking exedrae |
| **Domus Flavia, Domus Augustana & Stadium** | Palatine terrace ~340 x 210 overall; Stadium ~160 x 48 | Excavated Domitianic imperial palace and sunken peristyle |
| **Baths of Trajan (Thermae Traiani)** | ~330 x 315 outer peribolus; central block ~190 x 140 | Forma Urbis fragments, extant exedrae on the Oppian Hill |
| **Theatre of Marcellus** | 130 m diameter semicircle, ~32 m tall | Extant travertine arcades near the Tiber |
| **Tiber River & Ancient Bridges** | Tiber ~75 to 95 m wide; Insula Tiberina ~270 x 67 m | Extant Pons Fabricius (62 BC), Pons Cestius, Pons Aemilius pier, attested Pons Sublicius site |
| **Arcus Neroniani (Aqua Claudia branch)** | Piers ~2.3 x 2.1 m, ~7.75 m bays, up to ~16 m tall | Extant brick arcades across the Caelian toward the Palatine |
| **Major Streets** | Via Sacra, Argiletum, Clivus Suburanus, Vicus Tuscus, Vicus Iugarius, Via Triumphalis, Via Nova | Excavated basalt (*selce* / *silex*) paving and Lanciani alignments |

### Historically Inferred (grounded in type studies, never invented wholesale)

- **Subura, Velabrum, Caelian, Aventine, and Transtiberim urban fabric**: Because only 10 to 15% of the Severan *Forma Urbis* survives, individual residential *insulae* and aristocratic *domus* parcels outside excavated footprints are generated along Lanciani's attested street corridors using published Roman urban dimensions (Ostia Antica and Rome Aracoeli insulae: 14 to 24 m frontages, 3 to 5 storeys / 11 to 18 m height, brick-faced concrete *opus latericium* with warm ochre/terracotta plaster, travertine ground lintels, and low-pitched 18 to 22 degree terracotta *tegulae* roofs; Palatine/Oppian/Caelian *domus* with central courtyard holes).
- **Exact street-fountain (*lacus*) positions**: The Regionary Catalogues attest over 1,300 public fountains across the fourteen *regiones* (roughly one per neighbourhood intersection). Fountain basins are placed at major Subura, Forum Boarium, and Velabrum street junctions along the aqueduct supply axes, plus the attested **Meta Sudans** beside the Colosseum.
- **Households, personal names, and daily schedules**: Noopolis's 48 named residents and 5,000 statistical cohort inhabitants are fictional composite Roman citizens, freedmen, slaves, shopkeepers, priests, vigiles, and senators bearing historically attested Latin naming patterns (*tria nomina* for citizens, Greek/Latin cognomina for freedmen and slaves) and living by Martial's attested Roman hourly rhythm (*salutatio* 06:00 to 07:30, Forum courts/markets/craft 07:30 to 13:00, *thermae* bathing 13:30 to 16:30, *cena* 17:00 to 20:00, nocturnal supply carts and *vigiles* fire patrols after dusk).
- **Flat-datum ground plane**: Noopolis's street engine currently renders real-city maps on a single ground datum (`GROUND_Y`), so the vertical elevation of the Capitoline, Palatine, Oppian, and Caelian hills is conveyed through taller podium substructures (Tabularium, Domus Augustana, Temple of Jupiter) and terraced retaining walls rather than a 3D heightfield.
