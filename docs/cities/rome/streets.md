# Imperial Rome (AD 320): streets, bridges and squares

Code: `packages/builder/scripts/city-map-bake-rome-streets.ts`. A street has an ancient name only where the sources
attest that name on that line. Every other street is a plausible link with no name. Confidence: A sure, B likely,
C conjecture. Ground and river are in [terrain.md](terrain.md).

Main sources: [Lanciani, *Forma Urbis Romae*](https://commons.wikimedia.org/wiki/Category:Forma_Urbis_Romae_by_Edizioni_Quasar) (1893-1901, Public Domain) as the base for streets; [Pleiades](https://pleiades.stoa.org/downloads) (CC BY 3.0) for points; [SITAR Open Geoservices](https://www.archeositarproject.it/open-data/) `sitar:forma_urbis` ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) for Severan Marble Plan fragment cross-checks (2,014 features in Campus Martius); Platner and Ashby, *A Topographical Dictionary of Ancient Rome* (1929, [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Gazetteer/Places/Europe/Italy/Lazio/Roma/Rome/_Texts/PLATOP)); LTUR (Steinby, 1993-2000).

## Named streets

| Street | Line | Confidence |
|---|---|---|
| Via Sacra | Forum, Velia, Arch of Titus (Pleiades), Meta Sudans (Pleiades) | A |
| Clivus Capitolinus | Forum, between Saturn and the Tabularium, up to the Area Capitolina | A |
| Clivus Palatinus | Arch of Titus up to the palace front | A |
| Clivus Argentarius | Forum past the Carcer (Pleiades Tullianum) to the head of Via Lata | B |
| Via Lata | North from the Capitoline's foot along today's Via del Corso | A |
| Argiletum | Forum, between the Curia and the Basilica Aemilia, to the Subura | A |
| Clivus Suburanus | Subura east along Via in Selci | A |
| Vicus Patricius | Subura north-east past the Pleiades point to S. Pudenziana | B |
| Vicus Sandaliarius | Velia north to the Subura | C |
| Vicus Cyprius | Subura to the Oppian | B |
| Vicus Tuscus | Forum, between Basilica Julia and Castor, to the Velabrum and Circus | A |
| Vicus Iugarius | Saturn's west side to the Forum Holitorium | A |
| Via Nova | Arch of Titus along the Palatine's foot to the Velabrum | B |
| Clivus Scauri | Valley floor up the Caelian (Pleiades point) | A |
| Clivus Publicius | Circus Maximus SW past Temple of Mercury and Baths of Sura to the Greater Aventine temple precinct (Lanciani Tav. 34-35) | A |
| Via Appia | From Porta Capena (Pleiades 41.8840, 12.4910) south along the east flank of the Baths of Caracalla | A |
| Via Ostiensis | South from Portus Tiberinus through Porta Trigemina, Arco di San Lazzaro, Emporium and Porta Ostiensis (Lanciani Tav. 34, 40, 44) | A |
| Vicus Armilustri | Greater Aventine crest road connecting Juno Regina, Armilustrium, Diana Aventina, Decius and Dolocenum down to Via Ostiensis (CIL VI 975; Lanciani Tav. 34, 40) | A |
| Vicus Piscinae Publicae | Circus Maximus south past Piscina Publica and Lesser Aventine to Porta Ostiensis (CIL VI 975; Lanciani Tav. 35, 41, 44) | A |
| Via Ardeatina | South from Vicus Piscinae Publicae through Porta Naevia past Castra Cohortis IV Vigilum to Porta Ardeatina (Lanciani Tav. 41, 45) | A |
| Via Nova Antoniniana | Caracalla's grand paved boulevard fronting the NE facade of the Baths of Caracalla (HA Caracalla 9.9; Lanciani Tav. 42) | A |
| Via Caelimontana | Ridge road from the Lateran node past San Clemente to the Lateran and Porta Asinaria (Lanciani Tav. 36-37) | A |
| Vicus Drusianus | Porta Metronia up the Navicella slope, east of the Macellum Magnum, to the Arcus Dolabellae (Lanciani Tav. 36, 42) | B |
| Via Latina | From the intramural Via Appia south-east to Porta Latina (Lanciani Tav. 42) | A |
| Via Aurelia | West from Pons Aemilius along Via della Lungaretta up Janiculum through Porta Aurelia (Lanciani Tav. 27-28) | A |
| Via Portuensis | Southwest from Pons Aemilius past Coriaria Septimiana and S. Cecilia through Porta Portuensis (Lanciani Tav. 28, 34) | A |
| Vicus Censorius | Tiber Island street between Pons Fabricius and Pons Cestius (Pleiades 894727084; CIL VI 975) | B |
| Via Recta | East-west from Via Lata past Baths of Nero to the Tiber (Lanciani PD) | A |
| Via Tecta | Covered portico street linking Circus Flaminius toward the western Tiber bend (Lanciani PD) | B |
| Vicus Pallacinae | South-east link from the Circus Flaminius and Balbus area toward Via Lata (Lanciani PD) | B |

## Bridges

Each bridge crosses at its Pleiades mid point. The bake finds the shortest crossing over the traced channel and lands
each end on dry ground.

| Bridge | Mid point | Confidence |
|---|---|---|
| Pons Fabricius | 41.89108, 12.47824 | A |
| Pons Cestius | 41.89005, 12.47729 | A |
| Pons Aemilius | 41.88934, 12.47937 | A |
| Pons Sublicius | 41.8862, 12.4787 | C, timber bridge, site argued |
| Pons Aelius | 41.9018, 12.4664 | A, Hadrianic travertine bridge to Mausoleum of Hadrian |
| Pons Aurelius | 41.89234, 12.47075 | A, Severan stone bridge joining Campus Martius Regola to Transtiberim (Pleiades 726542221) |
| Pons Neronianus | 41.9011, 12.4648 | B, ruined river piers in AD 320 |

## Removed or renamed

| Old name | Why | Now |
|---|---|---|
| Alta Semita | Real street, but on the Quirinal ridge outside the map | Unnamed Subura link |
| Via Triumphalis | The ancient road is on the Vatican side; the modern name of Via di San Gregorio | Unnamed |
| Via Triumphalis Flaminia | Not attested; it also ran down the Capitoline cliff | Removed |
| Via Circensis | Not attested | Unnamed roads on both Circus flanks |
| Via Labicana, Via Tusculana | Both began at city gates outside the map | Unnamed |
| Clivus Pullius | Wrong place (it is on the Esquiline) | Removed |
| Vicus Argentarius, Via Fori Traiani | Not attested; ran through the Forum of Trajan | Removed |
| Ambulatio Colossei, Semita Palatina, Vicus Suburanus Minor | Not attested; crossed baths and the palace | Removed |
| Via Transtiberina, Ripa Tiberis | Not attested | Unnamed bank roads |

Via Lata no longer crosses the Forum of Trajan and the Basilica Ulpia. Before this change, 21 street lines crossed a
monument. Now only roads under the arches of the Arcus Neroniani do, as the real streets did.

## Squares added

| Square | Basis | Confidence |
|---|---|---|
| Forum Holitorium | Pleiades point south of the Theatre of Marcellus; extent estimated | B |
| Sacred area of Largo Argentina (no label, ancient name unknown) | Pleiades; standing temples A to D | A |

## Monuments placed by the gazetteer

Monument centres are in `city-map-bake-rome-monuments.ts`; `rome-geography.test.ts` holds them to these points and
checks that no two monuments overlap and no street crosses one. Pleiades is CC BY; OpenStreetMap outlines were read as
coordinates only (ODbL), not traced into the map.

| Monument | Before | Now | Basis | Confidence |
|---|---|---|---|---|
| Septizodium | 138 m off | Pleiades 705506085 (41.88555, 12.4885); OSM site 15 m away | Pleiades | B for the site, C for its 88 m facade line |
| Templum Divi Claudii | 105 m off | Pleiades 645216382 (41.88759, 12.49337) | Pleiades | B |
| Palatine palace (one block for the Domus Flavia, Domus Augustana and Stadium) | 77 m north of their mean | 41.8882, 12.4870, within 15 m of the mean of the three Pleiades points | Pleiades | B |
| Thermae Traiani (main block) | 70 m south of the precinct centre | 41.8927, 12.4960, midway between the excavated west exedra (12.4939) and east remains (12.4981) | OSM remains, source atlas | C |
| Colossus of Sol | Missing | Pedestal 16.4 x 13.7 m at Pleiades 527986452, the outline kept in the paving after the 1936 demolition | Pleiades, OSM outline | A for the site |

The Pleiades point for the Baths of Trajan (41.89241, 12.49735) sits on the east remains, not the precinct centre, so
it was not used. The Baths of Titus have only a rough Pleiades point and stay where they were.

The Colossus stood here from Hadrian (Historia Augusta, *Hadrian* 19.12) and is listed in the Chronograph of 354.
Its statue is 106.5 Roman feet, about 31.5 m (Pliny, *NH* 34.45). Platner gives the pedestal as 7 m square, which
reads as the surviving core in 1929; the map uses the larger outline marked in today's paving. The pedestal height is
not published; 6 m is assumed. Pose, radiate crown, rudder and globe follow coin images and are a hypothesis.
The unnamed road circling the north-west side of the Colosseum routes past the west side of the Colossus with 4.03 m
clearance beyond its drawn carriageway and sidewalk width (and 2.43 m beyond the Temple of Venus and Roma).

The Circus north road now meets the Circus at its north-east bend, between the Septizodium and the cavea.

## Gaps, by priority

1. Smaller offsets of 20 to 31 m from Pleiades points (Temple of Jupiter, Juno Moneta, Basilica Ulpia, Venus
   Genetrix, Templum Pacis, Theatre of Marcellus). These are within the spread between a Pleiades point and a
   building's centre, so they were left.
2. Campus Martius monuments (Theatre of Pompey, Porticus Pompei, Theatre and Crypta of Balbus, Largo Argentina temples
   A to D, Pantheon, Baths of Agrippa and Nero, Stadium of Domitian, Saepta Julia, Porticus Octaviae and Minucia,
   Circus Flaminius) are now placed and cross-checked against SITAR `sitar:forma_urbis` (CC BY-SA 4.0). Outer districts
   (Baths of Constantine, Baths of Diocletian, Baths of Caracalla, Aurelian Wall circuit, Transtiberim) follow next.
3. The Septizodium's facade line and the Baths of Trajan's main block can now be refined directly from SITAR
   `sitar:forma_urbis` fragments (CC BY-SA 4.0) in the Central Core / Esquiline passes.
4. Transtiberim street grid, five bridges (including Pons Aurelius), Vicus Censorius, Via Portuensis and the Aurelian Wall Janiculum circuit are now built in `city-map-bake-rome-transtiberim-{streets,monuments}.ts` (see [transtiberim.md](transtiberim.md)).
5. Aventine, Emporium, Testaccio and Piscina Publica streets, plazas, monuments and the southern Aurelian Wall circuit (Porta Ostiensis and Porta Ardeatina) are now built in `city-map-bake-rome-aventine-{streets,monuments}.ts` (see [aventine.md](aventine.md)).
6. Caelian, Lateran and Porta Capena streets, monuments and the Aurelian Wall reach with Porta Metronia, Porta Asinaria, Porta Latina and Porta Appia are built in `city-map-bake-rome-caelian-{data,streets,monuments}.ts` (see [caelian.md](caelian.md)).
7. Esquiline Part A (Colosseum valley, Velia, Oppian and Subura) monuments, streets, Via Labicana and Vicus Capitis Africae are built in `city-map-bake-rome-esquiline-{data,streets,monuments}.ts` (see [esquiline.md](esquiline.md)); Part B (Esquiline plateau, gardens and Sessorium) is built in `city-map-bake-rome-esquiline-b-{data,streets,monuments}.ts`.
8. Quirinal, Viminal, Pincian and Via Lata (Regiones VI and VII) monuments, streets and walls are built in `city-map-bake-rome-quirinal-{data,streets,monuments}.ts` (see [quirinal.md](quirinal.md)).

Society text no longer names removed streets: homes use Via Aurelia, Caput Africae (a Regio II locality near the
Ludus Magnus, Platner) or a plain description, and the night windows drop Via Triumphalis.

## The arches

`rome-triumphal-arches.ts` draws the Arch of Constantine after the monument that stands (25.7 by 7.4 m, 21 m high; bays of
6.5 and 3.4 m; four free Corinthian columns of giallo antico on each face; Hadrian's roundels on porphyry; the frieze of
AD 312; eight Dacians; eight panels of Marcus Aurelius; the dedication *CIL* VI 1139, shortened). The Arcus Novus and the
Arch of Claudius are known from carved pieces, a drawing and the inscription *CIL* VI 920: their single bay, paired columns
and panels are a reconstruction with the same parts.

## Open ground

`city-map-bake-rome-infill.ts` parcels out the ground the streets and blocks leave open: houses near a street, workshops with
yards, walled kitchen gardens and paved yards. The plots are typical, not attested, and carry no name. The Forum valley and
the Palatine are left out (`INFILL_OTHER_AREAS`): their open ground belongs to monuments still to be built.

## People

The city inside the wall holds 500,000 statistical inhabitants (`packages/registry/populations/imperial-rome`, the lower
figure of the usual range). Market, midday meal, errands, baths and dinners spread over the day, so between 07:30 and 18:00 at
least 3% are always under way (`live-rhythm.test.ts`). Four public gardens are places of their own: the groves round the
Mausoleum of Augustus (Suetonius, *Augustus* 100), the Horti Caesaris (left to the people by Caesar, Suetonius, *Julius*
83), the Horti Maecenatis and the Campus Esquilinus (Horace, *Satires* 1.8.14).
