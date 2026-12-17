# Ordinary Neighborhoods in Classical Athens (c. 400 BC) and Imperial Rome (AD 320)

This document records the archaeological evidence, architectural choices, confidence levels, and remaining gaps for street-level ordinary residential and commercial neighborhoods in Noopolis's Classical Athens and Imperial Rome worlds. Monumental landmarks, city map data, terrain, ground layers, and material shaders are documented separately by their respective owners.

## 1. Historical Dates

- **Classical Athens: c. 400 BC** (late 5th / early 4th century BC, immediately after the restoration of democracy in 403 BC). Domestic architecture follows Classical Attic mudbrick-on-stone-socle construction and strictly trabeated (post-and-lintel) openings, predating Hellenistic peristyle mansions and Roman masonry arches.
- **Imperial Rome: AD 320** (Constantinian Rome, matching the *Plastico di Roma Imperiale* and *Rome Reborn* baseline). Ordinary neighborhoods combine 4-to-6-storey brick-faced concrete (*opus latericium*) *insulae* with ground-floor *tabernae* and late imperial aristocratic *domus* on the hills.

## 2. Archaeological Sources and Links

### Classical Athens (c. 400 BC)

1. **ASCSA Athenian Agora Excavations (Industrial District, SW of the Agora)**
   - Rodney S. Young, "An Industrial District of Ancient Athens," *Hesperia* 20 (1951), 135-288. American School of Classical Studies at Athens (ASCSA): https://www.ascsa.edu.gr/
   - Documents Classical 5th- and 4th-century BC houses (Houses C, D, and adjacent lots along the Street of the Marble Workers): irregular mudbrick (*plinthoi*) walls raised on polygonal/rubble limestone *socles* (~0.5-1.0 m high) to protect sun-dried brick from rain splash, single recessed street doorways (*prothyron*), packed-earth or cobble central courtyards (*aule*), cisterns/wells, and integrated craft workshops (*ergasteria*).
2. **House of Simon the Cobbler and House of Mikion and Menon (Agora SW)**
   - ASCSA Agora Excavations digital archive (`agora.ascsa.net`) and Barbara Tsakirgis, "Living and Working Around the Athenian Agora: A Preliminary Case Study of Three Houses," in *Ancient Greek Houses and Households* (2005): https://agora.ascsa.net/
   - Demonstrates that Classical Athenian workshops (*ergasteria*) occupied ordinary courtyard-house footprints with minimal street-front ostentation.
3. **Olynthos Comparative Corpus (Classical Greek *pastas* house)**
   - Nicholas Cahill, *Household and City Organization at Olynthus* (Yale University Press, 2002): https://www.stoa.org/olynthus/
   - Primary surviving proxy for Classical Greek domestic plans before 348 BC: inward-looking *aule* courtyard, broad roofed *pastas* portico typically along the northern side to catch low winter sun and block summer heat, mudbrick over fieldstone socles, interlocking terracotta roof tiles (*keramoi*) draining inward, domestic altars (*bomos* of Zeus Herkeios), and cisterns.
4. **Literary and Epigraphic Evidence for Street Furniture and Domestic Privacy**
   - Thucydides 6.27 (ubiquitous stone *hermai* standing beside doorways of private houses and sanctuaries across Athens in 415 BC); Lysias 1 (*On the Murder of Eratosthenes*, two-storey Athenian house with upper *gynaikeion* and street door); Xenophon, *Oeconomicus* 9.2-5.
   - Agora boundary stones (*horoi*) and stone seating (*thakoi* / *exedrai*) documented in Agora XIV (Thompson and Wycherley, 1972).

### Imperial Rome (AD 320)

1. **Insula dell'Ara Coeli (Foot of the Capitoline Hill, Rome)**
   - Extant 2nd-century AD Roman apartment block standing 4-5 storeys high in brick-faced concrete (*opus latericium*): wide ground-floor vaulted *tabernae*, low mezzanine *pergula* windows directly above the shop openings, travertine stringcourses, and rows of rectangular upper *cenacula* windows. Sovrintendenza Capitolina: https://www.sovraintendenzaroma.it/
2. **Ostia Antica (*Caseggiato di Diana*, *Caseggiato del Balcone a Mensole*, *Case a Giardino*)**
   - James E. Packer, *The Insulae of Imperial Ostia* (MAAR 31, 1971) and Ostia Antica archaeological documentation: https://www.ostia-antica.org/
   - Primary surviving proxy for Imperial Roman *insulae* facades: brick-faced concrete walls, travertine *marcapiano* stringcourses, brick relieving arches over wide *taberna* thresholds (with grooved travertine *limina* for sliding timber shutters), *pergula* mezzanine windows, and projecting balconies (*maeniana*) supported on travertine corbels (*mensole*).
3. **Case Romane del Celio (Clivus Scauri, Caelian Hill, Rome)**
   - Excavated multi-storey 2nd-to-4th-century AD residential stack transitioning from street-fronting *insulae* and *tabernae* into a late antique elite *domus*: https://www.caseromanedelcelio.it/
   - Confirms that Imperial Roman *domus* presented austere brick/plaster walls and framed *vestibulum*/*fauces* portals to the street rather than projecting Greek temple porches.
4. **Severan *Forma Urbis Romae* (AD 203-211) and 4th-Century Regionary Catalogues**
   - Stanford Digital *Forma Urbis Romae* Project: https://formaurbis.stanford.edu/
   - *Notitia Urbis Romae* and *Curiosum* (4th c. AD) via LacusCurtius: https://penelope.uchicago.edu/Thayer/E/Gazetteer/Places/Europe/Italy/Lazio/Roma/Rome/_Texts/REG/home.html
   - Frontinus, *De Aquaeductu Urbis Romae* (on public *lacus* water basins and neighborhood supply): https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Frontinus/De_Aquis/text*.html

## 3. Street-Level Changes Applied

### Modern Leaks and Anachronisms Removed

- **Tokyo concrete place-building leak**: `city-map-places.ts` previously routed all `buildingDressing` cities through `streetscapePlaceLook`, giving ordinary place buildings in Athens and Rome (`Oikos of Praxias`, `Oikos of Kallias`, `Athenian Mint`, `Insula Argileti`, `Pistrinum Argileti`, `Domus of the Valerii`) modern Tokyo grey concrete walls and flat `#787c80` roofs. Classical cities now resolve their own warm mudbrick/brick/plaster and terracotta palettes.
- **Roman arcades on Classical Athens houses**: `city-backdrop-buildings.ts` previously returned early on `resolveDataDrivenRoof`, bypassing the solid classical wall style and painting rows of semicircular Roman *taberna* arches on all 842 Athens courtyard *oikoi*. Athens houses now use solid walls with a single framed timber doorway and sparse high shuttered slits.
- **Modern street furniture in classical cities**: `city-detail-furniture.ts` previously drew red Amsterdam bollards (`#5e211b`), dark-iron slatted park benches, and green trash bins for `classical` cities. Classical cities now render carved limestone boundary stones (*horoi* / stone kerb posts), carved stone benches (*thakoi* / *scamna*), and terracotta *dolia*.
- **Anachronistic temple porches on Roman *domus***: `roman-street-masonry.ts` (`romanHouse`) previously placed a 4-column Greek temple porch and street pediment on 60% of Roman houses. *Domus* lots now render austere masonry walls with travertine *vestibulum* pilasters, projecting lintel cornice, high shuttered upper slits, and a low-pitched terracotta roof.
- **Inward-facing projections**: `city-backdrop-ancient.ts` now verifies outward edge normals against each building's footprint rings (`outwardNormal`), preventing inward-pointing details on Athens footprints.

### City-Specific Neighborhood Realism

- **Classical Athens (`attic` domestic style)** in `ancient-urban-kit.ts`, `city-backdrop-ancient.ts`, and `classical-street-architecture.ts`:
  - Limestone rubble *socle* band at the foot of mudbrick street walls, with timber eave fascia.
  - Strictly trabeated (post-and-lintel) openings; zero semicircular masonry arches and zero Roman *maeniana*.
  - Authentic *aule* courtyards: packed-earth/limestone floor (no Roman green lawn or turquoise impluvium pool), single north-side *pastas* porch on timber posts, limestone wellhead/cistern mouth (*phrear*), and domestic altar (*bomos* of Zeus Herkeios).
  - Apotropaic limestone *herm* pillars tucked flush against the wall beside selected courtyard house doorways, clear of doors and pedestrian paths.
- **Imperial Rome (`roman` domestic style)** in `ancient-urban-kit.ts`, `city-backdrop-ancient.ts`, and `roman-street-masonry.ts`:
  - Multi-storey *insulae* with travertine *marcapiano* stringcourses, varied arched and flat-lintel ground-floor *tabernae*, squat *pergula* mezzanine windows above shop openings, terracotta shopfront awnings, and projecting upper-storey *maeniana* balconies supported on travertine corbels above pedestrian headroom.
  - Aristocratic *domus* with travertine plinths, austere street walls, inward-sloping terracotta roofs, Tuscan peristyle colonnades, *viridarium* garden beds, and marble *impluvium* basins (varied by seed to reduce repetition).

## 4. Confidence and Remaining Gaps

| Feature | Confidence | Basis and Notes |
|---|---|---|
| Athens mudbrick walls on limestone socle, solid street walls, high small windows | **Attested** | Agora Industrial District (Young 1951), Areopagus slopes, Olynthos (Cahill 2002). |
| Athens *aule* with north *pastas*, wellhead/cistern, domestic altar, no impluvium | **Attested / Strong Proxy** | Agora Houses C/D and Olynthos *pastas* corpus. |
| Athens street-side *hermai* beside house doors | **Attested** | Thucydides 6.27 and Agora sculpture finds; exact house-by-house placement is inferred (~22% of courtyard fronts). |
| Rome *insulae* with *tabernae*, *pergula* mezzanines, *marcapiano*, corbelled *maeniana* | **Attested / Strong Proxy** | Insula dell'Ara Coeli (Rome) and Ostia Antica (*Caseggiato di Diana*, *Balcone a Mensole*). |
| Rome *domus* austere street front with framed *vestibulum*/*fauces*, inner peristyle | **Attested** | Case Romane del Celio, Severan *Forma Urbis*, Ostia late *domus*. |
| Classical stone benches, limestone boundary posts, terracotta *dolia* | **Attested** | Excavated Agora *horoi*/*thakoi* and Roman *scamna*/*dolia*. |

### Remaining Gaps (Out of Scope or Future Work)

- **Facade shader masonry and shutter variation**: `facade-shader.ts` and material textures are owned separately; adding city-specific mudbrick plaster weathering vs *opus latericium* brickwork relief at shader level would further separate Athens and Rome from afar.
- **Street-level *lacus* fountains and *compita* shrines in Rome**: `city.json` streetscape flags and `city-streetscape-detail.ts` are owned separately; enabling Roman *lacus* fountains and *compitum* crossroads shrines in `rome/city.json` (matching the 1,300+ fountains in the *Notitia*) would enrich Subura and Velabrum intersections.
- **Ground paving and drainage channels**: Athenian packed-earth/gravel lanes (*stenopoi*) with stone drainage gutters and Roman *selce* basalt kerbs are controlled by ground/texture layers owned separately.
- **Roof tile articulation**: Individual Corinthian/Laconian *tegulae* and *imbrices* profiles are abstracted to low-pitched terracotta slopes and ridge caps to stay within the detail-tile vertex budget.
