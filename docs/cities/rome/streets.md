# Imperial Rome (AD 320): streets, bridges and squares

Code: `packages/builder/scripts/city-map-bake-rome-streets.ts`. A street has an ancient name only where the sources
attest that name on that line. Every other street is a plausible link with no name. Confidence: A sure, B likely,
C conjecture. Ground and river are in [terrain.md](terrain.md).

Main sources: [Pleiades](https://pleiades.stoa.org/downloads) (CC BY) for points; Platner and Ashby,
*A Topographical Dictionary of Ancient Rome* (1929, [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Gazetteer/Places/Europe/Italy/Lazio/Roma/Rome/_Texts/PLATOP));
LTUR (Steinby, 1993-2000); Lanciani, *Forma Urbis Romae* (1893-1901).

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
| Clivus Publicius | Circus up the Aventine | A |
| Via Appia | From Porta Capena (Pleiades 41.8840, 12.4910) | A |
| Via Ostiensis | South under the Aventine by the river | B |
| Via Aurelia | West from Pons Aemilius along Via della Lungaretta | B |

## Bridges

Each bridge crosses at its Pleiades mid point. The bake finds the shortest crossing over the traced channel and lands
each end on dry ground.

| Bridge | Mid point | Confidence |
|---|---|---|
| Pons Fabricius | 41.89108, 12.47824 | A |
| Pons Cestius | 41.89005, 12.47729 | A |
| Pons Aemilius | 41.88934, 12.47937 | A |
| Pons Sublicius | 41.8862, 12.4787 | C, timber bridge, site argued |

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

## Gaps, by priority

1. Monument positions off by 100 m or more from Pleiades (Baths of Trajan, Temple of Claudius, Septizodium). These
   are landmark data, not street data.
2. Missing monuments: Colossus, Baths of Constantine, Theatre of Pompey, Theatre of Balbus, Largo Argentina temples,
   Servian wall and its gates (only Porta Capena is placed, as a node).
3. The Circus Flaminius: its site is argued; it is left out.
4. Campus Martius and Transtiberim street grids: only a few lines are known.
5. Society text still names removed streets ("Via Transtiberina 22", "Via Circensis", "Via Labicana",
   "Via Triumphalis"). It binds homes by building, so nothing breaks, but the words should change.
