# Paris Research Pack for Noopolis

Target bar: match the Amsterdam real-city world in `noopolis/docs/city-fidelity.md` (baked once from OpenStreetMap, bespoke landmarks inside and out, local housing typologies with seeded room programs, real transport fleets and liveries, measured photo colours, calibrated climate normals, and strict load budgets: first map under 0.7 s, first live tick under 1.5 s, no main-thread task over 50 ms at 1x, compiled Simfile under 1 MB).

---

## 1. Proposed Extent, Origin, and Budget Sizing

### Benchmark vs. Amsterdam

| Metric | Amsterdam (shipped) | Paris Primary (`Core + Gare de Lyon`) | Paris Tight Fallback (`Core`) |
|---|---|---|---|
| Origin (lat, lon) | `52.37310, 4.89290` (Dam Square) | `48.85341, 2.34880` (Point Zero, Parvis Notre-Dame) | `48.85341, 2.34880` |
| Bounding box (S, W, N, E) | `52.3550, 4.8720, 52.3850, 4.9280` | `48.8405, 2.3280, 48.8685, 2.3775` | `48.8430, 2.3280, 48.8685, 2.3720` |
| Metric span (E-W x N-S) | 3,682 m x 3,110 m (11.45 km2 bbox) | 3,629 m x 3,114 m (11.30 km2 bbox) | 3,226 m x 2,836 m (9.15 km2 bbox) |
| Scene unit (`UNIT`) | 2.4 m / unit | 2.4 m / unit | 2.4 m / unit |
| OSM buildings + parts | 17,292 (clipped to Singelgracht) | 15,645 (13,331 shells + 2,314 parts) | 13,109 (10,989 shells + 2,120 parts) |
| OSM highway ways | 7,072 (baked) | 22,868 (raw Overpass count) | 18,927 (raw Overpass count) |
| OSM mapped trees | 5,275 (baked) | 13,462 (raw Overpass count) | 11,280 (raw Overpass count) |
| OSM railway ways | 1,005 (baked) | 539 (raw Overpass count) | 320 (raw Overpass count) |

*(Raw Paris counts verified via Overpass `out count;` queries on 2026-12-06.)*

### Primary Recommendation: Historic Core + Gare de Lyon (`48.8405, 2.3280, 48.8685, 2.3775`)

- **Origin:** Point Zero des routes de France on the Parvis Notre-Dame (`48.85341 N, 2.34880 E`), France's official road origin.
- **Coverage:** Both Seine banks, all of Ile de la Cite and Ile Saint-Louis, the Palais du Louvre (Cour Carree, Cour Napoleon, Richelieu and Denon wings up to the Tuileries east border), Palais-Royal, Pont Neuf, Conciergerie, Sainte-Chapelle, Notre-Dame, Chatelet-Les Halles, Saint-Eustache, Hotel de Ville, Centre Pompidou, the full Marais (3e and 4e), Place des Vosges, Place de la Bastille, the Latin Quarter (Sorbonne, Pantheon, Jardin des Plantes edge, Saint-Germain-des-Pres, Institut de France, north edge of Jardin du Luxembourg), plus **Gare de Lyon** and **Gare d'Austerlitz** in the southeast corner.
- **Why include Gare de Lyon:** Matching Amsterdam's exact physical span (3.63 km x 3.11 km vs. 3.68 km x 3.11 km) still keeps total building polygons below Amsterdam (15,645 vs. 17,292) because Parisian courtyard blocks are larger than narrow Dutch canal-house lots. Including Gare de Lyon (and Gare d'Austerlitz across the Seine) provides real above-ground main-line railway tracks, TGV/Transilien platforms, and Belle Epoque iron-and-glass train sheds, directly fulfilling checklist item 5.3 ("Main station built with platforms, sheds and correct contrast so trains read clearly") without faking surface rail in central Paris where Metro and RER run underground.
- **Critical baking caveat (budget risk):** Paris OSM has ~3x Amsterdam's raw highway ways (22,868) and ~2.5x its trees (13,462) because City of Paris open data imported granular sidewalk micro-ways, crossings, and individual street trees. To stay under the 1 MB Simfile and 50 ms task budgets, the Paris bake script should:
  1. Clip to an organic urban boundary (e.g., Grands Boulevards / Boulevard Saint-Germain / Rue des Saints-Peres / Boulevard Richard-Lenoir / Gare de Lyon throat), analogous to Amsterdam's Singelgracht clip.
  2. Filter separate sidewalk micro-segments where the parent road already carries sidewalk flags, and simplify collinear way vertices.
  3. Thin or LOD-bucket densely packed park trees if the baked JSON approaches Amsterdam's 2.15 MB uncompressed ceiling.
- **Tight fallback:** If raw way/tree density pushes the baked file over budget, trim SE to `48.8430, 2.3280, 48.8685, 2.3720` (3.23 km x 2.84 km, 13,109 buildings+parts), using Chatelet-Les Halles / Canopee as the main transit hub and accepting no surface main-line train shed.

### Why the Eiffel Tower Is Outside (and Alternative Extent)

- The **Eiffel Tower** sits at `48.8584 N, 2.2945 E` (3,981 m west of Point Zero). Including both the Eiffel Tower and the Marais/Bastille would require an E-W span of ~6.2 km (~20 km2), roughly doubling building count and breaking the 1 MB Simfile and 0.7 s load budgets.
- **Alternative extent if the Eiffel Tower is mandatory ("Seine Monumental West Corridor"):**
  - Bounding box: `48.8460, 2.2900, 48.8710, 2.3560` (4,838 m E-W x 2,780 m N-S, 13.45 km2), clipped tightly to a ~1.8 km wide ribbon along the Seine (roughly ~8.5 km2 clipped).
  - Gains: Eiffel Tower, Champ de Mars, Pont Alexandre III, Invalides, Place de la Concorde, Tuileries, Musee d'Orsay, Louvre, Pont Neuf, Ile de la Cite, Notre-Dame, Hotel de Ville, Pompidou.
  - Loses: Ile Saint-Louis east tip, eastern Marais, Place des Vosges, Bastille, Pantheon, and Gare de Lyon (no surface main-line terminal with train sheds).

---

## 2. Arrondissements and Quartiers to Name

Paris uses 20 arrondissements, each subdivided into 4 official administrative quartiers (80 total). Since 2020, the 1er to 4e are grouped administratively as **Paris Centre**, though all historical arrondissement and quartier names remain the everyday geographic vocabulary.

| Arrondissement | Official Administrative Quartiers in Extent | Everyday / Vernacular Neighbourhood Names |
|---|---|---|
| **1er (Louvre)** | Saint-Germain-l'Auxerrois, Halles, Palais-Royal, Place-Vendome (east edge) | Le Louvre, Les Halles, Chatelet, Palais-Royal, Ile de la Cite (west) |
| **2e (Bourse)** | Vivienne (south), Mail, Bonne-Nouvelle, Gaillon (SE edge) | Montorgueil, Sentier, Bourse |
| **3e (Temple)** | Arts-et-Metiers, Enfants-Rouges, Archives, Sainte-Avoye | Haut-Marais, Beaubourg (north) |
| **4e (Hotel-de-Ville)** | Saint-Merri, Saint-Gervais, Arsenal, Notre-Dame | Le Marais, Ile de la Cite (east), Ile Saint-Louis, Bastille (west), Hotel de Ville |
| **5e (Pantheon)** | Saint-Victor, Jardin-des-Plantes, Val-de-Grace (north), Sorbonne | Quartier Latin, Saint-Michel, Montagne Sainte-Genevieve, Mouffetard (north) |
| **6e (Luxembourg)** | Monnaie, Odeon, Saint-Germain-des-Pres, Notre-Dame-des-Champs (NE edge) | Saint-Germain-des-Pres, Odeon, Luxembourg |
| **11e (Popincourt)** | Roquette (SW edge), Saint-Ambroise (SW edge) | Bastille (east) |
| **12e (Reuilly)** | Quinze-Vingts, Bercy (NW edge) | Gare de Lyon, Bastille (south), Viaduc des Arts |
| **13e (Gobelins)** | Salpetriere (north edge) | Gare d'Austerlitz |

---

## 3. Top Bespoke Landmarks (Exterior + Interior Programs)

Each landmark below maps directly to Noopolis's `MapLandmark` / `LandmarkPlan` pattern (bespoke exterior massing from OSM parts + named interior floors, halls, and fixtures inside walls).

### 1. Cathedrale Notre-Dame de Paris (`48.8530 N, 2.3499 E`)
- **Dimensions:** Length 128 m, transept width 48 m (west facade width 43.5 m), footprint ~4,800-5,500 m2. West twin towers 69 m, nave vault 33 m (exterior roof ridge ~43 m), Viollet-le-Duc spire (fleche, restored 2024) 96 m.
- **Materials & exterior:** Pale warm Lutetian limestone (freshly cleaned bright cream-buff post-2024 restoration), lead-sheathed nave roof and oak-framed spire, flying buttresses along choir and nave, three deeply recessed sculpted west portals, Gallery of Kings, 9.6 m west rose window and 13 m north/south transept roses.
- **Interior program (1 main ground storey + triforium/tower markers):**
  - Central hall: five-aisled Gothic nave (12 m central span) running west-to-east from the Great Organ (under the west towers) through the crossing and choir to the high altar and ambulatory.
  - Perimeter rooms/chapels: ambulatory chapels, Treasury / Sacristy (south side), Chapter room, Baptistery, Visitors' desk.
  - Fixtures: cylindrical arcade piers (two rows per side), choir stalls, high altar, organ loft at west end, chair rows in nave, rose window glow panels at dusk.

### 2. Sainte-Chapelle (`48.8554 N, 2.3450 E`)
- **Dimensions:** Exterior length 36 m, width 17 m, overall height 42.5 m (spire reaches ~75 m above ground, ~33 m above roof ridge). Two stacked chapels: lower chapel vault 7 m, upper chapel vault 20.5 m (interior upper nave ~20.5 m x 10.7 m).
- **Materials & exterior:** Lutetian limestone buttresses, dark slate pitched roof, slender gilded-trim lead/cedar flèche spire, fifteen 15 m tall stained-glass lancets + western rose window, tucked inside the Palais de Justice courtyard.
- **Interior program (2 storeys):**
  - Ground floor (Lower Chapel / Chapelle Basse): low vaulted parish hall with blue-and-gold fleur-de-lis columns, souvenir/ticket vestibule, side alcoves.
  - Upper floor (Upper Chapel / Chapelle Haute): soaring single-aisle reliquary hall ringed by floor-to-vault deep-blue and ruby stained-glass bays, painted gold-star midnight-blue vault, elevated altar canopy (baldaquin) at east apse, apostle statues along piers.

### 3. Palais du Louvre and Pyramide du Louvre (`48.8606 N, 2.3376 E`)
- **Dimensions:**
  - **Palace complex:** Cour Carree ~160 m x 160 m square court; overall U-shaped complex along Rue de Rivoli (Richelieu wing) and the Seine (Denon wing / Grande Galerie ~440 m long) spanning ~680 m E-W x ~230 m N-S. Cornice height 20-25 m, Second Empire corner pavilions (Pavillon de l'Horloge, Richelieu, Denon, Sully) rising to 32-40 m.
  - **Pyramide du Louvre:** Square base 35.4 m x 35.4 m (1,000+ m2 footprint), height 21.64 m, 51-degree slope, flanked by three smaller 5 m pyramidions and triangular reflecting pools in the Cour Napoleon.
- **Materials & exterior:** Dressed honey-buff Lutetian limestone, steep dark-grey Angers slate mansard roofs with dormer pediments and gilt crests; Pyramid in ultra-clear low-iron laminated glass (673 diamond/triangle panes) on a slender brushed-steel tension frame.
- **Interior program (3 main levels, focused on the Pyramid lobby + Sully/Denon/Richelieu core):**
  - Under-Pyramid Hall Napoleon (concourse level): central sunlit reception hall, ticket desks, bookshop, corridors radiating to the three wings.
  - Ground / Entresol: Cour Marly and Cour Puget sculpture courts (glass-roofed), Medieval Louvre moat gallery, Egyptian & Greek Antiquities.
  - 1st Floor (Piano Nobile): Grande Galerie (long linear picture gallery along the Seine), Salle des Etats (Mona Lisa hall), Galerie d'Apollon (gilded vaulted crown-jewels hall), Daru Staircase landing.

### 4. Hotel de Ville de Paris (`48.8565 N, 2.3522 E`)
- **Dimensions:** Main west facade 143 m long (facing the pedestrian Place de l'Hotel-de-Ville), depth ~85 m, main cornice 18.8 m, steep pavilion roofs ~35 m, central clock campanile 50 m.
- **Materials & exterior:** Neo-Renaissance cream-grey Lutetian limestone with 136 facade niches/statues, tall steep blue-grey slate mansard roofs, gilded roof cresting and dormer finials, central circular clock face, broad granite-paved forecourt plaza.
- **Interior program (3 storeys around three inner courtyards):**
  - Ground floor: Grand Vestibule, Salle Saint-Jean (exhibition hall), administrative offices, guard room, courtyard loggias.
  - 1st Floor (Etage de Reception): Salle des Fetes (50 m x 13 m x 13 m gilded ballroom inspired by Versailles Hall of Mirrors), Council Chamber (Salle du Conseil de Paris), Salon des Arcades, Mayor's Cabinet.
  - 2nd Floor: Municipal archives, committee meeting rooms, press gallery.

### 5. Pont Neuf (`48.8571 N, 2.3414 E`)
- **Dimensions:** Total length 238 m (in two curved/angled masonry spans separated by the western prow of Ile de la Cite: Grand Bras north 154 m with 7 arches, Petit Bras south 78 m with 5 arches), width 22 m (12 m carriageway + two 5 m raised stone sidewalks), deck 5-8 m above mean Seine water level.
- **Materials & exterior:** Pale Lutetian limestone voussoirs and cutwaters, 381 sculpted stone mascarons under the cornice, semicircular pedestrian bastions (demi-lunes) with carved stone benches above every pier, bronze equestrian statue of Henri IV at the central Square du Vert-Galant spur, heritage iron candelabras.
- **Program:** Exterior monumental bridge landmark (walkable sidewalks, demi-lune lookout pockets, roadway lanes, river navigation arches beneath for Seine boats).

### 6. Centre Pompidou (`48.8606 N, 2.3522 E`)
- **Dimensions:** Length 166 m (N-S along Rue Beaubourg), width 60 m (48 m structural bays + exterior circulation/services exoskeleton), height 42 m on Rue Beaubourg / 45.5 m from the sunken Piazza Georges-Pompidou. 6 above-ground gallery floors (~7,500 m2 floor plate each).
- **Materials & exterior:** Inside-out high-tech steel exoskeleton painted white (gerberettes and cross-bracing) with colour-coded exposed service ducts: **blue** (HVAC / air), **green** (water pipes), **yellow** (electrical), **red** (vertical circulation: exterior glazed caterpillar escalator tubes climbing the west Piazza facade).
- **Interior program (open-plan flexible plates across levels 0-5):**
  - Ground / Forum (Level 0): double-height public atrium, ticket desk, bookshop, cinema access.
  - Levels 1-3: BPI public reference library (long reading tables, stacks, study booths).
  - Levels 4-5: Musee National d'Art Moderne (modular white-wall exhibition galleries, sculpture terrace facing west toward Eiffel Tower and Sacre-Coeur).

### 7. Conciergerie / Palais de la Cite (`48.8559 N, 2.3455 E`)
- **Dimensions:** Riverfront facade along Quai de l'Horloge ~120 m long, depth ~70 m into the Palais de Justice block. Three cylindrical medieval riverside towers (Tour Cesar, Tour d'Argent, Tour Bonbec) ~35-40 m tall; northeast square clock tower (Tour de l'Horloge) 47 m tall with France's oldest public clock (1370).
- **Materials & exterior:** Weathered grey-buff medieval limestone masonry, conical dark slate witch-hat roofs on the round towers, gilded blue-and-gold Renaissance clock surround on the Tour de l'Horloge, Gothic mullioned windows.
- **Interior program (2 storeys):**
  - Ground floor: **Salle des Gens d'Armes** (69 m x 23 m x 8.5 m four-aisled rib-vaulted Gothic hall, largest surviving medieval secular hall in Europe), medieval kitchens (4 corner fireplaces), Rue de Paris corridor, Revolutionary prison cells (Marie-Antoinette's chapel/cell), Cour des Femmes courtyard.
  - Upper floor: Palais de Justice courtroom halls (Salle des Pas Perdus / Cour d'Assises).

### 8. Eglise Saint-Eustache (`48.8634 N, 2.3451 E`)
- **Dimensions:** Length 105 m, width 43 m, interior vault height 33.45 m (slightly taller than Notre-Dame's nave), exterior ridge ~42 m, single completed classical west bell tower ~44 m.
- **Materials & exterior:** Warm buff limestone blending Gothic vertical volume and flying buttresses with Renaissance classical pilasters and rounded arches, dark copper-patina/slate roof, classical pedimented west front facing Rue du Jour / Jardin Nelson-Mandela.
- **Interior program (1 main storey):**
  - Central hall: soaring Gothic-plan nave flanked by double side aisles and 24 side chapels, monumental Van den Heuvel pipe organ (8,000 pipes) at the west entrance, choir and Lady Chapel at the east apse.
  - Fixtures: tall composite piers, choir stalls, nave seating, chapels (including Keith Haring triptych chapel), concert stage area at crossing.

### 9. Gare de Lyon (`48.8443 N, 2.3735 E`) [Primary Extent Main Station]
- **Dimensions:** Headhouse facade along Place Louis-Armand ~100 m wide; **Tour de l'Horloge** (belfry) 67 m tall (four 6.4 m illuminated clock dials); Hall 1 & Hall 2 twin iron-and-glass curved train sheds spanning ~220 m long x ~95 m combined width (~22 m vault crown) sheltering surface tracks (A-N and 5-23).
- **Materials & exterior:** Ornate Belle Epoque dressed limestone facade with monumental arched windows, zinc/slate domes, gilded clock hands, pale blue-grey painted riveted steel arches and glazed clerestory skylights over the platforms (directly analogous to Amsterdam Centraal's `amsterdam-map-sheds.ts` glass vaults).
- **Interior program:**
  - Concourse level: Hall 1 Grand Concourse (Salle des Fresques), ticket offices, concourse shops, buffer stops leading onto surface TGV platforms.
  - 1st Floor: **Le Train Bleu** restaurant (gilded Belle Epoque dining hall overlooking Hall 1).
  - Lower level (symbolic link): access stairs to RER A/D and Metro 1/14.

### 10. Forum des Halles / La Canopee (`48.8619 N, 2.3470 E`) [Fallback Hub / Bonus Landmark]
- **Dimensions:** Length ~140 m, width 80-96 m, height 14 m above ground (24 m clear span over the sunken patio).
- **Materials & exterior:** Sweeping organic translucent amber-gold tinted glass-and-steel louver canopy (18,000 glass scales) floating above two limestone/concrete pavilion wings and the sunken Patio Pina-Bausch, bordered on the west by the Jardin Nelson-Mandela.
- **Interior program:** Sunken open-air patio, covered cultural wings (Conservatory, Hip-Hop Centre, Mediatheque), retail concourse, and escalators descending to Chatelet-Les Halles (Europe's busiest underground RER/Metro hub).

---

## 4. Housing Typologies, Era Rules, and Room Programs

Analogous to `amsterdam-homes.ts` and `skin-amsterdam-interiors.ts`, Parisian residential buildings are classified deterministically by OSM `start_date` and footprint geometry (`orientedBox` width, courtyard hole presence, storey count), never randomly per render.

### Era & Geometry Classification Rules

| Typology | OSM `start_date` Rule | Geometry Fallback (when `start_date` missing) | Typical Height / Storeys |
|---|---|---|---|
| **Hotel particulier** | `1550 <= year <= 1795` AND (has courtyard hole OR footprint > 350 m2) | Marais / Ile Saint-Louis / Saint-Germain lots with inner courtyard ring + `storeys` 2-4 | 11-16 m (2-4 floors) |
| **Faubourg / Pre-Haussmann** | `year < 1850` (not hotel particulier) | Narrow street frontage (`short <= 12 m`, ~5 units) or irregular pre-1850 parcel without mansard | 12-18 m (4-5 floors) |
| **Haussmann immeuble de rapport** | `1850 <= year <= 1914` | Courtyard or perimeter block, 5-7 storeys, roof shape `mansard` or eave ~17-21 m | 18-25 m (6-7 floors) |
| **Post-Haussmann / Art Deco / HBM** | `1915 <= year <= 1945` | Brick/stone perimeter block with bow-windows or stepped attic | 20-26 m (6-8 floors) |
| **Modern / Plain flat fallback** | `year > 1945` or tiny footprint (< 2 cells/floor) | Generic Paris apartment flats | Varies |

### Architectural & Room Programs

#### A. Haussmann Immeuble de Rapport (1850-1914)
Governed by the **1859 decree** (and 1884/1902 revisions): cornice height matched street width up to **20 m** on boulevards >= 20 m wide (17.55 m on narrower streets), capped by a **45-degree sloped mansard roof** in grey zinc or slate (~24-25 m ridge).
- **Floor 0 (Rez-de-chaussee) + Entresol:** Thick rusticated limestone piers, arched shopfronts (boutiques, boulangeries, cafes) and a low-ceilinged mezzanine (entresol, ~2.4 m) for shopkeepers' offices/storage, plus the main double carriage door (porte cochere) leading through a tiled hallway to the loge de concierge and inner courtyard.
- **Floor 1 (1er etage, above entresol) or Floor 2 (2e etage = Etage Noble):** The prestige floor before elevators. Tallest ceilings (**3.2-3.8 m**), floor-to-ceiling French windows, continuous ornate wrought-iron balcony. Room sequence from the grand landing: entry vestibule (entree), double reception rooms **en enfilade** on the street side (Grand Salon + Petit Salon / Salle a Manger), study/library, courtyard-side master bedrooms, bathroom, and a kitchen at the rear linked to the **escalier de service** (back stairs).
- **Floors 3-4:** Bourgeois apartments with progressively lower ceilings (2.8-3.1 m), individual window guardrails (garde-corps) instead of continuous balconies, same salon-on-street / bedrooms-and-kitchen-on-court plan.
- **Floor 5:** Secondary continuous wrought-iron balcony (for facade proportioning), slightly lower ceilings (~2.6-2.8 m), smaller apartments.
- **Floor 6 (Combles / Chambres de bonne):** Under the 45-degree zinc mansard roof, reached by the narrow rear service stair. Row of tiny single rooms (9-14 m2, sloped ceilings ~2.1-2.3 m) off a central corridor with dormer windows (lucarnes) and a shared hall WC/water point.
- **Interior finish (`InteriorFinish`):** Warm honey oak **parquet Point de Hongrie** (`#b28352`) in salons/bedrooms, white-and-black cabochon limestone tiles (`#e9e4d7` / `#2c2c2b`) in the porte-cochere vestibule, cream-white plaster walls with mouldings (`#f2eee4`), marble fireplaces, grey-white tiles in kitchen/bath.

#### B. Faubourg / Pre-Haussmann Townhouse (1600-1850)
Common in the Marais, Ile Saint-Louis, Rue Montorgueil, and the Latin Quarter.
- **Exterior:** Narrower 6-12 m frontage, rendered lime plaster or dressed limestone, tall wooden shutters (persiennes, grey-blue or pale cream), steep pitched slate or dark clay-tile roofs, iron fanlights over arched street doors.
- **Room program:** Ground floor workshop/boutique + narrow covered passage (couloir) to a tiny paved inner court; steep spiral or dog-leg timber staircase in the rear corner; upper floors with 1-2 compact flats per floor (front living room with exposed ceiling beams / poutres apparentes, compact kitchen alcove, rear bedroom, WC on half-landing), top floor garret/attic under sloped rafters.
- **Interior finish:** Wide aged oak floorboards (`#8e6540`) or terracotta tomettes (`#9c563b`), exposed dark timber beams (`#4f3827`), off-white lime plaster (`#ece6d8`).

#### C. Hotel Particulier (1600-1789, Marais & Ile Saint-Louis)
Aristocratic mansion laid out **entre cour et jardin** (e.g., Hotel de Sully, Hotel Carnavalet, Hotel de Soubise, Hotel Lambert).
- **Exterior:** Monumental street screen wall with a grand arched porte cochere, symmetrical stone/brick wings (Place des Vosges / Louis XIII brick-and-limestone quoining or classical all-limestone), high-pitched slate pavilion roofs with stone dormers.
- **Room program:**
  - Street wing / side wings (communs): carriage house, stables/storage, concierge lodge, offices.
  - Main block (corps de logis) across the paved **cour d'honneur**: ground-floor Grand Vestibule and monumental stone **Escalier d'Honneur**, garden-facing Salon d'Hiver and Salle a Manger; 1st floor (bel etage) grand **Salons de Parade** (boiseries/panelling, tall French windows overlooking the formal parterre garden), Chambre de Parade, Cabinet/Library; attic floor for staff/archives.
- **Interior finish:** Versailles pattern oak parquet (`#9c6e42`), checkered cream-and-slate stone vestibule (`#e4ded0` / `#55595c`), pale painted boiseries (`#e8e2d3`) with gilt trim (`#c8a44a`), carved limestone fireplaces.

---

## 5. Transport: Lines, Rolling Stock, Dimensions, and Liveries

### A. Paris Metro (Lines inside the Primary Extent)
All five core lines run **underground** throughout this historic extent (note: Line 5 crosses the Seine above ground on the Viaduc d'Austerlitz right at the SE edge of the Gare de Lyon/Austerlitz extent, offering one real surface Metro crossing!). Above ground, Metro presence is marked by Hector Guimard / standard M-sign entrances, station exits, and optional underground alignment overlays.

| Line | Key Stations in Extent | Rolling Stock | Cars | Train Length | Car Width | Height | Wheel Type | Livery |
|---|---|---|---|---|---|---|---|---|
| **Line 1** (yellow `#FFCD00`) | Louvre-Rivoli, Chatelet, Hotel de Ville, Saint-Paul, Bastille, Gare de Lyon | **MP 05** (automated) | 6 | 90.28 m (15.04 m/car) | 2.45 m | 3.48 m | Rubber-tyre | White body, RATP jade-green (`#00AA91`) lower band & doors, dark charcoal window band |
| **Line 4** (magenta `#CF009E`) | Les Halles, Chatelet, Cite, Saint-Michel, Odeon | **MP 14 CA** + **MP 05** + **MP 89 CA** (automated) | 6 | 90.2 m (15.04 m/car) | 2.45 m | 3.47 m | Rubber-tyre | IDFM livery: white body, silver-grey base, **IDFM sky-blue** (`#6EC4E8`) front/door accents, dark window mask |
| **Line 7** (pink `#FA9ABA`) | Palais Royal, Pont Neuf, Chatelet, Pont Marie, Sully-Morland, Jussieu | **MF 77** (renovated IDFM) | 5 | 77.5 m (~15.48 m cab / 15.12 m trailer) | 2.46 m | 3.46 m | Steel-wheel | Renovated IDFM white + sky-blue + silver-grey (legacy: white + RATP jade green) |
| **Line 11** (brown `#8D5E2A`) | Chatelet, Hotel de Ville, Rambuteau, Arts et Metiers | **MP 14 CC** (driver-operated) | 5 | 75.2 m (15.04 m/car) | 2.45 m | 3.47 m | Rubber-tyre | IDFM white + sky-blue + dark charcoal window band |
| **Line 14** (purple `#62259D`) | Pyramides, Chatelet, Gare de Lyon | **MP 14 CA** (automated) | 8 | 120.3 m (15.04 m/car) | 2.45 m | 3.47 m | Rubber-tyre | IDFM white + sky-blue + silver-grey, continuous full-train gangway |

*(Edge lines touching the perimeter: Line 5 MF 01 [5 cars, 75.6 m, steel-wheel] crossing Viaduc d'Austerlitz; Line 8 MF 77 at Bastille; Line 10 MF 67 [5 cars, 75.1 m] at Odeon/Cluny/Jussieu/Gare d'Austerlitz.)*

### B. RER Suburban Express Lines
- **RER A** (red `#E3051C`, Chatelet-Les Halles & Gare de Lyon): **MI 09** double-deck dual-voltage EMU. **5 cars**, length **112 m** (224 m coupled double-set; ~22 m/car), width **2.90 m**, height **4.32 m**. Livery: white/silver-grey body, dark charcoal upper/lower window bands, bright carmine-red doors (`#C8102E`) and RATP jade-green / IDFM blue nose accents.
- **RER B** (blue `#5291CE`, Chatelet-Les Halles & Saint-Michel Notre-Dame): **MI 79 / MI 84** single-deck EMU. **4 cars**, length **104.16 m** (208.3 m coupled; ~26 m/car), width **2.80 m**, height **4.18 m**. Livery: white body, deep blue/IDFM sky-blue lower stripe and cab accent, dark grey window strip, red/grey doors.
- **RER C** (yellow `#FFCD00`, Saint-Michel Notre-Dame & Gare d'Austerlitz, partly in open/covered Left Bank quay trench) and **RER D** (green `#00814F`, Chatelet-Les Halles & Gare de Lyon): **SNCF Z 20500 / Z 20900** double-deck EMU, **4 or 5 cars** (~100-130 m single, 2.82 m wide, 4.32 m tall), IDFM white/sky-blue/carmine or Transilien blue/carmine livery.

### C. Main-Line Rail (Gare de Lyon & Gare d'Austerlitz in Primary Extent)
- **TGV Duplex (SNCF inOui / Ouigo):** **10 cars** (2 end power cars + 8 articulated double-deck trailers on Jacobs bogies), total length **200.19 m**, width **2.904 m**, height **4.303 m**, pointed aerodynamic nose. Livery: Carmillon white/silver body, dark charcoal window band, carmine-red (`#C8102E`) doors and stripe, anthracite roof.
- **Transilien Line R (Gare de Lyon):** **Regio 2N (Z 57000)** double-deck articulated EMU, 8 cars, ~110 m, width 2.99 m, height 4.32 m, IDFM silver/white/sky-blue livery.

### D. RATP / IDFM Surface Buses
Key central routes crossing the extent: **21, 38** (N-S Chatelet/Boulevard Sebastopol/Boulevard Saint-Michel), **47** (Ile de la Cite), **67, 69, 72** (Quai du Louvre / Rue de Rivoli / Hotel de Ville), **75, 86, 96** (Marais / Saint-Germain).
- **Standard 12 m electric/hybrid bus (Bollore Bluebus 12 / Heuliez GX 337 Elec / Iveco Urbanway 12):** Length **12.07 m**, width **2.57 m** (excluding mirrors), height **3.29 m**, 2 or 3 doors.
- **Articulated 18 m bus (Lines 38, 91):** Length **18.0 m**, width **2.55 m**, height **3.30 m**, 4 doors.
- **Liveries:** Transitioning fleet combining **IDFM** (white + silver-grey + pale sky-blue `#6EC4E8` roof/rear wave and front accent) and classic **RATP** (white + RATP jade green `#00AA91` lower skirt and front mask).

### E. Seine River Boats
The Seine flows east-to-west through the extent, splitting around Ile Saint-Louis and Ile de la Cite (~160-200 m total river width, ~65-110 m per channel).
- **Batobus** (hop-on/hop-off glass-enclosed river shuttle; 4 stops inside the extent: **Louvre**, **Hotel de Ville**, **Notre-Dame**, **Jardin des Plantes**): sleek low-profile glass-canopied trimarans, ~15-20 m long, ~5-6 m wide, white hull, panoramic tinted glazing, blue/red Batobus band.
- **Bateaux-Mouches / Bateaux Parisiens** (sightseeing and dining cruisers): large glass-canopied & open-upper-deck vessels, **43-60 m long** x **10 m beam** (smaller Vedettes du Pont Neuf vessels launching from Square du Vert-Galant: **20-35 m long** x **6-8 m beam**). White hulls, bright blue/red/navy trim, roof deck railings, and twin bow/deck floodlights at night.
- **Moored peniches (Freycinet barges):** Standard Freycinet gauge **38.5 m long x 5.05 m wide**, moored along Quai de la Tournelle, Quai Saint-Bernard, Port de l'Arsenal, and Quai Francois-Mitterrand (dark green, burgundy, black, or white hulls with planter boxes).

---

## 6. Night Signature Lights

Amsterdam uses red-light ground-floor fronts in De Wallen (`amsterdam-red-light.ts`). Paris's night signature ("La Ville Lumiere") combines five distinct layers:
1. **Monumental golden limestone floodlighting:** Warm 2700-3000K uplighting on Notre-Dame, Louvre facades, Hotel de Ville, Conciergerie towers, Saint-Eustache, and the masonry arches of Pont Neuf and Pont Marie, making Lutetian limestone glow warm amber-ochre against the dark sky.
2. **Louvre Pyramid lantern glow:** The glass Pyramid emits a warm golden-amber interior glow reflecting in its triangular pools (verified in `references/04-louvre-pyramid-night.jpg`).
3. **Cafe, brasserie, and arcade strips:** Continuous warm amber-orange ground-floor glow under Rue de Rivoli's colonnade arcades, Boulevard Saint-Michel, Saint-Germain-des-Pres, Rue de Bretagne / Marais, and Chatelet/Halles terraces.
4. **Bateaux-Mouches sweeping Seine searchlights:** Intense cool-white/warm-white beams sweeping from passing river boats across the stone quay walls, weeping willows, and bridge undersides, creating bright moving light bands while keeping Seine water reflections dark between bridges (matching checklist item 2.4).
5. **Street-level Parisian accents:** Warm heritage street-lamp pools (candelabres, ~2400K), glowing amber-red Guimard Metro globe lamps, backlit yellow/red "METRO" plaques, and vivid emerald-green LED pharmacy crosses (`#00D856`) pulsing on street corners.

---

## 7. Climate Preset: Paris-Montsouris Normals (1991-2020)

Source: Meteo-France station **Paris-Montsouris** (WMO 07156, 75 m elevation, 14e arrondissement), 1991-2020 climatological normals (modified oceanic *Cfb*, warmer, sunnier, drier, and calmer than Amsterdam Schiphol, with a stronger urban heat island).

| Parameter | Jan | Feb | Mar | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec | Annual |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Mean Temp (C)** | 5.2 | 5.9 | 9.1 | 12.1 | 15.8 | 19.0 | 20.9 | 20.8 | 17.2 | 12.8 | 8.3 | 5.7 | **12.8** |
| **Mean Tmin (C)** | 2.6 | 2.8 | 5.1 | 7.5 | 11.2 | 14.2 | 16.4 | 16.3 | 12.7 | 9.3 | 5.5 | 3.3 | **9.2** |
| **Mean Tmax (C)** | 7.6 | 9.0 | 13.0 | 16.6 | 20.3 | 23.8 | 26.3 | 26.2 | 21.6 | 16.2 | 11.1 | 8.1 | **16.5** |
| **Observed Tmax-Tmin (C)** | 5.0 | 6.2 | 7.9 | 9.1 | 9.1 | 9.6 | 9.9 | 9.9 | 8.9 | 6.9 | 5.6 | 4.8 | **7.3** |
| **Precip Total (mm)** | 47.6 | 41.8 | 45.2 | 45.8 | 69.0 | 51.3 | 59.4 | 58.0 | 44.7 | 55.2 | 54.3 | 62.0 | **634.3** |
| **Rain Days (>=1 mm)** | 9.9 | 9.1 | 9.5 | 8.6 | 9.2 | 8.3 | 7.4 | 8.1 | 7.5 | 9.5 | 10.4 | 11.4 | **108.9** |
| **Mean Rel. Humidity (%)** | 83 | 78 | 73 | 69 | 70 | 69 | 68 | 71 | 76 | 82 | 84 | 84 | **76** |
| **Mean Wind (m/s)** | 3.3 | 3.3 | 3.1 | 2.8 | 2.8 | 2.6 | 2.5 | 2.3 | 2.5 | 2.8 | 3.1 | 3.3 | **2.9** |
| **Approx. Fog Days** | 2.7 | 2.2 | 1.2 | 0.7 | 0.3 | 0.3 | 0.2 | 0.4 | 1.2 | 2.2 | 2.7 | 3.2 | **~17** |

### Mapping to Noopolis `ClimatePreset` (`packages/model/src/project/weather-climate.ts`)
- **Direct inputs:** `temperature`, `humidity`, `wind` come directly from the table above (Paris wind is ~40-50% calmer than coastal Schiphol's 4.2-6.0 m/s).
- **Prevailing wind & veer:** `prevailing: 240` (SW/WSW Atlantic flow), `veer: [0, -10, -25, 45]`, `anomaly: 2.9` (slightly more continental than Amsterdam's 2.6).
- **Calibration still required (via Simfile climate calibration harness):** `range` (smaller than observed Tmax-Tmin because day-to-day anomaly widens it), `fronts`, `frontHours`, `frontRate`, `cells`, `cellRate`, `convection` (higher in May-Aug for Paris convective summer storms: May peak 69 mm in just 9.2 rain days), `drizzle` (lower than Amsterdam), and `fog` (significantly lower than Amsterdam due to Paris's urban heat island, ~17 days/year).

---

## 8. Street Furniture, Materials, and Local Style

### Signature Parisian Street Furniture
- **Fontaine Wallace (Wallace Fountain):** Cast iron painted iconic **"vert wagon"** dark green, **2.71 m tall**, **0.82 m** octagonal pedestal base, four caryatids supporting a domed canopy with water jet. Placed on major squares (Place Louis-Lepine on Ile de la Cite, Place Saint-Sulpice, Place des Vosges, Rue des Archives).
- **Colonne Morris (Morris Column):** Cylindrical cast-iron theatre poster kiosk in **vert wagon** green, **3.6-4.5 m tall** (up to 6.25 m on modern rotating models), **1.15 m diameter**, scalloped hexagonal cupola canopy with finial spire and colourful poster bands.
- **Hector Guimard Metro Entrances (1900):** Art Nouveau patinated bronze-green cast-iron balustrades with sinuous plant stems, twin curved stalks topped by **amber-red glass globe lamps**, and an enameled yellow/cream **"METROPOLITAIN"** typography arch (surviving examples inside extent: Chatelet, Palais Royal, Cité, Saint-Michel, Bastille).
- **Bouquinistes Boxes (Seine Quays):** Municipal-regulated dark green ("vert wagon") metal bookstalls bolted to the limestone quay parapets (Quai de Montebello, Quai Saint-Michel, Quai de Conti, Quai du Louvre, Quai de l'Hotel-de-Ville). Per box: **2.00 m long x 0.75 m wide x 0.35 m (quay side) to 0.60 m (river side) high**, up to 4 boxes (**8.60 m max**) per bookseller.
- **Banc Davioud (Paris Public Bench):** Classic double-backed bench, **2.25 m long**, dark charcoal/grey-green cast-iron legs and armrests, 5 oiled oak/tropical hardwood slats.
- **Street Lamps (Candelabres parisiens / Oudry & Saint-Germain):** Fluted dark-grey/black-green cast-iron posts (~4.0-5.5 m tall) with glazed hexagonal lanterns; twin-arm lamps along broad boulevards and stone bridges.
- **Potelets (Bollards), Tree Grilles, & Street Signs:** Slim dark charcoal-grey cylindrical cast-iron bollards (~0.80 m tall) with spherical/ringed caps; radial cast-iron tree grilles around London plane trees (*Platanus x acerifolia*) and chestnut trees; corner-mounted **royal-blue enamel street plaques** with green border and white sans-serif lettering plus arrondissement number.

### Signature Parisian Urban Materials
- **Lutetian limestone (Calcaire lutetien / Pierre de taille):** Quarried beneath Paris and the Oise; ranges from bright warm cream-buff on recently cleaned monuments (Notre-Dame, Louvre) to weathered pale oatmeal-grey on older Haussmann and medieval walls.
- **Parisian zinc roofs (Toits en zinc):** Standing-seam rolled zinc sheets on 45-degree Haussmann mansards and upper flats, weathering to a pale silver-blue grey (`#929ca6` sunlit to `#6c7680` shaded), punctuated by rows of **terracotta chimney pots (mitrons)** and small dormer windows.
- **Angers slate (Ardoise):** Deep blue-slate grey (`#414954`) on steep monument roofs (Louvre, Hotel de Ville, Conciergerie conical towers, Marais hotels particuliers).
- **Wrought-iron balconies (Garde-corps):** Matte charcoal-black (`#292c30`) ornamental ironwork defining the 2e and 5e Haussmann horizontal bands.
- **Paving:** Grey granite/porphyry cobblestones (**paves parisiens**) on historic streets, quays, and plazas; dark mastic asphalt (**asphalte coule**) on classic Parisian sidewalks; crushed beige-ochre limestone gravel (**sable stabilise**) in formal parks (Tuileries, Palais-Royal, Place des Vosges, Luxembourg).
