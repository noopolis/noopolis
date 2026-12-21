# Pompeii (AD 79): Society, Addresses, Places and Daily Rhythm

This document records the sources, licences, attested addresses and modeled inventions behind the Pompeii AD 79 society (`packages/builder/src/simulation/cities/pompeii-*.ts` and `packages/registry/*/pompeii*`).

## Sources and Licences

| Source | Licence | Use |
|---|---|---|
| Pompeii Linked Open Data (P-LOD / PBMP, `p-lod.org`, `github.com/p-lod/p-lod-data`) | **CC BY** (URNs serve as attribution per `p-lod.org`; note older repo notes erroneously wrote CC0) | Fiorelli addresses (`Regio.Insula.Entrance`), parcel URNs (`urn:p-lod:id:r*-i*-p*`), parcel polygons, interior `[lat, lon]` coordinates and functional classifications. |
| *Corpus Inscriptionum Latinarum* (*CIL* IV and *CIL* X) | Public domain primary epigraphy | Attested Pompeian names, magistrate candidacies (*programmata*), shop signs, *Mensa Ponderaria* inscription (*CIL* X 793), *Fortuna Augusta* (*CIL* X 820), *Holconius Rufus* (*CIL* X 830), *Lupanar* managers (*CIL* IV 2258a), *Sittius* elephant inn (*CIL* IV 806-807). |
| Martial, *Epigrams* 4.8; Juvenal, *Satire* 3 and 8; Petronius, *Satyricon*; *Tabula Heracleensis* (*Lex Iulia Municipalis*, 45 BC) | Public domain classical texts | Roman hourly schedule (*salutatio*, business, *prandium*, eighth-hour baths, *cena*), late-evening taverns (*popinae*, *cauponae*) and nocturnal supply cart rules. |
| August Mau, *Pompeii: Its Life and Art* (1899) | Public domain (by age) | Forum buildings, baths, bakeries, tabernae and house identifications (facts only). |
| Dobbins and Foss (eds.), *The World of Pompeii* (2007); Ling, *Pompeii* (2005); Wallace-Hadrill, *Houses and Society in Pompeii and Herculaneum* (1994); Poehler, *The Traffic Systems of Classical Pompeii* (2017); Ellis, *The Roman Retail Revolution* (2018) | Restricted (publisher copyright; read for facts only, never copied) | Forum building functions, traffic regulation, retail bar/thermopolium hours and oil-lamp use, domestic household structure. |

### Rejected Sources

- Google Maps, Google Earth, Google 3D Tiles: excluded by project hard limit.
- Pompeii in Pictures photos and redrawn plans: restricted copyright; not copied.
- Pompeii Forum Project drawings: all rights reserved; facts only.

## Forum District Places (Pilot Bbox: lon 14.4822 to 14.4884, lat 40.7479 to 40.7512)

Place IDs for all added buildings encode the Fiorelli P-LOD address so they remain stable if baked building indices change. Coordinates (`mapAt`) are P-LOD polygon interior points.

| Place ID | Name | Address | P-LOD URN | Status |
|---|---|---|---|---|
| `forum-pompeii` | Forum of Pompeii | VII.8 | `urn:p-lod:id:r7-i8-p1` | Attested civic plaza |
| `temple-of-jupiter` | Temple of Jupiter | VII.8.1 | `urn:p-lod:id:r7-i8-p1` | Attested temple |
| `temple-of-apollo` | Temple of Apollo | VII.7.32 | `urn:p-lod:id:r7-i7-p32` | Attested temple |
| `vii-7-31-mensa-ponderaria` | Mensa Ponderaria | VII.7.31 | `urn:p-lod:id:r7-i7-p31` | Attested weights table (*CIL* X 793); alcove sits in the east wall of the Temple of Apollo and binds to its own baked parcel `r7-i7-p31` |
| `vii-7-29-forum-holitorium` | Forum Holitorium | VII.7.29 | `urn:p-lod:id:r7-i7-p29` | Attested produce/grain hall (*Fora venalia*), unfinished in AD 79 |
| `vii-7-28-forum-watch` | Forum Custodes Post | VII.7.28 | `urn:p-lod:id:r7-i7-p28` | Excavated municipal public building; night watch/lamp-keeper station role is **modeled** |
| `building-of-eumachia` | Building of Eumachia | VII.9.1 | `urn:p-lod:id:r7-i9-p1` | Attested guild/civic hall |
| `vii-9-2-temple-of-vespasian` | Temple of Vespasian | VII.9.2 | `urn:p-lod:id:r7-i9-p2` | Attested (*Aedes of the Genius Augusti*) |
| `vii-9-3-public-lares` | Sanctuary of the Public Lares | VII.9.3 | `urn:p-lod:id:r7-i9-p3` | Attested sanctuary |
| `macellum` | Macellum | VII.9.7 | `urn:p-lod:id:r7-i9-p8` | Attested central food market |
| `vii-4-1-fortuna-augusta` | Temple of Fortuna Augusta | VII.4.1 | `urn:p-lod:id:r7-i4-p1` | Attested temple (*CIL* X 820) |
| `stabian-baths` | Stabian Baths | VII.1.8 | `urn:p-lod:id:r7-i1-p8` | Attested public baths |
| `forum-baths` | Forum Baths | VII.5.2 | `urn:p-lod:id:r7-i5-p2` | Attested public baths |
| `basilica` | Basilica of Pompeii | VIII.1.1 | `urn:p-lod:id:r8-i1-p1` | Attested law court |
| `curia` | Curia of Pompeii | VIII.2.6-10 | OSM node | Attested municipal council hall |
| `viii-3-32-comitium` | Comitium | VIII.3.32 | `urn:p-lod:id:r8-i3-p32` | Attested voting enclosure |
| `viii-1-3-temple-of-venus` | Temple of Venus | VIII.1.3 | `urn:p-lod:id:r8-i1-p3` | Attested sanctuary (under repair in AD 79); bound directly to the unhidden Temple of Venus building |
| `vii-12-18-lupanar` | Lupanar of Africanus and Victor | VII.12.18 | `urn:p-lod:id:r7-i12-p18` | Attested building and managers (*CIL* IV 2258a); wired to housekit `stand` and `staff` stops and represented strictly as a staffed commercial workplace with no sexual content |
| `vii-5-17-thermopolium` | Forum Baths Thermopolium | VII.5.17 | `urn:p-lod:id:r7-i5-p17` | Excavated entertainment/bar parcel beside the Forum Baths; wired to housekit `stand` and `staff` stops so staff serve patrons visibly across the counter |
| `vii-9-33-thermopolium` | Thermopolium by the Macellum | VII.9.33 | `urn:p-lod:id:r7-i9-p33` | Excavated shop/entertainment parcel (*Casa del Re di Prussia*); bar operation **modeled** from counter/type |
| `vii-2-33-thermopolium` | Marble-Counter Thermopolium | VII.2.33 | `urn:p-lod:id:r7-i2-p33` | Excavated marble-counter food bar (*Bottega con poggiuolo di marmi*); wired to housekit `stand` and `staff` stops |
| `vii-12-15-caupona-paris` | Caupona and Hospitium of Paris | VII.12.15 | `urn:p-lod:id:r7-i12-p15` | Attested P-LOD title (`Caupona et hospitium of Paris`) |
| `vii-1-45-hospitium-sittius` | Hospitium of Sittius (Elephant Inn) | VII.1.45 | `urn:p-lod:id:r7-i1-p45` | Attested (*CIL* IV 806-807, *Albergo dell'Elefante*) |
| `vii-11-11-hospitium` | Hospitium of Vicolo del Lupanare | VII.11.11 | `urn:p-lod:id:r7-i11-p11` | Excavated lodging inn (`Albergo dei Cristiani` in P-LOD) |
| `bakery-modestus` | Bakery of Modestus | VII.1.36 | `urn:p-lod:id:r7-i1-p36` | Attested bakery (*pistrinum*) |
| `vii-2-20-bakery-priscus` | Bakery of Popidius Priscus | VII.2.20 | `urn:p-lod:id:r7-i2-p20` | Attested bakery complex (VII.2.20-22) |
| `vii-2-3-bakery-proculus` | Bakery of P. Paquius Proculus | VII.2.3 | `urn:p-lod:id:r7-i2-p3` | Attested P-LOD bakery (`Boulangerie de P. Proculus`) |
| `vii-12-13-bakery-sabinus` | Bakery of Sabinus | VII.12.13 | `urn:p-lod:id:r7-i12-p13` | Attested P-LOD bakery (`Panificium of Sabinus`) |
| `vii-9-55-fish-taberna` | Salted-Fish Taberna | VII.9.55 | `urn:p-lod:id:r7-i9-p55` | Excavated shop (`Bottega di venditore di pesci salati`) |
| `vii-4-20-wine-taberna` | Wine Merchant's Taberna | VII.4.20 | `urn:p-lod:id:r7-i4-p20` | Excavated wine shop (`Casa del mercante di vino`) |
| `vii-4-24-oil-press` | Oil Press of Sex. Numisius Iucundus | VII.4.24 | `urn:p-lod:id:r7-i4-p24` | Attested P-LOD oil workshop (`Officina olearia`) |
| `vii-1-49-taberna-chryseros` | Taberna of M. Stabius Chryseros | VII.1.49 | `urn:p-lod:id:r7-i1-p49` | Attested P-LOD shop (`Taberna of M. Stabius Chryseros`) |
| `vii-13-24-taberna-sabinus` | Taberna of M. Epidius Sabinus | VII.13.24 | `urn:p-lod:id:r7-i13-p24` | Attested P-LOD tavern/shop (`Taberna of M. Epidius Sabinus`) |
| `vi-8-21-fullonica-hypsaeus` | Fullonica of L. Veranius Hypsaeus | VI.8.21 | `urn:p-lod:id:r6-i8-p21` | Attested fullery (*CIL* IV 193, 197) |
| `ix-2-25-caupona-thyrsus` | Caupona of Thyrsus | IX.2.25 | `urn:p-lod:id:r9-i2-p25` | Attested P-LOD tavern (`Caupona of Thyrsus`) |

## Households: Attested vs Invented / Modeled

Every household binds directly to its excavated P-LOD parcel via `mapAt`. Where an inscription or seal ties a person to that exact address, the head's name and trade are **attested**; secondary household members, domestic staff and occupants of houses without an attested owner are **invented** generic Roman/Campanian names and explicitly marked below.

### Forum District Households (19 households, 58 residents)

| Household ID | Address (P-LOD URN) | Attested at this address | Invented / modeled |
|---|---|---|---|
| `vii-1-25-domus-sirici` | VII.1.25 (`r7-i1-p25`) | P. Vedius Siricus, Vedius Nummianus (*Salve Lucru*, *CIL* IV 805) | Freed steward Salvia; exact daily shift |
| `vii-1-27-domus-modesti` | VII.1.27 (`r7-i1-p27`) | Modestus attested at adjacent bakery VII.1.36; residential parcel VII.1.27 is P-LOD `Officina et domus of Vibia et Ameia` | Residence of Sextus Modestus at VII.1.27 (placed next to his bakery so home and shop hold separate buildings); Syrus, Nysa |
| `vii-1-40-domus-blandi` | VII.1.40 (`r7-i1-p40`) | M. Caesius Blandus (*CIL* IV 1711) | Caesia, Faustus |
| `vii-2-14-domus-optationis` | VII.2.14 (`r7-i2-p14`) | Optatio (P-LOD `Domus of Optatio`) | Bakery trade assignment; Hilarus, Optata |
| `vii-2-16-domus-gavii` | VII.2.16 (`r7-i2-p16`) | M. Gavius Rufus (*CIL* IV 3678, `Casa di Babio Rufo`) | Gavius (inspector), Prima |
| `vii-2-18-domus-vibii` | VII.2.18 (`r7-i2-p18`) | C. Vibius (P-LOD `Domus of C. Vibius`) | Bakery/carter trades; Numerius, Vibia |
| `vii-2-48-domus-caprasii` | VII.2.48 (`r7-i2-p48`) | D. Caprasius Primus (P-LOD `Domus of D. Caprasius Primus`) | Trade roles; Caprasia, night watchman Hermes |
| `vii-4-56-domus-fontanae` | VII.4.56 (`r7-i4-p56`) | Excavated house (`Casa della fontana` / House of the Grand Duke) | **Invented** surname `Lucretius` and priestly household (Decimus, Titus, Clodia) |
| `vii-6-3-domus-dianae` | VII.6.3 (`r7-i6-p3`) | Excavated house (`Casa della Diana`) | **Invented** surname `Tullius` and residents (Quintus, Tullia, night watchman Felix) |
| `vii-12-3-domus-capellae` | VII.12.3 (`r7-i12-p3`) | L. Caecilius Capella (*CIL* IV 791, P-LOD `Domus of L. Caecilius Capella`) | Caecilia, night carter Eros |
| `vii-12-28-domus-balconum` | VII.12.28 (`r7-i12-p28`) | Excavated house (`Casa dei balconi`); Africanus, Victor (*CIL* IV 2258a at VII.12.18), Sabinus (VII.12.13) and Paris (VII.12.15) are attested on the same block | Residence of these four neighbouring proprietors at VII.12.28 is **modeled** |
| `vii-13-4-domus-ganymedis` | VII.13.4 (`r7-i13-p4`) | Excavated house (`Casa delle quattro stagioni`); M. Epidius Sabinus attested at VII.13.24 on the same insula | Residence at VII.13.4 **modeled**; Secunda, Chrestus **invented** |
| `vii-14-9-domus-scheletrorum` | VII.14.9 (`r7-i14-p9`) | Excavated house (`Casa dei cinque scheleteri`); M. Stabius Chryseros attested at nearby VII.1.49 and Sittius at VII.1.45 | Residence at VII.14.9 **modeled**; Philematio **invented** |
| `vii-15-12-domus-octavii` | VII.15.12 (`r7-i15-p12`) | A. Octavius Primus (P-LOD `Domus of A. Octavius Primus`) | Grain factor trade; Octavia, night carter Stachus **invented** |
| `vii-16-13-domus-scauri` | VII.16.12-15 (`r7-i16-p13`) | A. Umbricius Scaurus (garum *scauri* mosaics in atrium; P-LOD retains older title `Domus of Mara Spurius`) | Agatho, Fortunata **invented** |
| `viii-3-4-domus-herculis` | VIII.3.4 (`r8-i3-p4`) | Excavated house (`Casa d'Ercole`) | **Invented** surname `Cornelius` and residents (Publius, Cornelia, watchman Dama) |
| `viii-4-4-domus-holconii` | VIII.4.4 (`r8-i4-p4`) | M. Holconius Rufus (*CIL* X 830; P-LOD `Casa del numero 4`) | Celer, Sabina **invented** |
| `vi-8-5-tragic-poet` | VI.8.3-5 (`r6-i8-p5`) | Excavated house (`Casa col Cave canem` / House of the Tragic Poet); L. Veranius Hypsaeus attested at neighbouring fullery VI.8.21 | Residence of fuller household `Veranius` at VI.8.5 is **modeled**; Verania, Phileros **invented** |
| `ix-3-5-domus-lucretii` | IX.3.5 (`r9-i3-p5`) | M. Lucretius (*CIL* IV 879, P-LOD `Domus of M. Lucretius`); Thyrsus attested nearby at IX.2.25 | Boarding of Thyrsus and child Secunda **invented** |

### Outer City Households (13 households, 40 residents)

- `house-of-the-faun` (VI.12.2, `r6-i12-p2`): excavated domus; Satrius family attested as prominent Pompeian gens, household assignment **modeled**.
- `house-of-the-vettii` (VI.15.1, `r6-i15-p1`): A. Vettius Conviva and A. Vettius Restitutus **attested** (seals, *CIL* IV); Thalia **invented**.
- `v-1-27-domus-iucundi` (V.1.26-27, `r5-i1-p27`): L. Caecilius Iucundus **attested** (wax-tablet archive); Felix, Iucunda **invented**.
- `vi-16-28-domus-aquarii` (VI.16.28, `r6-i16-p28`): excavated house near Castellum Aquae; Aquarius water-staff household **invented**.
- `viii-7-26-domus-isidis` (VIII.7.26, `r8-i7-p26`): excavated house beside Temple of Isis; Popidius Celsinus family **attested** as Temple of Isis rebuilders (*CIL* X 846), residence here **modeled**; Iunia **invented**.
- `viii-7-12-domus-gladiatorum` (VIII.7.12, `r8-i7-p12`): excavated house beside Quadriporticus; gladiator names Celadus Thraex and Crescens Retiarius **attested** (*CIL* IV 4342, 4353), residence here and Fructus **modeled**.
- `house-of-the-menander` (I.10.4, `r1-i10-p4`): Poppaeus family and freedman Eros **attested** (seals/graffiti); Meroe **invented**.
- `i-7-1-domus-cuspii` (I.7.1, `r1-i7-p1`): C. Cuspius Pansa **attested** (P-LOD `Domus of C. Cuspius Pansa`, correcting the earlier misplaced VII.6 entry); Gavius, Livia **invented**.
- `i-6-9-domus-stephani` (I.6.9, `r1-i6-p9`): Stephanus **attested** at adjacent I.6.7 fullery; living quarters assigned to adjoining parcel I.6.9; Spegio, Mustia **invented**.
- `i-8-5-domus-placidi` (I.8.5, `r1-i8-p5`): L. Vetutius Placidus and Ascula **attested** at adjacent I.8.8-9 thermopolium; separate home parcel assigned to I.8.5; Pothus **invented**.
- `i-1-8-domus-mulionum` (I.1.8, `r1-i1-p8`): Hermes muleteer station **attested** (P-LOD `Hospitium - Statio mulionum of Hermes.`); Chius, Doris **invented**.
- `ii-4-3-domus-felicis` (II.4.3, `r2-i4-p3`): Iulia Felix **attested** (*CIL* IV 1136); Publius, Crescens Minor **invented**.
- `ix-7-16-domus-asellinae` (IX.7.16, `r9-i7-p16`): Asellina, Zmyrina and Aegle **attested** at IX.11.2 (*CIL* IV 7863, 7864, 7873); separate residential parcel assigned to IX.7.16.

## AD 79 Day and Night Rhythm

Pompeii renders 100% human residents and crowd in AD 79 Roman period dress (no robots in fresh presets, saved legacy defaults, crowd, far, or selected views). The statistical crowd stays within the existing **9,000** resident budget (`packages/registry/populations/pompeii-ad79/entry.json`). All cohort percentages, per-person departure offsets, dwell ranges, and chained errand splits are **modeled inferences** because no ancient hourly census survives.

| Period | Time window | Activity | Historical basis |
|---|---|---|---|
| Pre-dawn & dawn | 04:30-07:35 | Bakers fire ovens (`bakers-and-workshops` 16.5%); domestic staff fetch water from street fountains (*lacus*, `household-staff` 25%); clients attend *salutatio* at patron domus (`forum-and-magistrates` 21.5%, 06:15-07:30). | Martial *Epigrams* 4.8 (first two hours for *salutatio*); excavated rotary mills and 42+ street *lacus* fountains (Ohlig 2001). |
| Morning business & trade | 07:00-12:00 | Staggered taberna openings (`tabernae-and-merchants` 14.5%, 07:00-09:00); magistrates and advocates at Curia, Basilica, Comitium and Mensa Ponderaria; late-morning Macellum, Holitorium and Eumachia supply runs; temple offerings (`spectators-and-citizens` 18.5%). | Martial *Epigrams* 4.8 (hours 3 to 5 for courts and business); *CIL* X 793; P-LOD commercial density. |
| Midday *prandium* | 11:45-13:50 | Staggered light hot meal and drink across district thermopolia and corner tabernae (VII.5.17, VII.9.33, VII.2.33, VII.13.24, I.8.8-9) with varied dwell times. | Martial *Epigrams* 4.8 (sixth hour rest); Ellis 2018 on counter-service bars. |
| Afternoon baths & games | 13:45-17:00 | Staggered eighth-hour visits to Stabian Baths and Forum Baths; Palaestra, Theatre and Amphitheatre crowds; afternoon domestic errands. | Martial *Epigrams* 4.8 (eighth hour for exercise and baths). |
| Evening *cena* | 17:15-21:30 | Dinner at home or host domus; dusk promenade in the Forum; staggered evening shifts at cauponae, hospitia and thermopolia. | Martial *Epigrams* 4.8 (ninth hour *cena*); Petronius *Satyricon* on lamp-lit returns. |
| Modest night life | 21:00-03:15 (sampled at 22:30) | Lit taverns, cauponae and hospitia patrons returning home (1.5% cohort + 2.2% evening outing); municipal *custodes* fire-watch and lamp-keepers (1.4% cohort); nocturnal flour, grain and fuel carts serving bakeries, Macellum and Forum Holitorium (1.1% cohort). | Juvenal *Satire* 8.158-178; *Tabula Heracleensis* clauses 14-16; Poehler 2017; oil lamps recovered in Pompeian bars and streets (Ellis 2018; Dobbins & Foss 2007). |
