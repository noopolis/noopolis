# Berlin Real-City Research Pack for Noopolis

This pack specifies the geographic extent, historic districts, bespoke landmarks, housing typologies, transit fleet and networks, night lighting, DWD climate normals, and streetscape rules required to build real-map Berlin in Noopolis at the same fidelity bar as Amsterdam (`docs/city-fidelity.md`).

---

## 1. Proposed Extent and Map Sizing

### Bounding Box and Origin

- **Proposed bounding box (WGS84):**
  - South: `52.5065`
  - West: `13.3660`
  - North: `52.5320`
  - East: `13.4210`
- **Physical dimensions:** `3,729 m` east-west by `2,837 m` north-south (`10.58 km^2` rectangle; roughly `8.5 to 9.5 km^2` if clipped to a softened polygon around the Spreebend, Tiergarten east edge, and central Mitte).
- **Proposed scene origin (`BERLIN_ORIGIN`):** `[52.51860, 13.39820]` (Lustgarten / Schlossbruecke, between Berliner Dom, Altes Museum, and Humboldt Forum, placing the entire historic centre symmetrically around `[0, 0]`).
- **Scene unit (`BERLIN_UNIT`):** `2.4` metres per unit (matching `AMSTERDAM_UNIT = 2.4` so street furniture, rooms, vehicles, and camera framing stay directly comparable).
- **Recommended clip boundary:** Follow the proposed bounding box (or clip slightly at the southwest Tiergarten woods edge and northwest Moabit fringe) in 6 fetch tiles of roughly `0.013 deg lat x 0.018 deg lon` to avoid Overpass timeouts.

### Comparison Against Amsterdam and Load-Budget Sizing

Overpass `out count;` test query run on `[52.5065, 13.3660, 52.5320, 13.4210]`:

| Metric | Amsterdam (baked) | Berlin Proposed BBox (raw OSM) | Budget Assessment |
|---|---|---|---|
| Physical extent | `3,682 m x 3,110 m` | `3,729 m x 2,837 m` | Nearly identical footprint |
| Buildings + parts | `17,292` (clipped) | `7,529` ways + `2,297` parts (`9,826` total) | 43% fewer buildings than Amsterdam; comfortably inside `< 0.7 s` map and `< 50 ms` task budgets |
| Ways (highways) | `7,072` (clipped) | `16,216` raw ways (includes separate footways/cycleways) | Bake script should simplify/filter indoor and micro-service ways to keep JSON near `2 MB` |
| Rails | `1,005` (clipped) | `962` raw railway ways | Nearly identical |
| Public transport nodes | `88` grouped stops | `457` raw PT nodes | Deduplicate platforms and stop positions into roughly `90 to 120` stops |
| Trees | `5,275` | `9,200` (Berlin Baumkataster import) | Thin or deduplicate dense park/courtyard clusters during bake if JSON approaches size ceiling |

### Why This Extent Works

This single `3.73 km x 2.84 km` frame captures every major morphological era of Berlin in one contiguous walk:
1. **West civic/parliamentary axis:** Berlin Hauptbahnhof, Spreebogen, Reichstag, Brandenburger Tor, Pariser Platz, Holocaust Memorial, and Potsdamer Platz (SW corner).
2. **Royal baroque/neoclassical spine:** Unter den Linden, Friedrichstrasse, Bebelplatz, Gendarmenmarkt, Museumsinsel, Berliner Dom, and Humboldt Forum.
3. **Medieval and GDR core:** Nikolaiviertel, Rotes Rathaus, Marienkirche, Fernsehturm, Alexanderplatz, Rathauspassagen, and Fischerinsel Plattenbau.
4. **Gruenderzeit residential fabric:** Spandauer Vorstadt (Auguststrasse, Linienstrasse, Oranienburger Strasse, Hackesche Hoefe) and Scheunenviertel (Rosa-Luxemburg-Platz).
5. **Continuous water and rail geometry:** The Spree river and Spreekanal (Kupfergraben) wind across the full width, and the elevated Stadtbahn viaduct runs unbroken from Alexanderplatz through Hackescher Markt and Friedrichstrasse to Hauptbahnhof.

---

## 2. Districts and Neighbourhoods

Following `amsterdam-places.ts` (five named districts with street anchors and place roles), Berlin's extent divides cleanly into six historic Mitte quarters (mapping onto official Amt fuer Statistik Berlin-Brandenburg LOR Planungsraeume inside Prognoseraum `0110 Zentrum`):

| District ID | Name | Key Streets / Landmarks | Urban Character & Housing Mix | LOR Planungsraum Mapping |
|---|---|---|---|---|
| `regierungsviertel` | Regierungsviertel & Hauptbahnhof | Ebertstrasse, Scheidemannstrasse, Europaplatz, Spreebogen | Parliamentary complex, Tiergarten edge, modern glass-steel station and ministries | `01100103 Tiergarten Sued` / `01100205 Chariteviertel` |
| `dorotheenstadt` | Dorotheenstadt & Unter den Linden | Unter den Linden, Friedrichstrasse, Bebelplatz, Pariser Platz | Baroque/neoclassical boulevard, university, opera, embassies, Bahnhof Friedrichstrasse | `01100308 Unter den Linden` |
| `friedrichstadt` | Friedrichstadt & Gendarmenmarkt | Markgrafenstrasse, Charlottenstrasse, Franzoesische Strasse, Leipziger Strasse | Orthogonal baroque grid, Gendarmenmarkt ensemble, 1990s Kritische Rekonstruktion blocks | `01100309 Gendarmenmarkt` / `01100310 Leipziger Strasse` |
| `museumsinsel` | Alt-Coelln & Museumsinsel | Bodestrasse, Am Kupfergraben, Schlossplatz, Fischerinsel | Island museum complex, Berliner Dom, Humboldt Forum, south Fischerinsel GDR high-rises | `01100308` / `01100311 Fischerinsel` |
| `alt-berlin` | Alt-Berlin & Alexanderplatz | Rathausstrasse, Karl-Liebknecht-Strasse, Spandauer Strasse, Nikolaiviertel | Medieval core, Rotes Rathaus, Fernsehturm, Alexanderplatz hub, Rathauspassagen Plattenbau | `01100414 Alexanderplatz` / `01100312 Nikolaiviertel` |
| `spandauer-vorstadt` | Spandauer Vorstadt & Scheunenviertel | Oranienburger Strasse, Auguststrasse, Linienstrasse, Torstrasse, Hackescher Markt | Preserved 19th-century Gruenderzeit Altbau blocks, Hackesche Hoefe Hinterhoefe, cafes, galleries | `01100413 Oranienburger Strasse` / `01100415 Rosenthaler Vorstadt` |

**Representative real-building place assignments (matching Noopolis affordance roles):**
- `city-hall`: Rotes Rathaus (`Rathausstrasse 15`)
- `temple`: Berliner Dom (`Am Lustgarten`) and St. Marienkirche (`Karl-Liebknecht-Strasse 8`)
- `museum`: Altes Museum (`Am Lustgarten`) and Bode-Museum (`Am Kupfergraben`)
- `theater`: Konzerthaus Berlin (`Gendarmenmarkt`) and Volksbuehne (`Rosa-Luxemburg-Platz`)
- `library`: Staatsbibliothek zu Berlin (`Unter den Linden 8`)
- `school`: Humboldt-Universitaet Hauptgebaeude (`Unter den Linden 6`) and Evangelische Schule Berlin Zentrum
- `clinic`: Charite Campus Mitte (`Chariteplatz 1`, inside NW quadrant of bbox)
- `market`: Hackescher Markt / Markthalle areas, plus neighbourhood Spaetis across Spandauer Vorstadt
- `park` (outdoor): Lustgarten, Gendarmenmarkt, Pariser Platz, Monbijoupark, Marx-Engels-Forum

---

## 3. Top 9 Bespoke Landmarks

All OSM `name` strings and bounding-box dimensions below were verified directly against Overpass (`out tags bb`). Each landmark includes exterior massing, real dimensions, materials, and a walkable interior program matching `LandmarkPlan` (`amsterdam-map-landmarks.ts`).

### 1. Brandenburger Tor
- **OSM match:** `way/518071791` (central gatehouse) / `relation/7288267` (site), `name="Brandenburger Tor"`, `start_date=1788..1791`.
- **Dimensions:** Height `26.0 m` (attic `20.3 m`, Quadriga `5.7 m`); total width including flanking wing pavilions `65.5 m` (main gatehouse `35.1 m` N-S); depth `11.0 m` (main gatehouse, `16.6 m` across pavilions).
- **Materials:** Elbe sandstone (`#cfc5b1`), weathered verdigris copper Quadriga (`#5a7768`), granite plaza paving.
- **Exterior details:** 12 fluted Doric columns (two rows of 6) forming 5 passageways (wider central royal passage), triglyph entablature, stepped attic plinth, Quadriga facing east toward Pariser Platz, flanking Doric guardhouses (north: Room of Silence / tourist info; south: gallery).
- **Interior program (1 storey):** Open vaulted passageways (walkable street-level portals) plus north pavilion (`Raum der Stille`, quiet contemplation room with stone benches) and south pavilion (`Besucherinfo`, reception/exhibition room).

### 2. Reichstagsgebaeude (Reichstag Building)
- **OSM match:** `relation/2201742`, `name="Reichstagsgebäude"`, `height=48` (real `47.0 m` to dome apex), `start_date=1894`.
- **Dimensions:** Length `137.4 m` (N-S), width `93.9 m` (E-W), corner towers `40 m`, main cornice `26 m`, Norman Foster glass dome `40 m` diameter rising `23.5 m` above roof terrace to `47.0 m` total.
- **Materials:** Silesian sandstone (`#c8beaa`), steel-and-glass dome ribs (`#8ea7c4`), bronze inscription `DEM DEUTSCHEN VOLKE` on west pediment.
- **Exterior details:** Neo-Renaissance rusticated plinth, four square corner towers, monumental west Corinthian portico with grand steps, transparent steel-and-glass central dome with internal mirrored light-cone funnel.
- **Interior program (3 storeys + dome level):**
  - Ground/Plenary level: Central `Plenarsaal` (circular parliamentary chamber beneath the dome, eagle emblem, blue-grey seating tiers), surrounded by `Westfoyer`, `Ostfoyer`, and parliamentary faction offices.
  - Upper gallery level: `Besuchertribuene` (public viewing gallery overlooking plenary hall), `Pressegalerie`, committee rooms (`Ausschussraeume`).
  - Roof & Dome level: Walkable `Dachterrasse` and spiral glass dome ramp encircling the central mirror cone.

### 3. Berliner Fernsehturm (TV Tower)
- **OSM match:** `way/556435241`, `name="Berliner Fernsehturm"`, `height=368`, `start_date=1969`.
- **Dimensions:** Total height `368.03 m`; reinforced concrete shaft rises to `250 m` (tapers from `16 m` base diameter to `9 m` under sphere); stainless-steel sphere `32 m` diameter centred at `207 m` (`203.78 m` observation deck, `207.53 m` revolving Sphere restaurant/cafe with 60 faceted panoramic windows); steel antenna mast `118 m` with red-and-white obstacle bands and red aviation beacons; base pavilion `~30 m` across, height `~10.8 m`, topped by its radial pleated folded-concrete roof (`Faltwerk`).
- **Lifts:** Two high-speed passenger lifts (`6 m/s`, ~40 s ride from ground lobby to the `203 m` observation deck, 12 passengers per car), plus a 21-step stair connecting `203 m` to the `207 m` rotating cafe/restaurant level.
- **Materials:** Fair-faced concrete shaft (`#b8b6af`), faceted pyramidal stainless-steel sphere (`#b9c2ca`), cool-white lit observation window ring (`#dce8f5`), warm cafe window ring (`#f7dc9c`), red/white painted mast (`#cc2622` / `#ecebe6`), red aviation beacons (`#ff2929`).
- **Interior program (3 walkable levels at real elevations):**
  - Ground pavilion (`0.34 m`): `Eingangshalle`, ticket counter (`Kasse`), roped queue (`Warteschlange`), and central high-speed lift lobby (`Aufzuege`).
  - Observation deck (`203 m`): `Aussichtsetage` (360-degree panoramic deck with railing, outward-sloping faceted windows, and `Bar 203`), lift core, and 21-step stair to the cafe.
  - Rotating restaurant/cafe (`207 m`): `Sphere Cafe` / `Telecafe` (circular revolving wooden floor ring `Drehring`, espresso/service counter, and panoramic tables).

### 4. Berliner Dom (Berlin Cathedral)
- **OSM match:** `way/313670734`, `name="Berliner Dom"`, `height=98`, `start_date=1905`.
- **Dimensions:** Length `114 m` (N-S, OSM bbox `98 m x 100.5 m` after 1975 demolition of Denkmalskirche), width `74 m`, height `98.0 m` to golden lantern cross (main dome drum rises over central octagon, flanked by 4 corner bell towers at `~65 m`).
- **Materials:** Silesian sandstone (`#c7b595`), verdigris copper domes (`#5a7768`), gilded lantern/cross accents (`#d4a946`).
- **Exterior details:** Neo-Baroque/Renaissance west portico facing Lustgarten, pedimented main facade, colossal octagonal main dome with lantern, four symmetrical corner cupola towers, riverside east apse on the Spree.
- **Interior program (2 storeys + crypt):**
  - Ground floor: Monumental `Predigtkirche` (octagonal domed sanctuary with altar, marble pulpit, Sauer organ loft, and pews), `Tauf- und Traukirche` (south chapel), `Kaisertreppenhaus` (imperial staircase).
  - Upper level: `Empore` (organ gallery & museum walkway around dome piers) and `Kuppelumgang` (exterior dome gallery ring).

### 5. Rotes Rathaus (Red Town Hall)
- **OSM match:** `relation/4211905`, `name="Rotes Rathaus"`, `building:colour=#c85f2e`, `building:levels=4`, `start_date=1871`.
- **Dimensions:** Rectangular courtyard block `99 m x 88 m` (OSM bbox `131 m x 130 m` rotated to street grid); 4 main storeys (`~27 m` cornice); square central clock tower on Rathausstrasse `74.0 m` (to balcony/roof; `~94 m` with flagpole).
- **Materials:** Red clinker brick (`#a94932`), terracotta narrative frieze (`Steinerne Chronik`) at first-floor parapet, grey tar/zinc roof (`#797a7d`), gilded tower clock dials.
- **Exterior details:** Three enclosed inner courtyards, arched North Italian Renaissance Revival arcade windows, projecting central clock tower with four illuminated clock faces.
- **Interior program (3 storeys):**
  - Ground floor: `Eingangshalle`, `Saeulenhalle` (vaulted colonnaded hall), municipal reception and archives around the three courtyards.
  - First/Ceremonial floor: `Wappensaal` (Coat of Arms Hall), `Festsaal` (Grand Banquet Hall, `~30 m` long), `Senatssaal` (Senate Chamber), Mayor's offices (`Buero des Regierenden Buergermeisters`).
  - Upper floor: Administrative offices and `Ratsbibliothek`.

### 6. Altes Museum (anchor of Museumsinsel)
- **OSM match:** `relation/3619`, `name="Altes Museum"`, `building:material=sandstone`, `start_date=1830`.
- **Dimensions:** `84.4 m` wide (facing Lustgarten) by `51.9 m` deep (`~102 m x 91 m` rotated OSM bbox); `18.6 m` main cornice, `~23.0 m` to central rotunda attic block.
- **Materials:** Pale Prussian sandstone (`#d8ccb8`), dark bronze roof eagles and equestrian sculptures, warm plaster/granite rotunda interior.
- **Exterior details:** Raised podium with monumental central staircase, unbroken facade stoa of 18 fluted Ionic columns, central square attic concealing the rotunda dome, twin interior courtyards flanking the rotunda.
- **Interior program (2 storeys):**
  - Ground floor: Open `Vorhalle` (colonnaded loggia), central `Rotunde` (`23 m` diameter Pantheon-inspired sculpture rotunda with Corinthian columns and oculus), surrounding `Antikensammlung` galleries around two light courts.
  - Upper floor: Upper rotunda gallery ring and classical exhibition halls.
- **Museumsinsel companions (built via OSM `building:part` + sandstone skin, optional Phase 2 bespoke upgrades):**
  - `Humboldt Forum` (`185 m x 120 m`, `30 m` cornice, `70 m` reconstructed baroque dome, Schlossplatz)
  - `Neues Museum` (`way/18578139`, `95 m x 106 m`, `4` levels, `#e7cdb4`)
  - `Alte Nationalgalerie` (`way/313670733`, temple on podium, `#e2c6a9`)
  - `Bode-Museum` (`relation/4211594`, triangular river prow with copper dome)
  - `Pergamonmuseum` (`way/313659704`, three-wing court, `15 m`)

### 7. Berlin Hauptbahnhof (Main Station)
- **OSM match:** `relation/3600565`, `name="Berlin Hauptbahnhof"`, `building:levels=3`, `height=23` (hall; office brackets reach `46 m`).
- **Dimensions:** East-West glass train hall `321 m` long (`430 m` total approach structure), `46 to 66 m` wide; `16 m` clear vault height above elevated Stadtbahn platforms (`~26 m` above ground); two transverse steel-and-glass office "bracket" slabs (`Buegelbauten`) spanning north-south to `46 m` height; north-south transverse hall `160 m x 40 m`.
- **Materials:** Structural silver-grey tubular steel (`#9ca4ab`), transparent/tinted glazing (`#5f7c8a`), pale granite platforms and concourses, dark DB platform signage (`#172957`).
- **Exterior and platform details:** Europe's largest crossing station: 6 elevated east-west tracks (4 main-line/regional + 2 S-Bahn) under the curved lattice-glass barrel vault, high contrast against trains (light granite platforms + dark ballast/tracks), and 8 subterranean north-south tracks (`-15 m` below ground, visible through light wells inside the atrium).
- **Interior program (3 walkable above-ground levels):**
  - Ground level (`Europaplatz / Washingtonplatz`): Main entry foyers, shopping concourse, escalators down to north-south platforms.
  - Mezzanine (`1. OG`): Concourse galleries, DB Reisezentrum, cafes overlooking the light wells.
  - Upper platform level (`Stadtbahn +10 m`): 3 island platforms (Tracks 11-16: ICE/RE and S-Bahn S3/S5/S7/S9) under the open glass barrel vault.

### 8. Bahnhof Berlin Friedrichstrasse
- **OSM match:** Elevated Stadtbahn station building at `52.5203, 13.3869` (`Bahnhof Berlin Friedrichstraße`).
- **Dimensions:** `160 m` long (E-W), `40 m` wide (N-S), twin arched steel-and-glass train sheds rising `~18 m` above street (`~10 m` platform deck height) over brick viaduct arches; adjacent glass pavilion `Traenenpalast` (`36 m x 24 m`) on Reichstagufer.
- **Materials:** Dark glazed clinker brick northern facade (`#7d4a3a`), steel-grey riveted twin arched vaults (`#556268`), clear roof glazing, light granite platforms.
- **Interior program (2 levels):**
  - Street level: Cross-passages beneath viaduct arches, ticket hall, retail, stair connections to underground S-Bahn Nord-Sued-Tunnel and U6.
  - Viaduct platform level: Three island platforms (Regional/S-Bahn Stadtbahn) under twin vaulted iron-and-glass sheds with clear sightlines to the Spree.

### 9. Konzerthaus Berlin & Gendarmenmarkt Ensemble
- **OSM match:** `way/217512230`, `name="Konzerthaus Berlin"`, `building:levels=4`, `building:colour=#dfcab0`, `start_date=1821`; flanked by `way/28248283` (`Französischer Dom`, `70 m` tower) and `way/43347270` (`Deutscher Dom`, `70 m` tower).
- **Dimensions:** Konzerthaus footprint `~76 m x 52 m` (OSM bbox `59.7 m x 81.1 m` rotated); height `~32 m` to roof Apollo sculpture; flanking twin baroque domed towers each `~40 m x 38 m` footprint and `70.0 m` tall.
- **Materials:** Pale ochre-cream sandstone/stucco (`#d8ccb8`), dark grey zinc/slate roofs (`#8c8d85`), gilded statues, grey granite mosaic square paving (`#968f83`).
- **Interior program (Konzerthaus, 2 storeys):**
  - Ground floor: Grand `Vestibuel`, box office, `Werner-Otto-Saal`, cloakrooms.
  - Main floor: Classic rectangular "shoebox" `Grosser Saal` (`45 m x 22 m x 17.5 m`, crimson/gold finish, pipe organ, stage, balconies) flanked by `Kleiner Saal` and `Musikclub`.

---

## 4. Housing Typologies and Era Rules

Following `amsterdam-homes.ts` (deterministic typology selection from building year, footprint geometry, and index), Berlin-Mitte uses three primary residential typologies plus fallback plain flats for small or non-standard blocks:

### Typology 1: Gruenderzeit Altbau / Mietskaserne (`gruenderzeit-altbau`)
- **Historical era:** `1850 to 1918` (imperial expansion under the Hobrecht Plan of 1862).
- **Spatial footprint & morphology:** Perimeter block (`Blockrandbebauung`) up to the classic Berlin `22 m` eaves height (`Traufhoehe`, 4 to 5 storeys + mansard/attic). Deep plots (`25 to 50 m`) split into `Vorderhaus` (street front), `Seitenfluegel` (side wing), and `Quergebauede` (rear wing) wrapping one or more `Hinterhoefe` (courtyards, legally minimum `5.34 m x 5.34 m` fire-engine turning circle).
- **Clear ceiling height:** `3.20 to 3.80 m` (bel-etage `3.6 to 4.0 m`; storey height `~3.7 m`).
- **Real room program (per floor, typically 2 flats per stair core in Vorderhaus, 1 to 2 in Seitenfluegel):**
  - Ground floor (`Erdgeschoss`): Street-front retail / `Spaeti` / cafe + vaulted `Durchfahrt` (carriageway tunnel to the `Hinterhof`).
  - Upper residential floors (`1. OG to 4. OG`):
    - `Flur` (long narrow hallway off the wooden `Treppenhaus`)
    - `Vorderzimmer` / `Salon` (bright street-facing living room, often paired en suite via double-wing `Fluegeltueren`)
    - `Berliner Zimmer` (signature hinge room `4.5-6.0 m x 4.0-5.0 m`, `20-30 m^2`, connecting `Vorderhaus` and `Seitenfluegel` with a single corner window onto the `Hinterhof`; acts as a walk-through dining/family room)
    - `Schlafzimmer` (1 to 2 bedrooms facing either street or quiet courtyard)
    - `Kueche` (side-wing kitchen, historically with pantry `Speisekammer`)
    - `Bad` (narrow modernized bathroom/WC carved into side wing)
  - Attic (`Dachgeschoss`): Steep terracotta mansard or pitched roof with dormers (`Gauben`), loft flats or timber storage (`Dachboden`).
- **Where in extent:** Dominant in **Spandauer Vorstadt**, **Scheunenviertel**, northern Friedrichstrasse, and surviving pre-war blocks in Friedrichstadt.

### Typology 2: GDR Plattenbau WBS 70 / P2 / WHH GT (`plattenbau-wbs70`)
- **Historical era:** `1960 to 1990` (East German industrialized precast concrete slab construction; WBS 70 standardized 1973, plus `QP 64` / `P2` / `WHH GT 18` towers on Fischerinsel and `Rathauspassagen`).
- **Spatial footprint & morphology:** Free-standing rectangular slabs (`Zeilenbau`, typically `12.0 m` depth, `5, 6, 10, or 11` storeys; or `18-21` storey point towers on Fischerinsel) on a strict `6.00 m x 6.00 m` structural grid. Flat roofs, recessed loggia balconies, uniform horizontal concrete panel joints, occasional ceramic-clad end gables.
- **Clear ceiling height:** `2.50 to 2.60 m` (`2.80 m` floor-to-floor storey height).
- **Real room program (classic WBS 70 3-Raum-Wohnung, `~60-61 m^2`, 2 flats per staircase landing):**
  - `Diele / Flur` (compact central entry hall minimizing circulation)
  - `Wohnzimmer` (`5.0-6.0 m x 3.4-3.6 m`, `18-20 m^2`, opens onto `Loggia` balcony)
  - `Elternschlafzimmer` (`4.0-4.2 m x 2.7-3.0 m`, `12-14 m^2`)
  - `Kinderzimmer` (`3.4-3.6 m x 2.6-3.0 m`, `10-11 m^2`)
  - `Kueche` (`3.5-4.0 m x 1.5-2.2 m`, `6-7 m^2`, compact galley)
  - `Bad / WC` (prefabricated windowless internal wet cell `Sanitaerzelle`, `2.10 m x 2.20 m`)
- **Where in extent:** Dominant in **Alt-Berlin / Alexanderplatz** (Rathauspassagen, Karl-Liebknecht-Strasse, Memhardstrasse), **Fischerinsel** (point towers), **Leipziger Strasse** east corridor, and **Nikolaiviertel** (historicized WBS 70 variants with pitched gables).

### Typology 3: Postwar Infill & Kritische Rekonstruktion (`postwar-infill`)
- **Historical era:** `1949 to 1965` (West/East early postwar infill) and `1991 to present` (post-reunification IBA / Hans Stimmann `Planwerk Innenstadt` / `Kritische Rekonstruktion`).
- **Spatial footprint & morphology:** Strict return to `22 m` eaves height and historic street parcel lines (`Blockrand`), flat or stepped setback top floor (`Staffelgeschoss`), limestone/plaster/clinker facades with upright punched windows (`Lochfassade`, minimum 20% stone/masonry wall ratio), modern underground parking/retail ground floors.
- **Clear ceiling height:** `2.70 to 3.00 m` (`3.1 m` storey height).
- **Real room program:** Contemporary open-plan `Wohn-/Esszimmer` with integrated kitchen (`Wohnkueche`), `Flur`, 1 to 2 `Schlafzimmer`, tiled `Bad` with tub/shower, `Gaeste-WC` in larger units, courtyard balcony.
- **Where in extent:** **Friedrichstadt** (Friedrichstrasse, Gendarmenmarkt periphery, Mauerstrasse), **Dorotheenstadt** (Pariser Platz, Unter den Linden rebuilds), **Potsdamer Platz**, and infill plots inside **Spandauer Vorstadt**.

### Deterministic Era & Geometry Rules (for `berlin-homes.ts`)

1. If `year >= 1850 && year <= 1930`: **`gruenderzeit-altbau`**.
2. Else if `year >= 1960 && year <= 1990` AND (`roof === "flat"` OR `storeys >= 6`): **`plattenbau-wbs70`**.
3. Else if `year >= 1945`: **`postwar-infill`**.
4. **When OSM `start_date` is missing (`year === 0`):**
   - If the building footprint has an enclosed inner courtyard ring (`rings.length > 1`) OR an L/U-shaped perimeter wing with `top` between `14 m` and `25 m` and non-flat roof (or located in `spandauer-vorstadt`): **`gruenderzeit-altbau`**.
   - Else if rectangular slab (`aspect >= 2.2`, short side `10.5 to 15.0 m`, `roof === "flat"`, `top >= 15 m`) OR point tower (`top >= 42 m`, squareish footprint in `fischerinsel` / `alt-berlin`): **`plattenbau-wbs70`**.
   - Else if `grid.cells >= 2 && grid.storeys >= 2`: **`postwar-infill`**.

---

## 5. Transport Lines, Fleets, Dimensions, and Liveries

### Real Lines Operating Inside `[52.5065, 13.3660, 52.5320, 13.4210]`

| Mode | Lines in Extent | Alignment Inside BBox | Surface / Underground |
|---|---|---|---|
| **S-Bahn Stadtbahn** | `S3, S5, S7, S9` | Hauptbahnhof -> Friedrichstrasse -> Hackescher Markt -> Alexanderplatz -> Jannowitzbruecke | **Elevated viaduct (`+6 to +10 m`, fully visible!)** |
| **S-Bahn Nord-Sued** | `S1, S2, S25, S26` | Oranienburger Strasse -> Friedrichstrasse -> Brandenburger Tor -> Potsdamer Platz | Underground tunnel |
| **U-Bahn** | `U2` (Potsdamer Platz - Stadtmitte - Hausvogteiplatz - Spittelmarkt - Maerkisches Museum - Klosterstrasse - Alexanderplatz - Rosa-Luxemburg-Platz) | SW to NE diagonal | Underground (Kleinprofil) |
| **U-Bahn** | `U5` (Hauptbahnhof - Bundestag - Brandenburger Tor - Unter den Linden - Museumsinsel - Rotes Rathaus - Alexanderplatz) | Straight E-W spine connecting all top landmarks | Underground (Grossprofil) |
| **U-Bahn** | `U6` (Oranienburger Tor - Friedrichstrasse - Unter den Linden - Stadtmitte - Kochstrasse) | N-S along Friedrichstrasse | Underground (Grossprofil) |
| **U-Bahn** | `U8` (Rosenthaler Platz - Weinmeisterstrasse - Alexanderplatz - Jannowitzbruecke) | N-S east flank | Underground (Grossprofil) |
| **MetroTram & Tram** | `M1` (Hackescher Markt - Am Kupfergraben), `M2` (Alexanderplatz - Heinersdorf), `M4` (Hackescher Markt - Alexanderplatz - Greifswalder), `M5` & `M8` (Alexanderplatz - Chausseestrasse - Hauptbahnhof), `M6`, `12` (Am Kupfergraben - Oranienburger Strasse) | Street-level tracks across **Alexanderplatz, Hackescher Markt, Spandauer Vorstadt, Oranienburger Strasse, Invalidenstrasse -> Hauptbahnhof** | **Street-level (fully visible!)** |
| **BVG Buses** | `100` (Reichstag - Brandenburger Tor - Unter den Linden - Dom - Alexanderplatz), `200` (Potsdamer Platz - Leipziger Str. - Fischerinsel - Rotes Rathaus - Alexanderplatz), `300` (Potsdamer Platz - Unter den Linden - Rotes Rathaus - Alexanderplatz), `245` (Hauptbahnhof - Friedrichstrasse), `147`, `M48`, `M85` | Main boulevards & Spree crossings | **Street-level (double-deckers on 100/200/300!)** |
| **Regional & Long-Distance Rail** | `RE1, RE2, RE7, RE8, RB23` + `ICE / IC / EC` | Elevated **Stadtbahn** (Hauptbahnhof -> Friedrichstrasse -> Alexanderplatz) plus subterranean Nord-Sued-Fernbahntunnel at Hauptbahnhof | **Elevated Stadtbahn tracks (fully visible!)** |
| **Spree Sightseeing Boats** | Reederei Stern und Kreisschiffahrt / Riedel | Spree river (Hauptbahnhof -> Friedrichstrasse -> Museumsinsel -> Nikolaiviertel -> Jannowitzbruecke) | Water surface |

### Rolling Stock Dimensions and Liveries (Ready for `train-sets.ts` and Street Vehicles)

Every dimension below is in metres over couplers and rail head:

| Model Key | Fleet / Service | Cars | Total Length | Car Length (Cab / Mid) | Width | Height | Articulated / Current | Livery |
|---|---|---|---|---|---|---|---|---|
| `sbahn-br481` | S-Bahn Berlin BR 481/482 (Half-train *Halbzug* 4 cars; *Vollzug* 8 cars) | `4` (or `8`) | `73.60 m` (4-car) / `147.20 m` (8-car) | `18.40 m` / `18.40 m` | `3.00 m` | `3.59 m` | 2-car pairs, 750 V DC third rail (no pantograph) | Upper ochre `#d9b566`, lower ruby red `#b8252f`, dark charcoal cab mask `#2b2f33` |
| `sbahn-br484` | S-Bahn Berlin BR 483/484 (4-car *Halbzug*) | `4` | `72.76 m` | `~18.2 m` / `~18.2 m` | `2.95 m` | `3.63 m` | Walk-through 4-car unit, third rail | Modernized red `#b8252f` & ochre `#d9b566` with black window band |
| `db-ice-3neo` | DB ICE 3neo (BR 408, already in `train-sets.ts`!) | `8` | `200.72 m` | `25.84 m` / `24.84 m` | `2.92 m` | `3.89 m` | Standard bogies, 15 kV pantographs (cars 2, 5) | Light grey `#f1f2ee`, traffic red stripe `#e2001a` |
| `db-ice-4` | DB ICE 4 (BR 412, 7-car or 12-car) | `7` (or `12`) | `202.0 m` (7-car) / `346.0 m` (12-car) | `29.11 m` / `28.75 m` | `2.85 m` | `4.11 m` | Powercar distributed, pantographs | Light grey `#f1f2ee`, traffic red stripe `#e2001a` |
| `odeg-desiro-hc` | ODEG Siemens Desiro HC (RE1 Stadtbahn) | `4` (or `6`) | `105.25 m` (4-car) / `157.25 m` (6-car) | `26.23 m` (single-deck) / `25.20 m` (double-deck) | `2.82 m` | `4.64 m` | Hybrid single/double-deck, pantographs | Slate grey `#3a3f45`, yellow `#e8b923`, green `#007a4d` accents |
| `db-twindexx` | DB Regio Twindexx Vario / Stadler KISS (RE2/RE7/RE8) | `4` (or `5`) | `~105 m` | `26.8 m` / `26.4 m` | `2.82 m` | `4.63 m` | Double-deck, pantographs | DB Regio traffic red `#c91f28`, light grey doors `#ebedea` |
| `bvg-flexity-f8z` | BVG Flexity Berlin Tram (F8Z 7-module / F6Z 5-module) | `7` (or `5`) | `40.0 m` (F8Z) / `30.8 m` (F6Z) | Articulated low-floor modules | `2.40 m` | `3.63 m` | 100% low-floor articulated, pantograph | BVG Traffic Yellow `#efc319`, white roof `#e4e7ea`, charcoal window band `#1d2126` |
| `bvg-gt6n` | BVG GT6N Tram (M1 / 12 legacy fleet) | `3` | `26.80 m` | Articulated 3-module | `2.30 m` | `3.29 m` | 100% low-floor, pantograph | BVG Traffic Yellow `#efc319`, white roof |
| `bvg-enviro500` | BVG Double-Decker Bus (Lines 100, 200, 300) | `1` (3-axle) | `13.80 m` | Double-deck bus | `2.55 m` | `4.06 m` | 3-axle road vehicle | BVG Traffic Yellow `#efc319`, dark glazed upper/lower window bands |
| `bvg-ubahn-h` | BVG U-Bahn Baureihe H (Grossprofil U5/U6/U8) | `6` | `98.74 m` | `~16.45 m` | `2.65 m` | `3.43 m` | Full walk-through, 750 V third rail | BVG Traffic Yellow `#efc319`, silver/grey roof |
| `bvg-ubahn-ik` | BVG U-Bahn Baureihe IK/JK (Kleinprofil U2) | `4` | `51.64 m` | `~12.91 m` | `2.40 m` | `3.21 m` | Walk-through, 750 V third rail | BVG Traffic Yellow `#efc319`, black front mask |

**Note for Noopolis map implementation:** Just as Amsterdam runs scenery trains along the elevated main line through Centraal Station (`amsterdam-map-trains.ts`) and active trams on street tracks (`amsterdam-map-trams.ts`), Berlin's elevated **Stadtbahn** viaduct carries visible `sbahn-br481`/`sbahn-br484`, `odeg-desiro-hc`, and `db-ice-3neo`/`db-ice-4` through Hauptbahnhof, Friedrichstrasse, Hackescher Markt, and Alexanderplatz, while street-level tracks run BVG yellow `bvg-flexity-f8z` trams (`M1/M4/M5/M8`) and Unter den Linden / Leipziger Strasse run `bvg-enviro500` yellow double-decker buses (`100/200/300`). Underground U-Bahn and Nord-Sued S-Bahn tracks stay hidden below street grade (only their blue `U` and green `S` street-level entrance portals appear).

---

## 6. Night Signature Lights

Amsterdam's night signature is De Wallen red-light windows (`amsterdam-red-light.ts`). Berlin-Mitte has a distinct, multi-layered night signature:

1. **Fernsehturm beacon and sphere:** Red flashing/steady aviation obstruction beacons along the `118 m` antenna mast (`#ff2929`) and cool-white illuminated observation ring (`#dce8f5`), visible from every street in the map.
2. **Illuminated Reichstag glass dome:** Warm-white translucent lantern glow (`#f7e8c4`) radiating through the Foster dome ribs over the dark Tiergarten / Spreebogen edge.
3. **Monumental sandstone uplighting and Spree reflections:** Warm amber architectural floodlighting (`#f4cf88`) on Brandenburger Tor, Berliner Dom, Altes Museum stoa, Konzerthaus, and Rotes Rathaus clock dials, reflecting vertically in the dark Spree water (`#0f1722` between light columns, never washed out).
4. **Warm golden gas-lantern quarters:** Streets in Spandauer Vorstadt and historic residential enclaves glow with soft `2,700 to 3,000 K` amber gas-mantle light (`#ffd982`), contrasting against cleaner `3,500 K` LED boulevard poles along Unter den Linden and Alexanderplatz.
5. **Transit & Kiez beacons:** Illuminated blue `U` cubes (`#0b5294`), green `S` discs (`#006f35`), bright yellow BVG Haltestelle boxes (`#efc319`), glowing yellow Flexity tram interiors gliding across Alexanderplatz/Hackescher Markt, and warm ground-floor `Spaeti` / cafe windows along Oranienburger Strasse, Torstrasse, and Hackescher Markt.

---

## 7. Climate Normals (DWD Berlin-Tempelhof, 1991-2020)

Primary source computed directly from the Deutscher Wetterdienst (DWD) Climate Data Center (CDC) archive for **Berlin-Tempelhof** (DWD Station ID `00433`, WMO `10384`, elevation `48 m`, 4 km south of Mitte):
- Daily KL series (`tageswerte_KL_00433_19480101_20251231_hist.zip`), 1991 to 2020.
- Hourly wind (`stundenwerte_FF_00433_19740101_20251231_hist.zip`), 1991 to 2020 (`N = 10,866` days).
- Hourly precipitation (`stundenwerte_RR_00433_19950901_20251231_hist.zip`), 1996 to 2020 (`>= 0.1 mm/h`).
- Daily weather phenomena (`wetter_tageswerte_00433_19490101_20081031_hist.zip`), 1991 to 2008 (`NEBEL = 1`, station airport fog record ended Oct 2008).

| Month | T mean (C) | T max (C) | T min (C) | Daily Range (C) | Rain days (>=0.1 mm) | Rain (mm) | Rain hours (1996-2020) | Fog days (1991-2008) | Wind (m/s) | Humidity (%) | Sun (h) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Jan | 1.2 | 3.6 | -1.4 | 4.9 | 16.3 | 47.7 | 92.4 | 1.9 | 4.32 | 84.4 | 51.1 |
| Feb | 2.1 | 5.1 | -0.8 | 5.9 | 14.2 | 36.0 | 73.5 | 1.3 | 4.27 | 79.6 | 74.0 |
| Mar | 5.2 | 9.0 | 1.4 | 7.7 | 14.1 | 40.5 | 73.8 | 1.9 | 4.22 | 73.7 | 123.7 |
| Apr | 10.3 | 15.1 | 5.2 | 10.0 | 10.6 | 29.3 | 43.4 | 0.8 | 3.84 | 64.8 | 191.9 |
| May | 14.7 | 19.6 | 9.3 | 10.4 | 12.7 | 51.2 | 51.8 | 0.7 | 3.65 | 64.8 | 226.5 |
| Jun | 18.0 | 23.1 | 12.8 | 10.3 | 13.0 | 58.5 | 47.7 | 0.3 | 3.60 | 64.3 | 230.1 |
| Jul | 20.2 | 25.2 | 15.1 | 10.1 | 13.3 | 71.7 | 58.7 | 0.2 | 3.49 | 64.8 | 236.6 |
| Aug | 19.7 | 24.9 | 14.7 | 10.2 | 12.9 | 58.1 | 43.2 | 0.5 | 3.29 | 66.2 | 221.3 |
| Sep | 15.2 | 19.9 | 10.9 | 9.0 | 11.4 | 46.6 | 50.9 | 1.6 | 3.37 | 73.6 | 166.6 |
| Oct | 10.2 | 14.0 | 6.6 | 7.4 | 13.8 | 43.9 | 70.0 | 2.9 | 3.55 | 80.8 | 115.0 |
| Nov | 5.4 | 8.0 | 2.7 | 5.2 | 14.7 | 41.7 | 74.9 | 3.8 | 3.70 | 86.1 | 54.5 |
| Dec | 2.3 | 4.4 | -0.1 | 4.5 | 16.7 | 44.2 | 90.8 | 2.3 | 4.10 | 85.9 | 41.3 |
| **Year** | **10.4** | **14.3** | **6.4** | **8.0** | **163.7** | **569.3** | **771.1** | **18.2** | **3.78** | **74.1** | **1732.6** |

- **Wind direction sectors (1991-2020 daily vector mean):** `N 5.8%`, `NE 7.0%`, `E 13.8%`, `SE 10.2%`, `S 10.9%`, `SW 18.1%`, `W 22.9%`, `NW 11.3%`.
- **Prevailing flow for `ClimatePreset`:** `prevailing = 260` degrees (W/WSW, shifted clockwise from Amsterdam's `235` degrees SW, with a notable secondary easterly blocking peak at `13.8%`).
- **Key contrast vs Amsterdam (`weather-climate.ts`):**
  - More continental: colder winter (`1.2 C` Jan vs `3.8 C`), warmer summer (`20.2 C` Jul vs `18.1 C`), wider diurnal swing (`10.4 C` May vs `9.2 C`), higher day-to-day temperature anomaly (`~3.1 C` vs `2.6 C`).
  - Markedly drier: `569 mm` / `164` rain days per year vs Amsterdam's `850 mm` / `189` rain days; stronger summer convective peak (July `71.7 mm` vs April `29.3 mm`).
  - Calmer winds (`3.8 m/s` annual mean vs `5.1 m/s`) and roughly half as many fog days (`18.2 d/yr` vs `37 d/yr`, peaking in Oct-Nov).
- **Build-step note:** Run the 10-year WGEN calibration loop (`docs/weather.md`) to fit `fronts`, `frontHours`, `frontRate`, `cells`, `cellRate`, `convection`, `drizzle`, `fog`, and `range` to the table above and add `berlinClimate` to `packages/model/src/project/weather-climate.ts`.

---

## 8. Street Furniture, Lamps, Paving, and Facade Materials

### Street Lamps (Berlin Gas Lanterns and Electric Masts)
1. **Aufsatzleuchte (BAMAG U7):** Most common surviving Berlin gas lantern (`~4.0 m` light point height). Smooth steel or cast-iron post, green enamel hood (`#6e8c6b`, RAL 6011), lyre fork, clear teardrop glass globe housing 4 warm incandescent gas mantles (`2,700-3,000 K`, `#ffd982`). See `references/08-berlin-gas-lantern.jpg`.
2. **Schinkelleuchte (Modellleuchte):** Historic 19th-century ornamental cast-iron clustered-pier mast (`Buendelpfeilermast`, dark iron-green `#3a4b46`), hexagonal/square glazed lantern crown at `3.5 to 4.0 m`, 4 mantles (used around historic squares, Unter den Linden historic candelabras, Nikolaiviertel, Museumsinsel).
3. **Reihenleuchte (BAMAG U13H):** 1950s linear gas fixture mounted on bent Berlin steel mast (`Berliner Mast`) at `4.5 to 5.0 m` on residential side streets.
4. **Haengeleuchte / Bogenleuchte (BAMAG A11/A21):** Pendant gas lantern hung from a curved swan-neck or gallows mast (`5.0 to 6.0 m` height) projecting over wider streets.
5. **Modern boulevard LED masts:** Tall silver-anodized twin or angled poles (`8 to 10 m`, `3,500 K`) along Unter den Linden, Alexanderplatz, and Regierungsviertel (visible in `references/03-fernsehturm.jpg`).

### Signature Berlin Street Furniture
- **Berliner Gehwegplatten:** Iconic 3-band sidewalk grammar: central walkway of `35 cm x 35 cm` square concrete slabs (`#cfc9bc`) framed on both facade and curb edges by small granite `Mosaikpflaster` cobbles (`#968f83`), with granite curbs.
- **BVG Haltestelle:** Yellow pole (`#efc319`) topped with the circular green-rimmed `H` disc (`#1c6b42`) and yellow timetable vitrine (`references/17-bvg-tram-alexanderplatz.jpg`).
- **U-Bahn & S-Bahn portals:** Illuminated dark-blue `U` cube signs (`#0b5294`) on steel frames over stairs (`references/17-bvg-tram-alexanderplatz.jpg`) and green `S` roundels (`#006f35`).
- **Litfasssaeule:** Cylindrical poster pillar (`~1.1 m` diameter, `~3.2 m` tall) with dark green/grey domed cap on major corners.
- **Ampelmann:** East Berlin pedestrian traffic signal icons (hatted green walking / red outstretched-arms figures) retained across Mitte crossings.
- **Wall AG glass bus/tram shelters** and **Berliner BSR orange litter bins** (`#e85d1a`, distinctive modern street accent) plus **blue/green cast-iron water pumps (`Strassenbrunnen`)** in residential streets.
- **Street trees:** Primarily small-leaved and large-leaved **Linden (`Tilia`)** along Unter den Linden and avenues, plus plane trees (`Platanus`) and maples (`Acer`) in mosaic-kerbed tree pits.

### Existing Berlin Skin Audit (`packages/builder/src/worlds/engines/street/layout/skin-berlin*.ts`)
Noopolis already includes a generic `berlin` skin (`packages/registry/skins/berlin/entry.json`, `skin-berlin.ts`, `skin-berlin-streetscape.ts`) with:
- Warm Altbau stucco, terracotta mansards, dormers, Spaeti awnings, Hinterhof plots, Berliner Gehwegplatten, BVG totems/Haltestellen, and a swan-neck Berlin lamp.
- **What real-map Berlin must add/adjust:**
  1. Expand facade material palette for real OSM footprints: muted stone-grey Altbau stucco (`#b6ada1`), pale Prussian sandstone (`#cfc5b1`), red clinker brick (`#a94932`), washed-aggregate GDR Plattenbau slabs (`#bdbab2`), and modern steel-glass (`#5f7c8a`).
  2. Deepen Spree water colour from `#578e96` to `#34565a` (day) / `#0f1722` (night) for realistic dark night reflections.
  3. Add BAMAG U7 `Aufsatzleuchte` and `Schinkelleuchte` lamp variants alongside modern boulevard poles.
  4. Wire `transport.train.trains` in `packages/registry/skins/berlin/entry.json` to `sbahn-br481`, `odeg-desiro-hc`, `db-ice-3neo`/`db-ice-4`, and `db-twindexx` (currently empty in `entry.json`).
