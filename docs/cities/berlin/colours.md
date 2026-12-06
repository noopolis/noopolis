# Berlin Measured Colour Palette

All values below combine direct pixel sampling (median and interquartile crops) from the 20 Wikimedia Commons reference photographs in `references/`, OSM `building:colour` tags where mapped, official German RAL / operator standards, and recommended sRGB hex tokens for the Noopolis Berlin real-map skin (calibrated slightly deeper than sunlit highlights so shaded faces keep chroma, following the convention in `packages/builder/src/worlds/engines/street/three/train-sets.ts`).

## 1. Landmarks and Monumental Materials

| Material / Element | Photo Sample (Median / Range) | Reference / Standard | Recommended Skin Hex |
|---|---|---|---|
| Brandenburg Gate Elbe sandstone | `#a5a39a` (q75 `#cbccca`) | `01-brandenburger-tor.jpg` | `#cfc5b1` |
| Reichstag Silesian sandstone | `#9c6d49` (q75 `#c28c5e`, warm sun) | `02-reichstag-west.jpg`, OSM `#cfccb9` | `#c8beaa` |
| Reichstag Foster glass dome | `#9ab2d3` (q25 `#92abcc`) | `02-reichstag-west.jpg` | `#8ea7c4` |
| Berliner Dom verdigris copper dome | `#576957` (q25 `#485747`, q75 `#6a7b69`) | `04-berliner-dom.jpg` | `#5a7768` |
| Berliner Dom Silesian sandstone | `#92733d` (q75 `#b9944e`) | `04-berliner-dom.jpg` | `#c7b595` |
| Rotes Rathaus red clinker brick | `#d47a41` (q25 `#b26331`) | `06-rotes-rathaus.jpg`, OSM `#c85f2e` | `#a94932` |
| Altes Museum / Konzerthaus pale sandstone | `#9a928d` (q75 `#c2aea3`) | `07-altes-museum.jpg`, `09-konzerthaus-gendarmenmarkt.jpg`, OSM `#dfcab0` | `#d8ccb8` |
| Fernsehturm exposed concrete shaft | `#9a9892` (daylight concrete) | `03-fernsehturm.jpg` (night-lit shaft) | `#b8b6af` |
| Fernsehturm stainless-steel sphere | `#c7ccd1` (daylight specular steel) | Faceted stainless steel cladding | `#b9c2ca` |
| Fernsehturm red-and-white antenna bands | `#c42828` / `#e8e8e4` | Aviation obstacle painting (RAL 3020 / RAL 9010) | `#cc2622` / `#ecebe6` |
| Hauptbahnhof structural steel and glass | `#28404c` (shaded glass), `#b8c1cd` (steel) | `10-hauptbahnhof-exterior.jpg`, `11-hauptbahnhof-interior.jpg` | `#5f7c8a` (glass), `#9ca4ab` (steel) |
| Bahnhof Friedrichstrasse clinker brick | `#8d9188` (weathered arch/glass mix) | `12-bahnhof-friedrichstrasse.jpg` | `#7d4a3a` (brick), `#556268` (iron arch) |
| Granitschale polished Markgrafenstein granite | `#7d695e` / `#5a4a41` | `21-granitschale-lustgarten.jpg` | `#7d695e` (bowl), `#5a4a41` (pedestal) |
| Altes Museum Rotunde coffer panels | `#8c4a46` (terracotta red) | `22-altes-museum-rotunde.jpg` | `#8c4a46` |
| Pergamonmuseum Muschelkalk limestone | `#c5bfb4` / `#dad4c8` | `27-pergamonmuseum.jpg` | `#c5bfb4` (ashlar), `#dad4c8` (cornice) |
| Bode-Museum bronze-copper dome patina | `#4b5a52` / `#5a7768` | `28-bode-museum.jpg` | `#4b5a52` (bronze-copper), `#5a7768` (ribs) |
| James-Simon-Galerie pale Kunststein | `#e5e0d5` | `30-james-simon-galerie.jpg` | `#e5e0d5` |
| Neue Synagoge Moorish yellow brick & terracotta | `#cca86c` / `#9b4c33` / `#265a7e` | `31-neue-synagoge.jpg` | `#cca86c` (yellow brick), `#9b4c33` (terracotta), `#265a7e` (glazed blue), `#e4b94a` (gilded dome) |
| Berliner Dach slate slope & bitumen deck | `#4e545b` / `#666c72` | `32-berliner-dach.jpg` | `#4e545b` to `#5c6268` (slate), `#9e4c38` to `#b05a40` (clay tile), `#666c72` (flat deck) |

## 2. Housing Typology Facades and Roofs

| Typology / Element | Photo Sample (Median / Range) | Reference / Existing `skin-berlin.ts` | Recommended Skin Hex |
|---|---|---|---|
| Gruenderzeit Altbau warm stone stucco | `#b6ada1` (q25 `#a19b8e`, q75 `#bdb5a8`) | `13-altbau-auguststrasse-mitte.jpg` | `#cfc6b6`, `#dfd4be`, `#d8be98`, `#c79d85`, `#bcc4b4`, `#b9c0c4` |
| Altbau rusticated plinth (Sockelgeschoss) | `#a29786` (q25 `#776c5b`, q75 `#ada494`) | `13-altbau-auguststrasse-mitte.jpg` | `#a49a89` |
| Altbau cornice and window surround | `#e6dfd1` | `13-altbau-auguststrasse-mitte.jpg`, `skin-berlin.ts` `#f4ecdc` | `#ebe3d3` |
| Altbau terracotta roof tiles (Biberschwanz) | `#9e4c38` | `skin-berlin.ts` MANSARD_TILE | `#a8513c`, `#b65d43`, `#8f4434` |
| Altbau standing-seam zinc crown | `#6c7379` | `skin-berlin.ts` `#666d73` | `#697076` |
| Hackesche Hoefe glazed courtyard brick | `#975859` (q25 `#774742`, q75 `#bb6e6d`) | `14-hackesche-hoefe-hinterhof.jpg` | `#9a5a4e` (brick), `#d9cfc0` (cream glaze) |
| GDR Plattenbau WBS 70 concrete panel | `#60616a` (shaded), `#b7b4ac` (washed aggregate) | `15-plattenbau-rathauspassagen.jpg` | `#bdbab2`, `#c8c3b8`, `#a9adb2` |
| GDR Plattenbau ceramic/terracotta gable | `#533735` (shaded clinker tile) | `15-plattenbau-rathauspassagen.jpg` | `#8f513e` |
| Postwar / 1990s Kritische Rekonstruktion stone | `#c8c0b2`, `#8e8a84` | Mitte block-edge limestone/plaster | `#cdc5b8`, `#a6a29c`, `#7c7f82` |

Note on `skin-berlin.ts`: The existing generic Berlin skin (`packages/builder/src/worlds/engines/street/layout/skin-berlin.ts`) already has warm stucco (`#efe1c6` to `#c2cad0`) and terracotta mansards (`#b65d43` to `#9a4b38`) suited to generic Altbau blocks. For the real Berlin map, adding cooler stone-grey Altbau stucco (`#b6ada1` measured on Auguststrasse), washed-aggregate Plattenbau slabs (`#bdbab2`), and pale Elbe/Silesian sandstone (`#cfc5b1`) prevents Mitte from looking overly pastel or uniformly terracotta.

## 3. Transit Fleet Liveries

| Operator / Vehicle | Photo Sample (Median) | Official Standard (RAL / Brand) | Recommended Skin Hex |
|---|---|---|---|
| BVG Traffic Yellow (Trams, Buses, U-Bahn) | `#ad8919` (M4), `#b29331` (Bus 100), `#c29d38` (U8 H) | RAL 1023 Verkehrsgelb (BVG `#f0d722` / `#f5c400`) | `#efc319` (matches existing `BERLIN_BVG_YELLOW` `#f0c419`) |
| BVG Tram white roof & charcoal window band | `#b8c1cd` (roof) / `#1e2226` (band) | `17-bvg-tram-alexanderplatz.jpg` | `#e4e7ea` (roof), `#1d2126` (band/glazing) |
| BVG Haltestelle green H-ring / U-Bahn blue sign | `#1f6b45` (H), `#004b87` (U-sign) | `17-bvg-tram-alexanderplatz.jpg`, `skin-berlin-streetscape.ts` | `#1c6b42` (Haltestelle), `#0b5294` (U-Bahn), `#006f35` (S-Bahn) |
| S-Bahn Berlin Crimson/Ruby Red (lower band) | `#b52734` (front apron), `#ae5858` (side) | RAL 3003 Rubinrot / DB S-Bahn Rot | `#b8252f` |
| S-Bahn Berlin Ochre / Sand Yellow (upper band) | `#ab8363` (lit side, q75 `#ba946b`) | Traditional Berlin Ochre (near RAL 1002/1024) | `#d9b566` |
| S-Bahn Berlin Charcoal roof and cab mask | `#2d3135` | `16-sbahn-ice-stadtbahn.jpg` | `#2b2f33` (mask), `#6b7075` (roof) |
| DB Fernverkehr ICE Light Grey body | `#dad7da` (front nose) | RAL 7035 Lichtgrau (`train-sets.ts` `#f1f2ee`) | `#eceee9` (reuse `db-ice-3neo` `#f1f2ee`) |
| DB Fernverkehr ICE Traffic Red stripe | `#ad6265` (shaded), `#cc1f28` (lit) | RAL 3020 Verkehrsrot (`train-sets.ts` `#e2001a`) | `#df1924` (reuse `db-ice-3neo` `#e2001a`) |
| DB Regio Traffic Red body & white doors | `#c81e24` / `#eceee9` | RAL 3020 Verkehrsrot / RAL 7035 | `#c91f28` (body), `#ebedea` (doors) |
| ODEG (RE1 / RE8) Slate, Yellow, Green/Red | Corporate livery | Dark slate + ochre-yellow + green/red accents | `#3a3f45` (body), `#e8b923` (yellow), `#007a4d` (green) |

## 4. Streetscape, Paving, Water, and Vegetation

| Element | Photo Sample (Median) | Reference / Existing `skin-berlin-streetscape.ts` | Recommended Skin Hex |
|---|---|---|---|
| Asphalt carriageway | `#565b60` | `skin-berlin-streetscape.ts` `#697176` | `#5e646a` |
| Berliner Gehwegplatten (35x35 cm concrete) | `#ab9477` (warm sun), `#c1c6cb` (neutral) | `15-plattenbau-rathauspassagen.jpg`, `skin-berlin-streetscape.ts` `#d8d2c5` | `#cfc9bc` |
| Mosaic granite cobble verge (Mosaikpflaster) | `#7f7568` (Gendarmenmarkt), `#8e887d` | `09-konzerthaus-gendarmenmarkt.jpg` | `#968f83` |
| Gas lantern enamel hood (BAMAG U7) | `#81a882` (sunlit hood) | `08-berlin-gas-lantern.jpg` (RAL 6011 Resedagruen) | `#6e8c6b` |
| Gas lantern cast-iron post / Schinkel mast | `#7b8068` (sage post), `#2f3b38` (dark iron) | `08-berlin-gas-lantern.jpg`, `skin-berlin-streetscape.ts` `#354643` | `#3a4b46` (Schinkel iron), `#68735e` (BAMAG post) |
| Spree river daytime water | `#3f5e62` | Deeper, more greenish-grey than `skin-berlin-streetscape.ts` `#578e96` | `#34565a` (base), `#284448` (deep) |
| Linden (Tilia) boulevard foliage | `#567f4d` | `skin-berlin-streetscape.ts` BERLIN_LINDEN_FOLIAGE | `#58864f`, `#689659`, `#4b7445` |

## 5. Night Signature Lighting

| Light Source | Photo Sample / Kelvin | Reference | Recommended Emissive Hex |
|---|---|---|---|
| Berlin gas lantern glow (2,700 to 3,000 K) | Warm golden amber | `08-berlin-gas-lantern.jpg`, `skin-berlin-streetscape.ts` `#ffe29a` | `#ffd982` |
| Monument floodlight (Dom, Brandenburger Tor) | `#d9b06b` (lit sandstone), `#594a2e` (water reflection) | `20-berlin-night-dom.jpg` | `#f4cf88` (uplight), `#262118` (dark Spree base) |
| Fernsehturm aviation beacons & lit sphere | Bright aviation red + cool white sphere ring | `03-fernsehturm.jpg` | `#ff2929` (beacons), `#dce8f5` (sphere deck) |
| Reichstag dome internal night glow | Warm-white diffused glass cone | Foster dome lighting | `#f7e8c4` |
| Modern boulevard LED (Unter den Linden) | Neutral-warm 3,000 to 3,500 K | `03-fernsehturm.jpg` | `#f5e2bd` |
| Spree night water base (dark between lights) | `#131b2a` (sky/water shadow) | `20-berlin-night-dom.jpg` | `#0f1722` |
