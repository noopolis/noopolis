# Florence (Firenze) City Research Pack for Noopolis

Research specification for building Florence's historic centre in Noopolis at the same fidelity as Amsterdam (`docs/city-fidelity.md`). Read-only design and data reference; no repository files modified.

---

## 1. Proposed Extent, Bounding Box, and Map Sizing

### Bounding Box and Clipping Strategy

- **Proposed fetch bounding box (WGS84 lat/lon):**
  - South: `43.7575` (south edge of Palazzo Pitti / northern amphitheatre of Boboli Gardens, Porta Romana, Costa San Giorgio, Porta San Miniato)
  - West: `11.2360` (Porta al Prato, Stazione Leopolda, Ponte alla Vittoria, Porta San Frediano)
  - North: `43.7845` (Fortezza da Basso, Viale Spartaco Lavagnini, Piazza della Liberta, SMN rail throat)
  - East: `11.2735` (Piazza Cesare Beccaria, Sant'Ambrogio, Ponte San Niccolo, Piazza Giuseppe Poggi)
- **Raw bbox dimensions:** 3.00 km (N-S) by 3.01 km (E-W), total ~9.03 km^2.
- **Recommended clip polygon (~6.0 km^2):** Follow the **Viali di Circonvallazione** (1865 Giuseppe Poggi boulevards tracing Arnolfo di Cambio's demolished 14th-century walls: Viale Fratelli Rosselli, Viale Filippo Strozzi around Fortezza da Basso, Viale Spartaco Lavagnini, Viale Giacomo Matteotti, Viale Antonio Gramsci, Viale della Giovine Italia to the Arno) on the north bank; cross the Arno at Ponte alla Vittoria (west) and Ponte San Niccolo (east); follow the surviving medieval Oltrarno wall line on the south bank (Porta San Frediano, Viale Ariosto, Viale Petrarca to Porta Romana, cutting across the northern Boboli Gardens behind Palazzo Pitti to Forte di Belvedere and down to Porta San Miniato / Piazza Poggi).
- **Scene origin and unit scale:**
  - Origin: **Piazza della Signoria** (`43.76960, 11.25580`) or **Piazza del Duomo** (`43.77310, 11.25600`). Piazza della Signoria sits closer to the north-south geometric centre (balancing SMN/Fortezza to the north and Palazzo Pitti/Oltrarno to the south).
  - Recommended `FLORENCE_UNIT`: `2.4` m per scene unit (matching `AMSTERDAM_UNIT = 2.4`; a 5 to 7 m Florentine *casa a schiera* lot maps to 2.1 to 2.9 scene units).
- **Reasoning:** Mirrors Amsterdam's Singelgracht clip in area and building count while keeping every major historic quarter, the full Arno riverfront with 6 bridges (Ponte alla Vittoria, Ponte Amerigo Vespucci, Ponte alla Carraia, Ponte Santa Trinita, Ponte Vecchio, Ponte alle Grazie, plus Ponte San Niccolo on the east edge), Oltrarno to Palazzo Pitti and Boboli's formal axis, and the full SMN railway station plus Tramvia T1/T2 inner-city loop.

### Overpass Count-Only Sizing Test (Measured on `43.7575,11.2360,43.7845,11.2735`)

Queried via `maps.mail.ru/osm/tools/overpass/api/interpreter` (no bulk geometry fetched):

| OSM Feature | Count in Full BBox | Comparison / Implication for Baking |
|---|---:|---|
| Buildings (`way` + `relation`) | 10,840 (10,021 ways, 819 multipolygons) | Smaller than Amsterdam's 17,292; ~7,500 to 8,500 after Viali/Oltrarno clip, comfortably inside the 1 MB Simfile and 0.7 s / 1.5 s load budgets. High multipolygon ratio (819) reflects inner *cortili* (courtyards); baker must preserve inner holes cleanly. |
| `building:part` | 162 | Sparse Simple 3D Buildings coverage; top landmarks require bespoke geometry. |
| Buildings with `height` | 12 (0.1%) | Critical gap vs Amsterdam (BAG). |
| Buildings with `building:levels` | 1,152 (10.6%) | Critical gap: ~89% of buildings lack level tags. |
| Buildings with `start_date` | 4 (0.04%) | Critical gap: cannot drive housing era rules from `start_date` alone. |
| Buildings with `roof:shape` | 22 (0.2%) | Default historic centre roof should be low-pitched hipped/gabled terracotta (`18 to 22 deg`), not flat. |
| `highway` ways | 7,833 | Dense medieval alley and piazza network. |
| `railway` (`rail` + `tram`) | 264 ways | Full SMN throat + Tramvia T1/T2 alignments present. |
| Tram stops / Bus stops / Rail platforms | 26 / 230 / 43 | Complete transit stop coverage in OSM. |
| Trees (`natural=tree`) | 12,477 | Very dense (Boboli, Viali, Cascine edge); check budget or decimate dense woodland nodes in Boboli if needed. |
| Street lamps (`highway=street_lamp`) | 338 | Sparse in OSM; street lamps must be placed procedurally along alleys, squares, and Lungarni. |

**Height Enrichment Option:** Regione Toscana's **GEOscopio / DB Topografico 1:2,000** (*Banca Dati Edifici / Unita volumetriche*) is open data under **CC BY 4.0** and provides photogrammetric eave heights (*quota in gronda*) for every building in Florence. Joining it in the one-time bake script solves the 89% missing OSM heights while keeping runtime 100% offline.

---

## 2. Quarters and Neighbourhoods

Florence's historic centre falls inside administrative **Quartiere 1 (Centro Storico)** (~62,400 residents across 11.36 km^2, ~30,000 to 35,000 inside the walls). Historically, the city is divided into four *quartieri* (each named for its principal church and represented in Calcio Storico), containing 12 distinct walkable neighbourhoods to name on the map:

| Historic Quarter | Neighbourhood (Rione / Zona) | Bank | Approx. Centroid (lat, lon) | Character and Key Anchor Places |
|---|---|---|---|---|
| **San Giovanni** | **Duomo / Centro** | North | `43.7725, 11.2555` | Roman castrum grid, Piazza del Duomo, Piazza della Repubblica, Via dei Calzaiuoli |
| San Giovanni | **San Lorenzo** | North | `43.7755, 11.2535` | Medici quarter, Basilica of San Lorenzo, Mercato Centrale, leather market |
| San Giovanni | **San Marco / Santissima Annunziata** | North | `43.7785, 11.2595` | University of Florence, Piazza San Marco (T2 terminus), Accademia, Spedale degli Innocenti |
| **Santa Maria Novella** | **Santa Maria Novella / Stazione** | North | `43.7758, 11.2485` | Transit gateway, Firenze SMN, Piazza SMN, Officina Profumo-Farmaceutica |
| Santa Maria Novella | **Tornabuoni / Ognissanti** | North | `43.7715, 11.2480` | Renaissance banking palazzi (Strozzi, Rucellai), Via de' Tornabuoni, Borgo Ognissanti |
| Santa Maria Novella | **San Jacopino / Porta al Prato** | North | `43.7780, 11.2405` | Western gate, Stazione Leopolda, Fortezza western flank |
| **Santa Croce** | **Signoria / Uffizi** | North | `43.7690, 11.2560` | Civic heart, Palazzo Vecchio, Loggia dei Lanzi, Uffizi, Ponte Vecchio north head |
| Santa Croce | **Santa Croce** | North | `43.7685, 11.2625` | Franciscan piazza, leather workshops, narrow medieval fabric, Bargello edge |
| Santa Croce | **Sant'Ambrogio** | North | `43.7715, 11.2670` | Local residential quarter, Mercato di Sant'Ambrogio, Synagogue, Piazza Beccaria |
| **Santo Spirito** | **Santo Spirito / Pitti** | Oltrarno | `43.7665, 11.2485` | Artisan studios, Piazza Santo Spirito, Palazzo Pitti, Via Maggio, Boboli edge |
| Santo Spirito | **San Frediano** | Oltrarno | `43.7695, 11.2435` | Working-class Oltrarno, Santa Maria del Carmine, Porta San Frediano, Borgo San Frediano |
| Santo Spirito | **San Niccolo / Costa San Giorgio** | Oltrarno | `43.7645, 11.2605` | Village-like hillside lane, Torre di San Niccolo, climb toward Piazzale Michelangelo |

---

## 3. Top 10 Bespoke Landmarks

All 10 landmarks sit inside the clip polygon. OSM centroids and bounding boxes were checked directly via Overpass; architectural dimensions come from published surveys. Each landmark includes an exterior massing spec and a Noopolis `LandmarkPlan` interior program.

### 1. Cattedrale di Santa Maria del Fiore (Duomo) and Brunelleschi's Dome
- **Location / OSM:** `way/43768260`, center `(43.77312, 11.25657)`, OSM bbox 156 m x 97 m (OSM tags erroneously list `height=25`).
- **Real dimensions:** Overall length **153 m**, nave width **38 m**, transept width **90 m**, nave height **~40 m**. Octagonal drum rises to **54 m**; Brunelleschi's double-shell pointed octagonal dome spans **45.5 m** internal diameter (**55 m** external across corners), rising to **~91 m** at the oculus base; marble lantern (**21 m** tall) plus Verrocchio's gilt copper ball and cross reach **114.5 m** total height.
- **Materials:** Polychrome marble revetment in white **Carrara** marble, dark green **Verde di Prato** serpentine, and pink **Rosa di Maremma** marble (1887 Emilio De Fabris neo-Gothic west facade); herringbone **Impruneta terracotta** tiles on the 8 dome webs with 8 prominent white Carrara marble ribs; white marble lantern with gilded sphere and cross.
- **Interior program:** Single-storey colossal basilica with 4 wide square nave bays flanked by side aisles (massive *pietra serena* composite piers), octagonal **Crossing / Rotunda** directly under the dome (high altar + choir screen), three radiating **Tribunes (North, East, South)** each ringed by 5 apsidal chapels, **Old and New Sacristies**, **Santa Reparata Crypt** (underfloor reference only), and **Visitor / Dome Staircase** entrance on the south flank. Fixtures: nave piers, high altar, choir enclosure, Paolo Uccello clock on counter-facade, Vasari/Zuccari frescoed dome vault.

### 2. Campanile di Giotto (Giotto's Bell Tower)
- **Location / OSM:** `way/251650632`, center `(43.77285, 11.25570)`, OSM bbox 14 m x 15 m, `height=85`.
- **Real dimensions:** **14.45 m x 14.45 m** square plan, **84.7 m** total height in 5 stacked tiers topped by a flat cantilevered crenellated viewing terrace (no spire).
- **Materials:** Exact polychrome marble triad matching the Cathedral (white Carrara, Verde di Prato green, Rosa di Maremma pink); hexagonal and lozenge relief bands at base, statue niches on tier 2, paired Gothic mullioned *bifore* windows on tiers 3 and 4, and large triple-lancet *trifora* belfry openings on tier 5.
- **Interior program:** Vertical stack of 5 chambers linked by a perimeter stone staircase (414 steps): Ground **Ticket Vestibule**, **Lower Vaulted Chamber**, **Intermediate Gallery**, **Belfry Chamber** (7 bronze bells), and **Panoramic Terrace** at 82 m.

### 3. Battistero di San Giovanni (Florence Baptistery)
- **Location / OSM:** `way/166821303`, center `(43.77315, 11.25503)`, OSM bbox 38 m x 34 m.
- **Real dimensions:** Regular octagon, **25.6 m** internal diameter, **~34 m** external across flats (~37 m with rectangular western *scarsella* apse), wall parapet height **~31 m**, shallow 8-sided white marble pyramidal roof rising to an octagonal marble lantern at **~41 to 43 m** total height.
- **Materials:** Florentine Romanesque bichrome geometric inlay of white Carrara marble and dark green Verde di Prato bands (no pink marble); white marble roof slabs; three bronze portal sets (East **Gates of Paradise** in gilded bronze facing the Duomo, North and South bronze doors).
- **Interior program:** Single monumental octagonal **Baptistery Hall** ringed by granite/marble Corinthian columns on the ground level, an upper **Matroneum** triforium gallery, rectangular **Scarsella (Altar Apse)** on the west side, **Baptismal Font** zone, and **Antipope John XXIII Tomb** bay. Fixtures: perimeter colonnade, altar in scarsella, gold mosaic octagonal dome overhead, inlaid marble zodiac pavement.

### 4. Palazzo Vecchio (Palazzo della Signoria)
- **Location / OSM:** `relation/1461712`, center `(43.76915, 11.25669)`, OSM bbox 126 m x 89 m (full complex with eastern 16th-century extensions).
- **Real dimensions:** Original 1299 Arnolfo di Cambio civic block **~51 m** (west facade on Piazza della Signoria) by **~23 m** deep (extending back to **~120 m** total depth with Vasari/Buontalenti rear wings); main block height **~34 m** to projecting corbelled gallery (*ballatoio*) with square Guelph battlements; off-centre **Torre di Arnolfo** rises to **94 to 95 m** with Ghibelline swallowtail battlements and open belfry.
- **Materials:** Rusticated rough-hewn golden-brown **pietra forte** sandstone; twin-lancet Gothic *bifore* windows; painted coats of arms beneath the *ballatoio* arches; white clock face on the tower; wrought-iron torch brackets and bronze rings at street level.
- **Interior program (3 main walkable floors plus tower):**
  - Ground floor: **Cortile di Michelozzo** (columned stucco/frescoed courtyard with Verrocchio fountain), **Dogana / Guardroom**, **Ticket Hall**, **Secondary Courtyard**.
  - First floor (*piano nobile*): **Salone dei Cinquecento** (54 m x 23 m x 18 m grand hall, core architectural feature), **Studiolo di Francesco I**, **Quartiere di Leone X** chambers.
  - Second floor: **Sala dei Gigli**, **Sala delle Udienze**, **Sala delle Carte Geografiche (Map Room)**, **Cappella dei Priori**, **Quartiere degli Elementi**.
  - Tower: **Alberghettino Cell** and **Belfry Walk**.

### 5. Galleria degli Uffizi (Uffizi Complex)
- **Location / OSM:** `way/477279033`, center `(43.76840, 11.25547)`, OSM bbox 135 m x 161 m.
- **Real dimensions:** Long narrow U-shaped block (~140 m north-south wings framing the ~18 m wide pedestrian **Piazzale degli Uffizi**, joined at the Arno south end by a 3-arch Serlian loggia framing the river); building height **~23 to 24 m** (ground loggia + mezzanine + first floor + glazed top-floor gallery under deep overhanging terracotta eaves).
- **Materials:** Crisp Mannerist rhythm of cool grey-blue **pietra serena** Doric piers, stringcourses, and alternating triangular/segmental window pediments set against warm-white **intonaco** plaster; terracotta tiled hip roofs; marble statues of illustrious Tuscans in the loggia niches.
- **Interior program:**
  - Ground floor: Open public **Loggiato (Colonnade)** along Piazzale degli Uffizi, **West Ticket Hall / Bookshop**, **East Exit Vestibule**, **San Pier Scheraggio Hall**.
  - First floor (*Primo Piano*): **Caravaggio and Foreign Schools Rooms**, **Prints and Drawings Cabinet (GDSU)**, **Vasari Grand Staircase**.
  - Second floor (*Secondo Piano*): **East Corridor** (~130 m glazed painting/sculpture gallery), **South Arno Corridor**, **West Corridor**, octagonal **Tribuna**, **Botticelli Rooms**, **Leonardo and Michelangelo Rooms**, and **Loggia dei Lanzi Roof Terrace Cafe**.

### 6. Ponte Vecchio and the Vasari Corridor
- **Location / OSM:** Center `(43.76796, 11.25316)`, spans the Arno on the historic Roman crossing axis between Via Por Santa Maria and Via de' Guicciardini.
- **Real dimensions:** Bridge length **~85 to 95 m** (three segmental stone arches, central span **30 m**, flanking spans **~27 m**, deck ~9 m above mean river level); overall width **~20 m** at piers, expanding to **~28 to 32 m** with timber-propped cantilevered *sporti* jewellery shops; central open viewing terrace (Benvenuto Cellini bust) flanked by three round arches on the east side under the **Vasari Corridor** (*Corridoio Vasariano*, built 1565, **~760 m** total path from Palazzo Vecchio through the Uffizi, along Lungarno degli Archibusieri on piers, across the east roof of Ponte Vecchio, around Torre dei Mannelli, along Via de' Bardi / Santa Felicita, and into Palazzo Pitti / Boboli).
- **Materials:** Heavy **pietra forte** cutwater piers and voussoir arches; warm ochre, cream, salmon, and mustard **intonaco** plaster on overhanging 2-storey goldsmith shops with timber brackets and green wooden shutters; pale warm-cream stucco with small square windows and terracotta roof on the elevated Vasari Corridor.
- **Interior program:** Walkable open-air central **Bridge Roadway** flanked by rhythmic **Goldsmith Botteghe** (36+ tiny jeweller shops on both sides, shuttered in wood at night), central **Cellini Terrace**, and elevated **Vasari Corridor Gallery** (long narrow portrait passage running continuously above the east shops).

### 7. Palazzo Pitti
- **Location / OSM:** `relation/1637338`, center `(43.76529, 11.24987)`, OSM bbox 211 m x 185 m.
- **Real dimensions:** Monumental asymmetrical-expansion facade **~205 m** wide (central 7-bay Brunelleschi/Fancelli core **~36 m** high, 3 giant rusticated storeys; flanked by 2-storey lateral wings and 18th-century forward-projecting *rondò* pavilions framing sloping **Piazza Pitti**); rear U-shaped **Ammannati Courtyard** (~45 m x 35 m) stepping directly into the **Boboli Gardens** amphitheatre.
- **Materials:** Massive cyclopean rusticated **pietra forte** ashlar blocks (honey-gold to warm tobacco brown) with arched ground openings, balustraded stringcourses, and *pietra serena* detailing; interior courtyard clad in heavily banded Mannerist rusticated *pietra forte*.
- **Interior program:**
  - Ground floor: **Central Androne**, **Ammannati Courtyard** (opening to Boboli Artichoke Fountain), **Treasury of the Grand Dukes (Museo degli Argenti)**, **Bookshop / Ticket Office**.
  - First floor (*Piano Nobile*): **Palatine Gallery (Galleria Palatina)** planetary frescoed state rooms (Venus, Apollo, Mars, Jupiter, Saturn, Iliad), **Royal Apartments (Appartamenti Reali)**, **White Hall (Sala Bianca)**.
  - Second floor: **Gallery of Modern Art (GAM)** and **Museum of Costume and Fashion** (in the Palazzina della Meridiana).

### 8. Basilica di Santa Croce
- **Location / OSM:** `way/777563049`, center `(43.76836, 11.26289)`, OSM bbox 129 m x 101 m (includes cloisters/Pazzi Chapel edge).
- **Real dimensions:** Nave length **115 m**, nave+aisles width **38 m**, transept width **74 m**, gable facade height **~45 to 48 m**, neo-Gothic **Campanile** (1847, Gaetano Baccani) height **78.45 m**.
- **Materials:** 1863 Niccolo Matas neo-Gothic polychrome marble west facade (white Carrara, dark green Verde di Prato, subtle pink accents, central rose window and Star of David tympanum); rough **pietra forte** and warm rubble/plaster side walls; terracotta pitched timber-truss roof; stone Gothic campanile on the southeast flank.
- **Interior program:** Vast luminous Franciscan hall church with octagonal *pietra serena* arcade piers and exposed painted timber roof trusses; **Main Nave and Side Aisles** (monumental marble tombs of Michelangelo, Galileo, Machiavelli, Rossini, Foscolo), **Bardi and Peruzzi Frescoed Chapels** flanking the **Main Choir Apse**, **Sacristy**, **First Cloister**, and Brunelleschi's **Pazzi Chapel** (square-domed Renaissance gem in *pietra serena* and white lime plaster).

### 9. Basilica di Santa Maria Novella
- **Location / OSM:** `way/449369047`, center `(43.77468, 11.24942)`, OSM bbox 62 m x 104 m (church oriented south-to-north!).
- **Real dimensions:** Length **99.2 m**, nave+aisles width **28.3 m**, transept width **61.5 m**; Leon Battista Alberti's 1470 marble south facade inscribed in a **~28 m x 28 m** square with harmonic scrolled volutes; Romanesque-Gothic **Campanile** with steep terracotta conical spire reaching **68.9 m** on the west flank.
- **Materials:** Bichrome white Carrara marble and dark green Verde di Prato geometric panelling (Renaissance temple pediment + volutes above medieval pointed burial arches *avelli*); warm brick/stone flanks; brick-and-stone campanile with red tile spire.
- **Interior program:** Latin-cross Dominican basilica oriented N-S with perspective-foreshortened bays: **Nave and Side Aisles** (Masaccio *Trinity* on west aisle, Giotto Crucifix), **Tornabuoni Choir Chapel** (Ghirlandaio frescoes), **Strozzi and Gondi Transept Chapels**, **Sacristy**, **Green Cloister (Chiostro Verde)**, and **Spanish Chapel (Cappellone degli Spagnoli)**.

### 10. Stazione di Firenze Santa Maria Novella (Firenze SMN)
- **Location / OSM:** `relation/3324492`, center `(43.77674, 11.24748)`, OSM bbox 232 m x 198 m.
- **Real dimensions:** Built 1932 to 1935 by **Gruppo Toscano** (led by Giovanni Michelucci), a landmark of Italian Rationalism intentionally kept low (~14 to 16 m) to respect the Basilica across the square. Headhouse runs **~180 m** along Piazza della Stazione; transversal **Galleria di Testa** concourse spans all central bays; **19 dead-end terminal tracks** (*stazione di testa*, tracks 1A and 1 to 18) with platforms **200 to 400 m** long shielded by sleek thin-profile cantilevered concrete-and-steel canopies (**~7 to 8 m** clearance, warm cove lighting along the eaves, iconic green numbered metallic buffer stops at track ends).
- **Materials:** Warm honey-ochre **pietra forte** slab cladding matching Florence's medieval palaces; dramatic vertical glazed **Cascata di Vetro** (glass waterfall) cutting across the stone facade; interior **Salone Biglietteria** in pale *Rapolano* travertine, *Chiampo paglierino* marble, bronze trim, glass-block walls, and striped white *Calacatta* / red *Amiata* marble concourse floors.
- **Interior program:**
  - **Ticket Hall (Salone Biglietteria)** with high glass-and-concrete roof ribs and marble ticket counters.
  - **Galleria di Testa** (full-width concourse perpendicular to tracks, cafes, waiting benches, departure boards).
  - **Platform Concourse & 19 Terminal Platforms** (central core tracks 5 to 16 under main shed, west wing tracks 1A to 4, east wing tracks 17 to 18).
  - **West/East Commercial Arcades and Taxi/Tram Interchanges** (Alamanni T1 west exit, Valfonda T2 east exit).

---

## 4. Housing Typologies, Room Programs, and Era Rules

Because OSM has only 4 `start_date` tags in Florence, classification MUST be driven by **footprint geometry, inner courtyard presence, and historic zone** (using `start_date` only when present), deterministic per building index and never random per render.

### Typology 1: Renaissance Palazzo (`palazzo`)
- **Selection rule:** Footprint area `>= 320 m^2`, OR has an inner multipolygon hole (*cortile*), OR `width >= 16 m` with `levels >= 3` inside the historic core (1420 to 1750, or unknown year meeting geometry).
- **Typical footprint & storey heights:** 25 to 55 m wide, 25 to 50 m deep, 3 to 4 storeys (16 to 24 m tall; generous 4.5 to 5.5 m ground floor, 6 to 7 m *piano nobile*, 3.5 to 4.5 m upper floors).
- **Exterior:** Rusticated *pietra forte* ground base (or full facade), projecting timber/stone cornice (*cornicione*), arched windows with *pietra serena* frames, ground-floor stone bench (*panca di via*) and wrought-iron rings/lanterns.
- **Room program (by floor):**
  - Ground (*Piano Terreno*): Vaulted **Androne** (street-to-courtyard passage), **Cortile** (open or glazed central courtyard), street-facing **Botteghe / Counting Rooms**, **Porter's Lodge**, **Vaulted Store / Stable**.
  - First (*Piano Nobile*): Grand **Salone** (streetfront reception hall), **Anticamera**, **Master Camera (Bedchamber)**, **Studiolo** (study), **Dining Room**, **WC / Bath** (modernised).
  - Second / Third (*Piani Superiori*): **Family Bedrooms**, **Secondary Living / Sitting Room**, **Kitchen** (historically placed high to vent heat and smoke), **Bath**, **Soffitta (Attic Store)** under the low-pitched roof.

### Typology 2: Medieval Tower House (`casa-torre`)
- **Selection rule:** Compact near-square or stubby rectangular lot (`short <= 8 m`, `long <= 11 m`, aspect ratio `<= 1.6`) with height `>= 15 m` (4 to 6+ storeys) inside the early medieval core (Roman castrum, Borgo Santi Apostoli, Via dei Calzaiuoli, Santa Croce, Oltrarno Ponte Vecchio bridgehead).
- **Typical footprint & storey heights:** 5 to 8 m square/rectangular, 16 to 28 m tall (often truncated from medieval 40+ m heights after the 1250 *taglio delle torri* decree).
- **Exterior:** Exposed rough *pietra forte* masonry blocks (*filaretto*), narrow arched ground portal, small staggered windows, square scaffolding putlog holes (*buche pontaie*), occasional cantilevered timber/stone *sporto*.
- **Room program (by floor, 1 to 2 rooms per floor around a tight corner stair):**
  - Ground: Vaulted **Bottega / Fondaco** (shop or storage vault) and narrow **Stair Entry**.
  - Floor 1: **Living Room / Kitchen** (small stacked hearth room).
  - Floors 2 to 4: Single **Bedroom** per level plus compact modernised **Shower Room / WC** off the landing.
  - Top floor: **Loggetta / Rooftop Room** or **Attic Studio**.

### Typology 3: Florentine Row House (`casa-a-schiera`)
- **Selection rule:** Narrow, deep lot (`short <= 9.5 m`, `long >= short * 1.4`, area `40 to 280 m^2`, 2 to 5 storeys), the vernacular backbone of San Frediano, Santo Spirito, Santa Croce, San Lorenzo, and Sant'Ambrogio (13th to 18th century).
- **Typical footprint & storey heights:** 4.5 to 8.5 m frontage (2 to 3 window bays), 12 to 22 m deep, 3 to 4 storeys (10 to 16 m tall), often with a small rear walled garden (*orto*) or lightwell.
- **Exterior:** Lime plaster (*intonaco*) in ochre, cream, pale yellow, or warm terracotta; *pietra serena* window sills and architraves; dark green or brown wooden louvered shutters (*persiane*); low-pitched red terracotta roof with projecting timber rafters (*gronda alla fiorentina*).
- **Room program (by floor):**
  - Ground: Street-facing **Bottega / Artisan Workshop** (or ground entry flat), narrow **Entry Corridor (Androne)** with straight steep *pietra serena* stair along one party wall, rear **Courtyard / Store**.
  - Floors 1 to 3 (one apartment per floor, or duplex): Front **Soggiorno (Living Room)** facing the street, central **WC / Bath** and internal **Stair Landing**, rear **Kitchen / Dining Room** and **Bedrooms** facing the quiet inner courtyard/garden.
  - Top floor (when `storeys >= 4`): **Mansarda / Altana** (attic room or small rooftop terrace loggia).

### Typology 4: 19th-Century Umbertine / Poggi Block (`palazzina`)
- **Selection rule:** Buildings bordering the Viali di Circonvallazione, Piazza della Repubblica (1885 to 1895 *Risanamento*), Piazza d'Azeglio, or Piazza Indipendenza (1865 to 1920), larger regular footprints (`15 to 30 m` frontage, 4 to 5 uniform storeys, no inner *cortile* or small rectangular lightwell).
- **Room program:** Multi-flat apartment house (2 flats per landing off a central *pietra serena* stair): **Ingresso (Foyer)**, street **Salotto**, **Cucina**, **Bagno**, and 2 **Camere da Letto**.

### Interior Finishes (Skin Layer)
- **Palazzo:** Hand-made Impruneta terracotta floor tiles (*cotto fiorentino* `#9e5b3f`) or pale marble in the *salone*, dark chestnut coffered ceilings (`#4e3728`), limewashed warm-white plaster walls (`#ebe3d2`), cool grey *pietra serena* door surrounds (`#737069`).
- **Casa-Torre:** Aged *cotto* or *pietra forte* flagstones (`#7e6f5c`), exposed rough stone lower walls, heavy timber beams (`#563e2c`).
- **Casa a Schiera:** Warm *cotto* terracotta or hexagonal cementine tiles (`#a86446`, `#c9b89c`), white lime plaster, timber joists (`#624834`), modest tiled kitchen/bath (`#dde0da`).

---

## 5. Transport Systems, Routes, Liveries, and Dimensions

### Tramvia di Firenze (Operated by GEST, Lines T1 and T2)
- **Rolling stock:** **AnsaldoBreda / Hitachi Rail Sirio** bi-directional, 100% low-floor (350 mm floor height), 5-section articulated light rail vehicle on 3 bogies, 1,435 mm standard gauge, max speed 70 km/h, capacity ~276 passengers.
- **Exact dimensions:** Length **32.03 m**, width **2.40 m**, height **3.30 m** (excluding pantograph).
- **Livery (verified in `12-tramvia-sirio.jpg`):** Metallic silver-grey body (`#b8adaa`), bold Florentine crimson-red nose mask and upper cant-rail stripe (`#cc363d`), continuous tinted black window band, white "GEST" nose lettering, dark iron overhead masts (`#353436`) bearing the red Florentine fleur-de-lis (*giglio*) crest.
- **Routes and stops inside our bbox (updated for the January 2025 T2 San Marco VACS extension):**
  - **Line T1 (Villa Costanza <-> Careggi Ospedale):** Enters west at `Porta al Prato - Leopolda`, runs past SMN at `Alamanni - Stazione SMN`, `Valfonda - Stazione SMN`, `Fortezza`, `Strozzi - Fallaci`, and exits north.
  - **Line T2 (Peretola Aeroporto <-> Piazza San Marco):** Enters northwest at `Belfiore` -> `Rosselli` -> `Alamanni - Stazione SMN` -> `Valfonda - Stazione SMN` -> `Fortezza` -> `Lavagnini Fortezza` -> `Lavagnini Poliziano` -> `Liberta Parterre` -> down Via Cavour (`Cavour`) -> terminates at `San Marco Universita` -> loops back via `La Marmora Orto Botanico` to `Liberta Parterre`. (Note: the pre-2025 `Unita` terminus stop is closed in regular T2 service, though the track/stop still appears in OSM.)

### Urban Buses (Autolinee Toscane, formerly ATAF)
- **Operator note:** **Autolinee Toscane (AT)** (RATP Dev) replaced ATAF across all of Tuscany on 1 November 2021. Both the new regional AT livery and legacy Florence urban liveries operate in Florence.
- **Vehicle classes and dimensions:**
  1. **Centro Storico Electric Minibuses (Lines C1, C2, C3, C4):** Navigate narrow medieval ZTL lanes around Duomo, Signoria, Santa Croce, and Oltrarno (e.g., Tecnobus Gulliver / Rampini / Karsan e-Jest / Iveco Indcar). Length **6.0 to 8.0 m**, width **2.05 to 2.20 m**, height **2.75 to 2.95 m**.
  2. **Standard Urban Buses (e.g., Mercedes-Benz Citaro C2, Menarinibus Citymood, electric 12 m fleet):** Length **12.0 m**, width **2.55 m**, height **3.10 to 3.20 m**.
  3. **Articulated Buses (e.g., Citaro G on Viali trunk lines):** Length **18.0 m**, width **2.55 m**, height **3.15 m**.
- **Liveries:**
  - **Florence urban livery (verified in `13-bus-autolinee-toscane.jpg`):** White lower skirt (`#c8c8ca`), deep cobalt-blue roofline and A-pillars (`#2f5fd1`), flush black glass window band, red Florentine *giglio* on rear flank, thin blue/orange lower pinstripe.
  - **New Autolinee Toscane regional standard:** Clean white body with deep teal / jade-green accents (`#007a78`) and AT wordmark; extraurban coaches (like Iveco Crossway) wear bright sky/azure blue.

### Main-Line and Regional Trains at Firenze Santa Maria Novella (SMN)
- **Operational note for Noopolis rail router:** Unlike Amsterdam Centraal (a through-running station), **Firenze SMN is a dead-end terminal (*stazione di testa*)**. All tracks enter from the northwest throat (past Fortezza da Basso / Via dello Statuto) and terminate at green buffer stops inside the shed. Scenery trains should run **in from the NW throat, brake to the buffer stop, dwell at the platform, and reverse out along the same track**.
- **High-speed services (`high-speed`):**
  - **Trenitalia Frecciarossa 1000 (ETR 400):** 8 cars, **202.0 m** long, **2.92 m** wide, **3.80 m** high. Livery (`14-frecciarossa-etr400.jpg`): glossy coral-red (`#d40d05`) upper nose/body, metallic silver lower skirt (`#a0c5c9`), black swept window band, white accent stripe.
  - **Italo EVO (Alstom ETR 675):** 7 cars, **187.3 m** long, **2.83 m** wide, **3.85 m** high; and **Italo AGV 575**: 11 articulated cars, **200.0 m** long, **2.99 m** wide, **3.85 m** high. Livery: deep metallic bordeaux/amaranth red (`#6b1224`) with gold wave trim (`#c8a04b`).
- **Regional and Intercity services (`sprinter` / `intercity`):**
  - **Trenitalia Regionale "Rock" (Hitachi Caravaggio ETR 521):** 5 double-deck cars (also 4-car ETR 421 at 109.6 m and 6-car ETR 621 at 163.4 m), **136.8 m** long, **2.80 m** wide, **4.30 m** high. Livery (`15-regionale-rock-etr521.jpg`): dark anthracite slate upper/nose (`#3c4a5e`), medium grey lower side (`#5d6771`), cobalt-blue (`#092781`) and golden-yellow (`#f0a845`) diagonal stripes and doors (note: Trenitalia began rolling out a bright green-and-grey Regionale refresh in 2024).
  - **Trenitalia Regionale "Pop" (Alstom Coradia Stream ETR 104):** 4 single-deck cars, **84.2 m** long, **2.82 m** wide, **4.28 m** high; same Trenitalia Regionale livery.

---

## 6. Night Signature Lights and Water Reflections

Unlike Amsterdam's red-light window signature, Florence's nocturnal visual identity is defined by **warm golden-amber stone grazing and illuminated civic/religious monuments reflected in the dark Arno**:

1. **Historic Alley *Lanterne* (2200 to 2700 K warm amber):** Wrought-iron wall-mounted lanterns (*lanterne fiorentine*) projecting from *pietra forte* corners and palazzo facades rather than tall street poles in narrow medieval lanes. Warm golden cones pool on the dark *lastrico* flagstones (`#d29a2f`).
2. **Monumental Floodlighting (the city's signature night layer):**
   - **Brunelleschi's Dome & Lantern:** Warm upward grazing highlights the terracotta ribs and marble lantern as a glowing beacon visible across the entire basin.
   - **Palazzo Vecchio & Arnolfo Tower:** Warm amber uplighting on the crenellated *ballatoio*, belfry, and illuminated clock dial.
   - **Ponte Vecchio:** Warm architectural glow across the shop overhangs, Vasari Corridor arches, and central Cellini terrace.
   - **Duomo, Baptistery, Santa Croce, Santa Maria Novella marble facades:** Crisper warm-white (3000 K) floodlighting so the Carrara/Verde di Prato geometry gleams against the night sky.
3. **Arno River Reflections (verified in `18-ponte-vecchio-night.jpg`):** Between the Lungarni balustrades and bridge piers, the Arno stays near-black (`#080703`), broken only by crisp vertical golden reflection streaks (`#6d3e05` to `#d29a2f`) cast by the Lungarno streetlamps, Ponte Vecchio arches, and Uffizi/Oltrarno facades.
4. **SMN Station Cove Lighting (`11-smn-station-platforms.jpg`):** Continuous warm-amber linear lighting tucked beneath the thin cantilevered platform canopies and glowing through the Rationalist *cascata di vetro* glass waterfall.

---

## 7. Climate Normals (Firenze Peretola / LIRQ)

Official WMO / Servizio Meteorologico dell'Aeronautica Militare / LaMMA **1991 to 2020** monthly normals for **Firenze Peretola (ICAO: LIRQ)**, elevation 38 m, situated in the sheltered Arno basin (Koppen `Cfa` / `Csa` transitional: hot dry-tending summers, damp cool winters, high diurnal range, light basin winds, frequent autumn/winter radiation fog):

| Month | Daily Mean (C) | Mean Max (C) | Mean Min (C) | Observed Diurnal Span (C) | Precip (mm) | Rain Days (>=1 mm) | Rel. Humidity (%) | Mean Wind (m/s) | Prevailing Wind | Fog Tendency |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| Jan | 6.6 | 11.2 | 2.1 | 9.1 | 58.1 | 7.5 | 71.5 | 2.1 | E (90 deg) | High (3 to 4 d) |
| Feb | 7.6 | 12.7 | 2.5 | 10.2 | 63.8 | 7.2 | 67.3 | 2.2 | E | Mod-High (2 to 3 d) |
| Mar | 10.7 | 16.2 | 5.1 | 11.1 | 61.4 | 7.0 | 64.6 | 2.5 | E / Var | Low-Mod (1 d) |
| Apr | 14.0 | 20.0 | 8.1 | 11.9 | 67.2 | 8.7 | 64.7 | 2.5 | Var | Low (<1 d) |
| May | 18.3 | 24.3 | 11.9 | 12.4 | 63.0 | 7.6 | 64.9 | 2.5 | W / SW | Low (<1 d) |
| Jun | 22.6 | 29.1 | 16.0 | 13.1 | 44.8 | 5.2 | 62.9 | 2.4 | W (270 deg) | Very Low |
| Jul | 25.4 | 32.3 | 18.4 | 13.9 | 24.6 | 2.9 | 60.6 | 2.2 | W | Very Low |
| Aug | 25.4 | 32.4 | 18.5 | 13.9 | 36.5 | 4.0 | 60.5 | 2.1 | W | Very Low |
| Sep | 20.9 | 27.3 | 15.0 | 12.3 | 66.8 | 6.2 | 64.4 | 2.1 | W -> E | Low (1 d) |
| Oct | 16.1 | 21.5 | 10.9 | 10.6 | 105.1 | 8.8 | 70.5 | 1.9 | E | Moderate (2 d) |
| Nov | 11.1 | 15.6 | 6.4 | 9.2 | 115.3 | 10.0 | 74.6 | 1.9 | E | High (3 to 4 d) |
| Dec | 7.0 | 11.4 | 2.6 | 8.8 | 81.4 | 9.6 | 74.1 | 2.0 | E | High (3 to 4 d) |
| **Year** | **15.5** | **21.2** | **9.8** | **11.4** | **788.0** | **84.7** | **66.7** | **2.2** | **W summer / E winter** | **~15 to 25 d/yr** |

**Calibration notes for Noopolis `ClimatePreset` (`packages/model/src/project/weather-climate.ts`):**
- Direct observed inputs ready: `temperature`, `humidity`, `wind` (note: Florence is much calmer than Amsterdam: 1.9 to 2.5 m/s vs 4.2 to 6.0 m/s!).
- Diurnal range is much wider than Amsterdam (8.8 to 13.9 C observed Tmax-Tmin vs Amsterdam's 5 to 9 C); calibrated generator `range` should sit around 6.5 to 11.0 C.
- Seasonal precipitation is bimodal Mediterranean (peaks in Oct/Nov at 105 to 115 mm; dry summer trough in Jul at 24.6 mm with brief intense afternoon convective storms).
- Prevailing wind flips seasonally (W/SW ~260 deg in May to Sep; E ~90 deg in Oct to Mar). Noopolis's current `ClimatePreset` uses a single scalar `prevailing` angle; set `prevailing: 260` (or extend `ClimatePreset` to allow seasonal prevailing angle) and calibrate `fronts`, `frontRate`, `cells`, `convection`, and `fog` against daily LIRQ station series.

---

## 8. Street Furniture, Materials, Paving, and Trees

- **Facade stones:**
  - **Pietra forte:** Warm honey-brown to weathered tobacco sandstone used for load-bearing medieval walls, palaces (Palazzo Vecchio, Pitti, Strozzi), bridge piers, and SMN station cladding.
  - **Pietra serena:** Cool muted blue-grey sandstone reserved for architectural articulation: window frames, pediments, stringcourses (*marcapiano*), quoins, loggia columns, and door surrounds.
- **Intonaco (plaster) colours:** Warm Florentine lime plaster palette ranging from pale warm cream/ivory (`#e1ceae`, `#97938d`) through straw yellow (`#91886a`) and golden ochre (`#ba9040`, `#7f6746`) to muted sienna/terracotta (`#887064`). Never stark pure white or cold grey on historic residential blocks.
- **Roofs:** Low-pitched (18 to 22 deg) hipped and gabled terracotta roofs laid in Tuscan *embrici e coppi* (flat pan tiles with curved ridge tiles, `#885a43` to `#a06e3d`), with deep overhanging wooden eaves (*gronda alla fiorentina*).
- **Shutters (*persiane*):** Exterior wooden louvered shutters in dark Florentine green (`#243432`) or dark walnut brown, almost universal on residential facades.
- **Street & square paving (*lastrico*):** Large rectangular/polygonal slabs of grey-brown *pietra forte* (*lastricato fiorentino*, `#6f7272` to `#706d72`) across historic streets and piazzas (Signoria, Duomo, Santa Croce, Santo Spirito), laid without raised kerbs in pedestrianised medieval lanes; asphalt along the 19th-century Viali and some Lungarni.
- **Street furniture:**
  - **Wall-mounted wrought-iron lanterns (*lanterne fiorentine*):** Projecting scrolled brackets on medieval streets; cast-iron multi-globe or fluted single-globe *lampioni* along the Lungarni, major squares, and Viali.
  - **Stone bollards (*pilastrini* / *fittoni*):** Cylindrical *pietra serena* or *pietra forte* bollards lining piazzas and palazzo fronts (visible at Palazzo Pitti entrance in `07-palazzo-pitti.jpg`).
  - **Panca di via:** Built-in low stone seating ledges along the street base of Renaissance palazzi.
  - **Signature micro-details:** Wrought-iron horse rings & torch holders (*ferri*), corner religious shrines (*tabernacoli*), and small arched **wine windows (*buchette del vino*)** set into palazzo walls.
  - **Transit stops:** Maroon-and-white bus stop signs with the Florentine *giglio* crest (`13-bus-autolinee-toscane.jpg`); sleek dark-grey metal Tramvia shelters and catenary masts with the red *giglio* emblem (`12-tramvia-sirio.jpg`).
- **Local trees:** Plane trees (*Platanus x acerifolia*) lining the Viali di Circonvallazione and parts of the Lungarni; Italian cypresses (*Cupressus sempervirens*), holm oaks (*Quercus ilex*), and umbrella stone pines (*Pinus pinea*) dominating Boboli Gardens, cloisters, and hillside Oltrarno edges.
