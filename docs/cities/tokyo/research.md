# Tokyo Real-City Research Pack for Noopolis

This pack specifies the real city of Tokyo at the fidelity bar set by Amsterdam (`noopolis/docs/city-fidelity.md`). Amsterdam's baked centre spans 3.68 km east-west by 3.11 km north-south (11.4 km^2 bounding box, ~6.5 km^2 clipped inside the Singelgracht), holds 17,292 buildings/parts in a 2.20 MB `amsterdam-map.json` (compiled Simfile under 1 MB), and renders on a 2.4 m scene unit. Tokyo's extent, landmarks, interiors, transport, streetscape, night signature lights, and climate below are designed to hit the same geometric, visual, and performance budgets.

---

## 1. Extent Comparison and Recommendation

Three iconic Tokyo districts were evaluated against Amsterdam's budget (roughly 3.0 to 3.7 km across, ~6 to 11 km^2 clipped, ~12,000 to 18,000 buildings, strong water reflections at night, grand main rail station, walkable historic fabric, and clear civic hierarchy).

| Criterion | Option A: Marunouchi, Tokyo Station, Imperial Palace, Nihonbashi, Ginza & Kanda (RECOMMENDED) | Option B: Asakusa, Senso-ji, Sumida River & Tokyo Skytree | Option C: Shibuya, Harajuku, Meiji Jingu & Aoyama |
|---|---|---|---|
| **Proposed BBox (S, W, N, E)** | `35.6680, 139.7460, 35.7005, 139.7810` | `35.7020, 139.7850, 35.7245, 139.8180` | `35.6500, 139.6880, 35.6735, 139.7210` |
| **Span & Area** | 3.16 km E-W x 3.60 km N-S (11.4 km^2 raw; ~8.5 km^2 clipped to Edo outer moat / rivers) | 2.98 km E-W x 2.50 km N-S (7.45 km^2) | 2.98 km E-W x 2.61 km N-S (7.78 km^2) |
| **Building Budget Fit** | **Best fit.** Imperial Palace grounds, East Gardens, Kokyo Gaien, and Hibiya Park occupy ~2.1 km^2 of open green/moat space, keeping built density right in Amsterdam's ~12k-18k footprint range. | **High risk.** Dense *shitamachi* micro-plots pack far more small individual footprints per km^2, risking 25k-40k buildings and blowing past the 1 MB Simfile / 50 ms frame budgets. | **Moderate risk.** Yoyogi Park / Meiji Jingu buffers the north, but Shibuya/Harajuku backstreets are dense and sit on steep valley slopes (*Suribachi*). |
| **Main Station & Rail** | **Unmatched.** Tokyo Station (grand 1914 brick facade, 14 elevated conventional + 10 Shinkansen tracks: N700S, E5, Yamanote, Chuo, Keihin-Tohoku) + 7 Tokyo Metro & 2 Toei lines, plus Ochanomizu where Marunouchi Metro surfaces outdoors over Kanda River. | No JR Yamanote, no JR Chuo, no Shinkansen. Only Tobu Skytree, Tsukuba Express, Ginza and Asakusa subways. | JR Yamanote, Saikyo, Tokyu, Keio, Ginza/Hanzomon/Fukutoshin subways; no Shinkansen and no JR Chuo Rapid. |
| **Water & Night Reflections** | **Outstanding.** Extensive Imperial Palace moats (Uchibori, Wadakurabori, Hibiya-bori, Sakuradabori, Otebori), Nihonbashi River, and Kanda River provide calm dark water reflecting Marunouchi/Otemachi towers and stone ramparts. | Strong (wide Sumida River, bridges, water buses), though no moat/canal network inside the urban blocks. | **Weak.** Shibuya River is mostly culverted; virtually no reflective water in the street view. |
| **Civic, Historic & Cultural Mix** | Full spectrum of Tokyo in one frame: Edo Castle stone walls and gates (1600s), Meiji/Taisho/Showa brick and limestone (Bank of Japan, Tokyo Station, Wako, Meiji Seimei Kan), sleek glass towers, Ginza luxury, Yurakucho *gaddoshita* lantern alleys, Kanda/Ningyocho backstreets. | Strongly traditional (*shitamachi*) and tourist-centric; misses Japan's civic, financial, and commuter rail core. | Strongly youth/retail and shrine forest; lacks Edo civic stone/water fabric and flat-ground topography. |

### Recommendation: Option A (Historic Edo Core: Imperial Palace, Tokyo Station, Marunouchi, Nihonbashi, Ginza, and Kanda/Ochanomizu)

Option A is Tokyo's true counterpart to Amsterdam's Singelgracht centre. Just as Amsterdam clips to its historic canal ring around Centraal Station and Dam Square, Option A clips cleanly along Edo's historic moat and river corridors:
- **Bounding Box (WGS84):**
  - South: `35.6680° N` (south of Kabuki-za / Ginza 5-chome and Hibiya Park)
  - West: `139.7460° E` (west edge of Imperial Palace moats: Sakuradabori, Hanzobori, Chidorigafuchi edge)
  - North: `35.7005° N` (Kanda River corridor including Hijiribashi and Ochanomizu Station, where the Marunouchi subway emerges above water below JR Chuo)
  - East: `139.7810° E` (Nihonbashi-Kabutocho, Kayabacho, Ningyocho edge, and Higashi-Ginza)
- **Scene Origin:** `[35.68124, 139.76712]` (Tokyo Station Marunouchi Central Entrance / Gyoko-dori axis, mirroring Amsterdam's origin at Dam Square).
- **Scene Scale Unit:** `2.4` metres per scene unit (matching `AMSTERDAM_UNIT = 2.4`; a 5.4 m *machiya* lot is 2.25 units, and a 20 m JR commuter car is 8.33 units).
- **Natural Clip Polygon:** Follow the outer perimeter of the Imperial Palace western moats (Sakuradabori to Chidorigafuchi), north along the Kanda River to Kanda/Iwamotocho, south along the Kamejima/Sumida-side arterial edge (Showa-dori / Heisei-dori / Shintomi), and west along Harumi-dori / Hibiya Park south edge back to Kasumigaseki/Sakuradamon.

*(Note: Public Overpass API mirrors returned 502/504 timeouts during this research run, so exact OSM way counts for the bbox could not be fetched yet; see `checklist.md` for the verification step before baking.)*

---

## 2. Wards and Neighbourhoods (Chome) to Name

Option A spans two central Special Wards (*tokubetsu-ku*): **Chiyoda-ku** (west of Sotobori-dori / JR viaduct) and **Chuo-ku** (east of the JR viaduct). Following Amsterdam's 5-district structure in `amsterdam-places.ts`, the world organizes cleanly into **6 named districts** with real *chome* subdivisions:

1. **Kokyo & Uchibori (Chiyoda-ku)**
   - Sub-areas: Chiyoda 1-chome (Imperial Palace & East Gardens), Kokyo Gaien (Outer Garden), Kitanomaru-koen edge.
   - Character: Edo Castle moats, dry-stone *ishigaki* ramparts, black pine groves, watchtowers, and formal gates.
2. **Marunouchi & Otemachi (Chiyoda-ku)**
   - Sub-areas: Marunouchi 1-chome to 3-chome, Otemachi 1-chome to 2-chome, Yurakucho 1-chome to 2-chome, Hibiya-koen.
   - Character: Tokyo Station, Marunouchi Naka-dori brick/stone podiums beneath glass towers, Meiji Seimei Kan, Tokyo International Forum, Hibiya Park, and Yurakucho *gaddoshita* brick-arch yakitori alleys under the JR tracks.
3. **Kanda & Ochanomizu (Chiyoda-ku)**
   - Sub-areas: Kanda-Kajicho 3-chome, Kanda-Sudacho 1-chome to 2-chome, Kanda-Nishikicho, Kanda-Ogawamachi, Kanda-Surugadai, Kanda-Jinbocho 1-chome to 2-chome, Uchi-Kanda 1-chome to 3-chome.
   - Character: Fine-grained prewar and postwar merchant blocks, surviving 1920s-1930s *kanban-kenchiku* copper-clad wooden shopfronts (Sudacho), used-bookshop streets (Jinbocho), narrow back alleys with concrete utility poles, and the Ochanomizu Kanda River gorge.
4. **Nihonbashi & Yaesu (Chuo-ku)**
   - Sub-areas: Nihonbashi 1-chome to 3-chome, Nihonbashi-Muromachi 1-chome to 4-chome, Nihonbashi-Hongokucho 1-chome to 4-chome, Nihonbashi-Honcho, Yaesu 1-chome to 2-chome, Kyobashi 1-chome to 3-chome.
   - Character: Zero-milestone Nihonbashi Bridge, Bank of Japan, Mitsui Main Building, traditional wholesalers (*tonya*) and centuries-old shops (*shinise*), Yaesu station concourse and bus terminals.
5. **Ginza & Higashi-Ginza (Chuo-ku)**
   - Sub-areas: Ginza 1-chome to 5-chome, Ginza-Nishi, Higashi-Ginza (Ginza 4-chome east of Showa-dori).
   - Character: Regular Edo-era grid of Chuo-dori and Harumi-dori, Wako Clock Tower, Kabuki-za Theatre, boutique pencil towers, backstreet *roji* shrines and hostess bars.
6. **Ningyocho & Kabutocho Edge (Chuo-ku, eastern residential/mixed fringe)**
   - Sub-areas: Nihonbashi-Kabutocho, Nihonbashi-Kayabacho 1-chome to 2-chome, Nihonbashi-Ningyocho 1-chome to 3-chome, Nihonbashi-Kobunacho.
   - Character: Tokyo Stock Exchange, traditional *shitamachi* residential blocks, *manshon* apartments, small detached houses, neighborhood *sento* bathhouse, and *shotengai* shopping street.

**Census Baseline (2020 Japan Population Census, for future Section 7 cohorts):**
- Chiyoda-ku: 66,680 nighttime residents, 903,780 daytime population (~13.6x commuter surge), 37,011 households, 11.66 km^2.
- Chuo-ku: 169,179 nighttime residents, 633,390 daytime population (~3.7x commuter surge), ~82,750 households, 10.21 km^2.

---

## 3. Top Bespoke Landmarks (Real Dimensions, Materials, and Interior Programs)

### A. Primary Bespoke Landmarks Inside Recommended Extent (9 Landmarks)

1. **Tokyo Station Marunouchi Building & Platform Sheds** (`35.68124°N, 139.76712°E`)
   - **Architect / Year:** Tatsuno Kingo, 1914 (restored to full 3-story + octagonal domes in 2012).
   - **Dimensions:** Length **335.0 m** (north-south), main wing depth ~25 m (pavilions up to ~40 m), building footprint ~10,000 m^2 (historic floor area 23,900 m^2), main cornice/eaves **33-35 m**, octagonal North and South Dome peaks **45.5 m** (with spires). Platform deck spans ~180 m east-west across 14 elevated conventional tracks (Tracks 1-10) + 10 elevated Shinkansen tracks (Tracks 14-23); deep underground Yokosuka/Sobu and Keiyo platforms sit 29-30 m below grade (not drawn above ground).
   - **Materials:** Kiln-fired red brick (`#a44633`) banded with white granite horizontal courses (`#dcdbd6`), Ogatsu dark grey slate mansard and dome roofs (`#3d4047`), copper finials, pale granite Marunouchi Ekimae Plaza (`#d8d7d2`).
   - **Interior Program:** North and South Octagonal Dome Rotundas (8 zodiac reliefs and eagle spandrels above ticket halls), Central Imperial Entrance Hall (formerly exclusive to the Imperial family), Tokyo Station Hotel long barrel-vaulted corridor and guest rooms (2F-3F), Tokyo Station Gallery (North Dome brick exhibition halls), North/South free pedestrian passages, and elevated platform concourses with platform screen doors.

2. **Imperial Palace Nijubashi (Seimon Ishibashi & Tetsubashi) and Fushimi Yagura** (`35.6803°N, 139.7536°E`)
   - **Era:** Fushimi Yagura keep c. 1628 (relocated from Fushimi Castle); Seimon Ishibashi (double granite arch bridge) and Seimon Tetsubashi (wrought-iron arch bridge) built 1888.
   - **Dimensions:** Seimon Tetsubashi span **24.4 m**, width **10.7 m**, deck **14.3 m** above moat water; Seimon Ishibashi twin stone arches ~28 m total span; Fushimi Yagura two-story keep ~12 m timber height atop a ~14 m slanted dry-stone *ishigaki* rampart (~26 m total above water); Nijubashi-bori moat width 25-45 m.
   - **Materials:** Dressed grey-buff granite arches (`#8f8781`), five-globe Meiji bronze gas-style lamps (`#363935`), dry-stacked Izu andesite *ishigaki* (`#696560`), white *shikkui* lime plaster (`#e9e7e0`), dark *kawara* ceramic tiles (`#3d4043`), green-patinated copper gable ornament, black pine trees (`#364b36`).
   - **Interior Program:** Fushimi Yagura two-level defensive guard hall (heavy exposed *hinoki* timber columns, stone-drop chutes *ishi-otoshi*, wooden stair, weapon racks); formal ceremonial bridge approaches (walkable exterior apron up to Seimon gate).

3. **Imperial Palace Otemon Gate & Fujimi Yagura (East Gardens)** (`35.6845°N, 139.7568°E` and `35.6852°N, 139.7539°E`)
   - **Era:** Edo Castle main gate (originally 1620, *watari-yagura* reconstructed 1967); Fujimi Yagura built 1659.
   - **Dimensions:** Otemon *masugata* barbican footprint **45 m x 41 m**, gatehouse height **11.0 m**; Fujimi Yagura three-tiered corner keep height **16.0 m** structure rising **31.0 m** above moat water atop its 15 m *ishigaki* bastion (~14 m x 12 m base footprint).
   - **Materials:** Heavy dark-stained timber gate doors with iron studs, white *shikkui* plaster walls (`#e9e7e0`), dark *kawara* tile roofs with white mortar ridges, monumental polygonal stone ramparts (`#696560`).
   - **Interior Program:** Otemon *masugata* open defensive courtyard between outer *korai-mon* and inner 90-degree *watari-yagura* gatehouse, guardhouse inspection room (*Doshin Bansho* / *Hyakunin Bansho* nearby); Fujimi Yagura three stacked timber observation chambers.

4. **Sakuradamon Gate** (`35.6780°N, 139.7518°E`)
   - **Era:** 1620 (rebuilt 1663; Important Cultural Property), largest surviving gate of Edo Castle.
   - **Dimensions:** Full *masugata* enclosure ~48 m x 42 m; outer *korai-mon* ~12 m wide x 7 m tall; inner two-story *watari-yagura* gatehouse ~30 m span x ~12.5 m tall above stone piers; Sakuradabori moat width 45-60 m.
   - **Materials:** Dressed grey granite ramparts (`#797573`), white *shikkui* lime plaster, black iron-studded timber portals, *kawara* tiled hip-and-gable roof.
   - **Interior Program:** Walkable public through-passage across the stone-walled *masugata* square linking Sakuradadori and Kokyo Gaien, with upper wooden guard gallery.

5. **Meiji Seimei Kan (Meiji Life Insurance Building)** (`35.6789°N, 139.7615°E`)
   - **Architect / Year:** Okada Shinichiro, 1934 (Important Cultural Property; served as Allied Council for Japan HQ post-WWII).
   - **Dimensions:** Height **31.0 m** (strict prewar 100-shaku Tokyo height limit; 8 floors above ground, 2 below), footprint **3,856 m^2** (~65 m x 60 m with central lightwell).
   - **Materials:** Pale warm limestone classical facade (`#b6afa3`) with two-story rusticated base, five-story fluted Corinthian colonnade facing Babasaki-bori moat, dark bronze window mullions and entry grilles.
   - **Interior Program:** Grand two-story Marble Sales Hall (1F-2F gallery balcony with coffered plaster ceiling and ornate bronze teller counters), 2F Executive Conference Room (historical Allied Council chamber), Reception Lounge, Dining Hall, and President's Office.

6. **Tokyo International Forum (Glass Hall)** (`35.6769°N, 139.7636°E`)
   - **Architect / Year:** Rafael Vinoly, 1996.
   - **Dimensions:** Glass Hall length **207-208 m**, max width **32.0 m**, height **60.0 m** (lens/boat-shaped plan), paired with four cubic auditorium blocks (Halls A-D) across a landscaped tree-lined plaza (site area 27,000 m^2).
   - **Materials:** Light silver-white tubular steel suspension roof truss (`#cfd4d8`) carried on two massive concrete-and-steel columns, blue-grey laminated glass curtain walls (`#5d7280`), granite plaza paving.
   - **Interior Program:** Full-height 60 m sun-lit Atrium with crisscrossing cantilevered glass-and-steel sky bridges, ramped perimeter walkways, basement exhibition hall (5,000 m^2), and Hall A (5,012-seat concert/congress auditorium).

7. **Bank of Japan Main Building (Honkan)** (`35.6859°N, 139.7709°E`)
   - **Architect / Year:** Tatsuno Kingo, 1896 (Important Cultural Property).
   - **Dimensions:** Footprint **2,685 m^2** (~58 m x 48 m courtyard plan shaped like the kanji *en* / yen), height **18.0 m** to cornice (~24 m to central copper cupola), 3 floors above ground + 1 basement vault floor.
   - **Materials:** Rusticated Kitagi grey granite ground floor (`#8f918d`), granite-clad brick upper floors with Corinthian half-columns, oxidised verdigris copper dome and roof trim (`#527971`).
   - **Interior Program:** Central paved courtyard, Ground-floor Marble Banking Hall, Governor's Office & Reception Rooms (2F), historic Basement Gold/Currency Vault with 15-ton steel door, and Currency Museum across the street.

8. **Nihonbashi Bridge** (`35.6840°N, 139.7745°E`)
   - **Architect / Year:** Tsumaki Yorinaka (ornament) & Yonezaki Hisashi (engineering), 1911 (Important Cultural Property; Japan's National Highway Zero Milestone).
   - **Dimensions:** Length **49.0 m** total (two granite arch spans totaling ~27 m clear water span), width **27.0-34.0 m** (historically 27.3 m carriageway + sidewalks), low-rise double-arch clearance over Nihonbashi River.
   - **Materials:** Dressed grey granite arches and balustrades (`#98928c`), patinated bronze *kirin* (winged mythical beast) central lamp standards and *shishi* (lion) corner pillars (`#363935`), embedded bronze Zero Milestone plaque in the road centre. *(Note: Currently shadowed by the 1963 Shuto Expressway viaduct, scheduled for underground relocation by ~2040; recommend rendering the bridge clearly or optionally toggling the viaduct for visual clarity.)*
   - **Interior / Walkable Program:** Wide granite pedestrian sidewalks, riverside boat landing pier (*Nihonbashi Pier*) below the north-west abutment for Sumida water buses.

9. **Ginza Wako (Seiko House) Clock Tower & Kabuki-za Theatre** (`35.6716°N, 139.7649°E` and `35.6694°N, 139.7678°E`)
   - **Ginza Wako (Watanabe Jin, 1932):** Curved Neo-Renaissance corner building at Ginza 4-chome crossing. Rooftop height **30.30 m** (7F + 2B), clock tower finial **39.39 m**, 4-sided bronze clock dial **2.4 m** diameter. Warm buff granite (`#bdb09d`) and dark bronze frames (`#2d2a25`). Interior: ground-floor watch/jewellery salon with marble columns, upper showroom floors, 6F exhibition hall, rooftop clock belfry.
   - **Kabuki-za Theatre (Kuma Kengo 2013 reconstruction of 1924 Okada facade):** Site area 6,996 m^2; traditional Momoyama-revival low theatre block (~24 m eaves, white plaster `#e4e0d5`, grey *kawara* gables `#545958`, vermilion accents `#b5382c`) set in front of the 29-story **145 m** Kabukiza Tower. Interior: 1,964-seat tiered auditorium, **27.4 m x 6.4 m** proscenium stage, **18.2 m** revolving *mawari-butai* stage, **18.2 m** *hanamichi* runway through the audience, 5F rooftop Japanese garden.

### B. Reference Dimensions for Alternative-Extent Landmarks (if Option B or C is ever built)

- **Senso-ji Complex (Asakusa):**
  - *Kaminarimon (Thunder Gate):* Width **11.4 m**, height **11.7 m**, depth ~6 m; red paper *chochin* lantern **3.9 m** high x **3.3 m** diameter (700 kg); flanking Fujin and Raijin statues.
  - *Hondo (Main Hall, 1958 RC replica):* Width ~34.5 m, depth ~32.7 m, height ~29.5 m; steep titanium-tiled *irimoya* hip-and-gable roof; interior split into public *gejin* outer nave (walkable) and elevated *naijin* sanctuary.
  - *Gojunoto (Five-Story Pagoda, 1973):* Height **53.32 m** including *sorin* finial (~48 m roof tip) on a 4.9 m podium; vermilion-painted columns and dark grey roofs.
- **Tokyo Skytree (Oshiage, Sumida):** Height **634.0 m**, triangular lattice base (~68 m side) tapering to circular shaft; Tembo Deck at 350 m, Tembo Galleria at 450 m; painted *Skytree White* (`#e6eef2`, pale indigo-white).
- **Tokyo Tower (Shiba-koen, Minato):** Height **332.9 m** (1958 lattice steel tower), base ~88 m square; International Orange (`#e64626`) and White (`#f5f5f2`) aviation bands; Main Deck at 150 m, Top Deck at 250 m; FootTown 4-story base mall.
- **Shibuya Scramble Crossing & Hachiko:** 5-way signalised intersection with **36 m** diagonal crosswalk span, bordered by Shibuya QFront curved LED media wall, JR elevated tracks, and Hachiko bronze statue (**1.62 m** statue, **1.80 m** with granite pedestal) in the north-west forecourt.

---

## 4. Housing Typologies and Real Room Programs

Tokyo's residential fabric uses the **Edoma tatami module** (`0.88 m x 1.76 m`, ~1.55-1.62 m^2 per mat; 1 *tsubo* = 2 mats = 3.31 m^2; structural bay 1 *ken* = 1.818 m). Like `amsterdam-homes.ts`, typology selection is seeded deterministically from building height/storeys, footprint width-to-depth ratio, and era/district.

| Typology | Era & Selection Rule | Typical Footprint & Height | Real Room Program (Front to Back / Floor by Floor) | Skin & Finish Notes |
|---|---|---|---|---|
| **Machiya / Kanban-kenchiku** (Merchant Townhouse) | Pre-1945 (surviving pockets in Kanda-Sudacho, Ningyocho); narrow deep lot (`width <= 6.5 m`, `depth >= 1.8x width`, 2 storeys) | 5.4-6.0 m wide x 14-20 m deep; 2F (6.5-8.5 m tall) | **1F:** *Mise* (street-facing shop/workshop), earthen *doma* side passage running front-to-back, *genkan* step-up, *chanoma* (6-mat family room), *daidokoro* kitchen, *tsuboniwa* tiny inner courtyard lightwell, back *furo* bath & WC. **2F:** Two 6-mat *zashiki* tatami bedrooms accessed by steep box stair (*hako-kaidan*). | Dark cedar lattice (*koshi*), tiled eaves, or 1920s-30s patinated copper/mortar flat parapet facade (*kanban-kenchiku*). |
| **Nagaya** (Edo / Early Showa Rowhouse) | Pre-1955 back-alley row (`roji` frontage, 1-2 storeys, elongated shared-wall bar divided into 3.6-4.5 m bays) | ~3.6 m x 4.5-6.0 m per unit (16-24 m^2); 1-2F (4.5-7.0 m tall) | **Ground unit:** Tiny 1.5-mat *doma* entry with gas stove & sink, stepped-up 4.5-mat or 6-mat *washitsu* tatami living/sleeping room with *oshiire* futon closet. **Historic variant:** Shared alley well/WC; **Postwar variant:** Corner compact WC/shower cubicle. | Weathered horizontal clapboard (*shitami-ita*), sliding wooden *koshi-do* door, potted plants lining the alley. |
| **1K / 1LDK Manshon** (Mid-Rise Concrete Apartment) | 1970-present RC/SRC residential blocks (4-12 storeys, Chuo/Kanda/Ningyocho/Jinbocho mixed blocks) | 1K: 20-26 m^2; 1LDK: 35-48 m^2 per unit; external open corridor (*roka*) on one side, balconies on opposite side | **From steel front door:** Sunken tiled *genkan* (shoe entry), narrow hall with *unit bath* (molded tub + shower) & separate WC + washbasin (*senmenjo*) on one side, compact wall kitchen opposite, opening into **LDK** (10-12 mat living-dining-kitchen) + sliding partition to **1 Bedroom** (6-mat) + deep south-facing laundry balcony (*beranda*) with AC outdoor unit. | Ceramic mosaic tile facade (`#dcd7cc`, `#996b59`, `#9e9c96`), galvanised steel exterior corridor rails, frosted glass balcony dividers. |
| **2LDK / 3LDK Family Manshon** | 1980-present larger residential towers or wide RC slabs (6-15+ storeys, Ningyocho / Kyobashi / Hatchobori edge) | 55-75 m^2 per unit; elevator core serving 2-4 units/floor | *Genkan* hall -> two private bedrooms (6-mat Western bedroom + 4.5-6 mat *washitsu* tatami room or second bedroom) flanking the corridor -> separate WC, *senmenjo* laundry/vanity, full *ofuro* soaking bath -> open counter kitchen -> bright **LDK** (12-16 mat) -> wide balcony. | Light beige/grey ceramic tiles, glass balcony balustrades, lobby auto-lock vestibule + parcel lockers on 1F. |
| **Small Detached House (Ikkodate / Kyosho Jutaku)** | 1960-present tight urban micro-lots (40-80 m^2 plot; 2-3 storeys, 7-10 m tall, setbacks on top floor for sunlight code *shasen-seigen*) | 5-7 m wide x 7-10 m deep; 70-105 m^2 total floor area across 2-3F | **1F:** Carport cutout (*biruto-in garēji* for 1 kei car), *genkan*, bath/laundry, 1 small bedroom or study. **2F:** Bright open **LDK** (taking advantage of better light above neighboring walls) + balcony. **3F:** Master bedroom + child's bedroom + compact WC under sloped/clipped roof. | Fiber-cement siding (*saidingu*), dark metal standing-seam or flat roof, external AC condenser stacks, narrow side gap (50 cm) to neighbor. |

---

## 5. Transport Network, Rolling Stock, and Liveries

### A. Surface / Elevated JR Rail (Visible on Viaducts and Through Tokyo Station)

All JR conventional lines in Tokyo run on 1,067 mm Cape gauge on continuous brick-and-concrete elevated viaducts through Tokyo, Kanda, and Yurakucho Stations; Shinkansen run on 1,435 mm standard gauge on separate eastern elevated decks.

| Line / Service | Rolling Stock | Cars / Formation | Car Dimensions (L x W x H) | Livery & Visual Cues |
|---|---|---|---|---|
| **JR Yamanote Line** (Loop) | **E235-0 series** | **11 cars** (total ~220 m) | 20.0 m (body 19.5 m) x 2.95 m x 3.62 m | Brushed stainless (`#cfd3d6`), vertical **uguisu yellow-green** (`#80c241`) door bands and halftone dot-gradient front mask; platform screen doors at every stop. |
| **JR Chuo Line Rapid** | **E233-0 series** | **10 cars** (12 cars with 2 double-deck Green Cars rolling out 2024-2025; ~200-240 m) | 20.0 m x 2.95 m x 3.62 m | Brushed stainless with bold **vermilion orange** (`#eb5c01`) full-length waist and header stripes. Runs elevated Tokyo -> Kanda -> Ochanomizu. |
| **JR Keihin-Tohoku Line** | **E233-1000 series** | **10 cars** (~200 m) | 20.0 m x 2.95 m x 3.62 m | Brushed stainless with **sky blue** (`#00b2e5`) stripe; runs parallel to Yamanote on Tracks 3 & 6 at Tokyo Station. |
| **JR Tokaido / Ueno-Tokyo Line** | **E231-1000 / E233-3000** | **10 or 15 cars** (includes 2 bi-level Green Cars) | 20.0 m x 2.95 m x 3.62 m (bi-level 4.08 m) | Brushed stainless with **Shonan orange + dark green** stripes. |
| **Tokaido Shinkansen** (Tracks 14-19, JR Central) | **N700S series** | **16 cars** (total **404.7 m**) | End cars **27.35 m**, intermediate **25.0 m** x **3.36 m** x **3.60 m** | Glossy pure white (`#f2f4f7`) with dual **cobalt blue** (`#004b93`) stripes sweeping along the dual-supreme-wing aerodynamic nose. |
| **Tohoku / Hokkaido Shinkansen** (Tracks 20-23, JR East) | **E5 series** (often coupled with 7-car E6) | **10 cars** (total **253.0 m**; 17 cars = 401.6 m coupled) | End cars **26.5 m** (15 m nose!), intermediate **25.0 m** x **3.35 m** x **3.65 m** | **Tokiwa teal-green** (`#008c8d`) upper body, **Hayate pink** (`#e05a97`) waist stripe, **Hiu white** (`#eef2f5`) lower hull. |

### B. Tokyo Metro & Toei Subway Lines in Extent

In the surface 3D world, subway lines run underground (represented by street-level stair/escalator entrance kiosks with colour-coded circular station badges) EXCEPT at **Ochanomizu**, where the **Marunouchi Line** emerges from a tunnel mouth directly onto a bridge over the Kanda River!

| Line | Code & Colour | Rolling Stock | Cars | Car Dimensions (L x W x H) | Stations Inside Extent |
|---|---|---|---|---|---|
| **Tokyo Metro Marunouchi** | M (`#e60012` Crimson) | **2000 series** | 6 cars | 18.0 m x 2.78 m x 3.48 m | Tokyo, Otemachi, Awajicho, Ochanomizu (daylight river crossing!), Ginza, Kasumigaseki edge |
| **Tokyo Metro Ginza** | G (`#f39700` Orange-Yellow) | **1000 series** | 6 cars | 16.0 m x 2.55 m x 3.465 m | Ginza, Kyobashi, Nihombashi, Mitsukoshimae, Kanda |
| **Tokyo Metro Chiyoda** | C (`#00bb85` Emerald) | **16000 series** | 10 cars | 20.0 m (end 20.47 m) x 2.80 m x 3.635 m (4.08 m panto) | Nijubashimae, Otemachi, Shin-Ochanomizu, Hibiya |
| **Tokyo Metro Hibiya** | H (`#b5b5ac` Silver) | **13000 series** | 7 cars | 20.0 m (end 20.47 m) x 2.78 m x 3.585 m | Hibiya, Ginza, Higashi-Ginza, Kayabacho, Ningyocho |
| **Tokyo Metro Tozai** | T (`#009bbf` Sky Blue) | **15000 series** | 10 cars | 20.0 m (end 20.52 m) x 2.85 m x 4.022 m | Takebashi, Otemachi, Nihombashi, Kayabacho |
| **Tokyo Metro Yurakucho** | Y (`#c1a470` Gold) | **17000 series** | 10 cars | 20.0 m x 2.80 m x 3.635 m | Sakuradamon, Yurakucho, Ginza-itchome |
| **Tokyo Metro Hanzomon** | Z (`#8f76d6` Purple) | **18000 series** | 10 cars | 19.5-20.47 m x 2.78-2.83 m x 3.635 m | Otemachi, Mitsukoshimae, Jimbocho |
| **Toei Mita / Shinjuku / Asakusa** | I (`#0079c2`), S (`#6cbb5a`), A (`#e85298`) | 6500 / 10-300 / 5500 | 8 cars | 20.0 m x 2.80 m | Hibiya, Otemachi, Jimbocho, Ogawamachi, Higashi-Ginza, Nihombashi, Ningyocho |

### C. Buses, Taxis, Bicycles, and Water Buses
- **Toei Bus:** Mint-green and ivory livery (`#00a651` / `#f4f4ee`), ~10.5 m x 2.49 m x 3.1 m, running along Harumi-dori, Eitai-dori, Chuo-dori, and Uchibori-dori.
- **Tokyo Taxis:** High visual density in Marunouchi/Ginza; predominantly deep indigo-black Toyota JPN Taxi (`#1c2330`, London-cab-like tall silhouette, 4.4 m x 1.7 m x 1.75 m) with glowing roof lanterns (*andon*).
- **Bicycles (Mamachari):** Step-through upright city bikes with front wire baskets riding on sidewalks and side streets (mode share ~12-15% inner Tokyo vs Amsterdam's 45%; transit dominates Tokyo at ~50%+).
- **Water Bus:** Small open sightseeing launches operating from **Nihonbashi Pier** along the Nihonbashi River toward the Sumida River.

---

## 6. Night Signature Lights

Amsterdam's night signature is red-light ground-floor windows (`amsterdam-red-light.ts`). Tokyo's signature night layer is **four distinct, district-keyed light families** contrasted against **dark, calm Imperial Palace moats**:

1. **Roadside Vending Machines (*Jidohanbaiki*):** Standardized **1.83 m tall x 0.95 m wide x 0.70 m deep** white/branded boxes placed in clusters of 1 to 4 against building flanks every 30-60 m in Kanda, Nihonbashi backstreets, and Ningyocho. Emit crisp cool-white (`#e8f6ff`, 6200K) rectangular pools onto dark asphalt (`#1b1f22`).
2. **Yokocho Paper Lanterns (*Chochin* & *Akachochin*):** Clustered under the brick viaduct arches of **Yurakucho Gaddoshita** (JR tracks between Tokyo and Shimbashi) and **Kanda Station** side alleys. Warm amber (`#f5a631`) and red (`#e04628`) hanging cylinders casting intimate low-height pools.
3. **Vertical Projecting Signs (*Tsukidashi Kanban*) & Ginza Neon:** Multi-story stacked backlit signboards protruding perpendicularly from narrow facades along Kanda, Yurakucho, and Ginza side streets (`#ff5a36`, `#2ee68a`, `#4cb8ff`, `#ffe89c`), plus Ginza 4-chome luxury illuminated facades and Wako's backlit clock dials.
4. **24-Hour Konbini Strips & Station Forecourts:** Continuous cool-white horizontal glazing strips (`#f4fbff`) on ground-floor corner convenience stores (7-Eleven, Lawson, FamilyMart) with tricolour header fascias; warm architectural floodlighting (`#ffd399`) on Tokyo Station's red brick facade and domes; dark, unlit Imperial Palace forest and ramparts creating dramatic silhouette contrast over mirrored moat water.

---

## 7. Climate Preset (JMA Tokyo 47662, 1991-2020 Normals)

Official Japan Meteorological Agency 30-year normals for **Tokyo Station (WMO 47662, Kitanomaru Park, Chiyoda-ku, physically inside our recommended extent)**, structured to match `packages/model/src/project/weather-climate.ts` and `docs/weather.md`:

| Month | Mean T (C) | Daily Max (C) | Daily Min (C) | Diurnal Range (C) | Rain (mm) | Rain Days (>=0.5 mm) | Humidity (%) | Mean Wind (m/s) | Prevailing Wind |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Jan** | 5.4 | 9.6 | 1.2 | 8.4 | 59.7 | 5.3 | 51 | 3.0 | NNW |
| **Feb** | 6.1 | 10.4 | 2.1 | 8.3 | 57.2 | 6.1 | 52 | 3.2 | NNW |
| **Mar** | 9.4 | 13.6 | 5.2 | 8.4 | 118.6 | 10.3 | 57 | 3.3 | NNW / N |
| **Apr** | 14.3 | 18.7 | 10.2 | 8.5 | 134.6 | 10.9 | 62 | 3.3 | N / S |
| **May** | 18.8 | 23.2 | 14.9 | 8.3 | 137.8 | 11.1 | 68 | 3.1 | S / SSE |
| **Jun** | 21.9 | 26.1 | 18.6 | 7.5 | 167.8 | 12.8 | 75 | 2.8 | S / SSE |
| **Jul** | 25.7 | 29.9 | 22.4 | 7.5 | 153.5 | 12.0 | 76 | 2.6 | S / SSW |
| **Aug** | 26.9 | 31.1 | 23.5 | 7.6 | 154.7 | 9.4 | 74 | 2.6 | S / SSW |
| **Sep** | 23.3 | 27.2 | 20.0 | 7.2 | 224.9 | 12.3 | 75 | 2.7 | N / SSE |
| **Oct** | 18.0 | 21.5 | 14.5 | 7.0 | 237.1 | 11.8 | 71 | 2.7 | N / NNW |
| **Nov** | 12.5 | 16.3 | 8.9 | 7.4 | 96.3 | 8.2 | 64 | 2.7 | NNW |
| **Dec** | 7.7 | 11.5 | 3.9 | 7.6 | 60.9 | 5.8 | 56 | 2.8 | NNW |
| **Year** | **15.8** | **20.3** | **12.1** | **8.2** | **1,598.1** | **116.0** | **65** | **2.9** | **Bimodal NNW/S** |

**Key Climate Calibration Notes vs Amsterdam:**
- **Twice the rainfall in fewer days:** Tokyo receives **1,598 mm/year** across only **116 rain days** (vs Amsterdam's 850 mm across 189 days), driven by intense **Tsuyu** rainy-season fronts (June-mid July) and **autumn typhoons / Akisame fronts** (September-October, peaking at 225-237 mm/month). Higher `frontRate` and `cellRate` with lower winter `fronts` and near-zero winter `drizzle`.
- **Dry, crisp, sunny winters:** Jan-Feb humidity drops to 51-52% with 5-6 rain days/month and 8 cm annual snow.
- **Rare fog:** Only **1 to 3 dense fog days/year** (vs Amsterdam's 37), so `fog` onset rates should be ~1/15th of Amsterdam's.
- **Bimodal monsoon wind:** Unlike Amsterdam's single westerly/SW prevailing vector (`235°`), Tokyo flips between winter **NNW (~340°)** and summer **S/SSE (~170°)**. Note that `ClimatePreset` currently takes a single scalar `prevailing` angle; modeling Tokyo's monsoon shift accurately is a small optional model extension (documented in `checklist.md`).

---

## 8. Street Furniture, Utility Poles, Trees, and Facade Materials

### A. Utility Poles (*Denchu*) and Overhead Wires
- **Where they belong (and where they do not):** Major avenues in Marunouchi, Otemachi, Ginza Chuo-dori, and Nihonbashi Chuo-dori have undergone underground burial (*mudenchuka*) and are **pole-free**. By contrast, secondary streets and residential/merchant *roji* in **Kanda, Uchi-Kanda, Jinbocho backstreets, and Ningyocho** retain Tokyo's iconic overhead web.
- **Dimensions:** Precast tapered grey concrete poles (`#8f8e8b`), **8 to 14 m** tall on side streets (up to 16 m on feeder roads), 300-400 mm base tapering to 200 mm top, spaced every **25-35 m**, fitted with cylindrical grey pole-mounted step-down transformers (at ~7-9 m), galvanized cross-arms, dense horizontal bundles of black telecom/power cables (`#242528`), and eye-level yellow/green block address plates.

### B. Street Furniture & Markings
- **Traffic Signals (*Shingo*):** Horizontal 3-lens LED heads on grey-silver cantilever arms (green/blue-green *ao*, amber, red) plus pedestrian countdown boxes; audible bird-chirp crossings on major intersections.
- **Road Surfaces & Markings:** Dark fine charcoal asphalt (`#404347`), crisp wide white zebra crosswalks (`#eceee8`), white diamond "crosswalk ahead" road stencils, red-triangle *Tomare* (STOP) markings on side streets, and bright yellow tactile paving strips (*tenji blocks*, `#f2c900`) along every sidewalk edge and station entrance.
- **Pedestrian Guardrails & Bollards:** White-painted or dark bronze waist-high steel tubular guardrails (*gādo-paipu*) separating sidewalks from arterials (often featuring ward-specific motifs like Chiyoda's cherry/ginkgo pattern); thin white steel bollards with reflective bands; almost **no public trash bins** (except next to vending machines for PET bottles/cans).
- **Koban (Police Box):** Small architectural micro-pavilion (typically 3-4 m x 4-5 m) near major intersections (e.g. Ginza 4-chome, Sukiyabashi, Marunouchi) with glowing **red globe lamp** above the door and gold-crest emblem.
- **Street Lamps:** 10-12 m arched grey-steel LED mast arms on arterials; 3.5-4.5 m dark bronze heritage poles on Marunouchi Naka-dori and Ginza; five-globe Victorian bronze lamps along Imperial Palace approaches.

### C. Street Trees (*Gairoju*)
- **Ginkgo (*Icho*, Tokyo official tree):** Along Uchibori-dori, Gyoko-dori (Imperial Palace to Tokyo Station), and Eitai-dori; trimmed to 8-12 m; green in summer, brilliant gold (`#d9a926`) in November.
- **Japanese Zelkova (*Keyaki*):** Broad vase-shaped canopy lining Marunouchi Naka-dori and Hibiya-dori (10-15 m).
- **Japanese Black Pine (*Kuromatsu*):** ~2,000 sculpted *niwaki* pines across the lawn of Kokyo Gaien (Imperial Palace Outer Garden), 5-12 m tall, dark gnarled bark and `#364b36` evergreen crowns.
- **Somei-Yoshino Cherry (*Sakura*):** Lining Chidorigafuchi moat, Kanda River embankments, and Nihonbashi Sakura-dori; pale blush blooms in late March/early April.

### D. Facade Materials by District
- **Marunouchi / Otemachi:** 31 m historic stone/brick streetwall podiums (`#a44633`, `#b6afa3`, `#bdb09d`) stepped back to sleek 150-200 m blue-grey glass and brushed aluminium curtain-wall towers (`#4d606e`, `#6c808e`).
- **Ginza:** Designer glass/stone flagship blocks on Chuo-dori + slender 6-10 story tiled commercial "pencil buildings" (*penshiru biru*, 4-6 m wide) packed side-by-side with minimal side gaps.
- **Nihonbashi / Kanda / Ningyocho:** Mix of warm ivory/taupe/terracotta 45 mm x 95 mm ceramic mosaic-tiled RC mid-rises (`#dcd7cc`, `#996b59`, `#9e9c96`), exposed concrete (*uchippanashi*, `#a7a8a4`), and surviving prewar timber/copper *kanban-kenchiku* and tiled *machiya* houses.
