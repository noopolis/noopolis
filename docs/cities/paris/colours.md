# Measured Paris Colour Palette

Every raw hex value below was sampled directly from uncompressed 24-bit RGB pixels decoded from the Wikimedia Commons reference photos in `references/` (using `sips -s format bmp` and median/percentile sampling over targeted material regions). Following the Noopolis convention in `train-sets.ts` and `skin-amsterdam-landmarks.ts`, the "Recommended Skin Albedo" column adjusts backlit or over-lit photo readings slightly so shaded Three.js faces retain accurate Parisian hue and contrast.

## 1. Facades and Masonry

| Material | Raw Measured Hex | RGB | Source Photo | Recommended Skin Albedo |
|---|---|---|---|---|
| Lutetian limestone (sunlit cathedral, cleaned) | `#d5c4ab` | 213, 196, 171 | `01-notre-dame.jpg` | `#d4c5ab` |
| Lutetian limestone (sunlit buff, Saint-Eustache) | `#dfccbb` | 223, 204, 187 | `09-saint-eustache.jpg` | `#dac8b4` |
| Haussmann dressed cream limestone | `#d1c6a7` | 209, 198, 167 | `11-haussmann-facade.jpg` | `#cfc3a5` |
| Medieval riverfront limestone (Conciergerie) | `#a08f7d` | 160, 143, 125 | `08-conciergerie.jpg` | `#a69684` |
| Marais faubourg warm lime render | `#9d9584` | 157, 149, 132 | `07-centre-pompidou-street.jpg` | `#c8beaa` |
| Place des Vosges Louis XIII brick | `#c18e5f` | 193, 142, 95 | `13-marais-place-des-vosges.jpg` | `#b56b4e` |
| Weathered Seine bridge stone (Pont Neuf) | `#5e5b56` | 94, 91, 86 | `06-pont-neuf.jpg` | `#8f877b` |
| Seine stone quay wall | `#786d5a` | 120, 109, 90 | `08-conciergerie.jpg` | `#847a69` |

## 2. Roofs, Metals, and Chimneys

| Material | Raw Measured Hex | RGB | Source Photo | Recommended Skin Albedo |
|---|---|---|---|---|
| Parisian standing-seam zinc (lit seam) | `#616673` | 97, 102, 115 | `12-paris-zinc-roofs.jpg` | `#7d8794` |
| Parisian zinc sheet (cool sky-lit shadow) | `#2d3a50` | 45, 58, 80 | `12-paris-zinc-roofs.jpg` | `#5d6878` |
| Angers slate dome / mansard | `#656466` | 101, 100, 102 | `11-haussmann-facade.jpg` | `#4c5259` |
| Conciergerie conical slate roof | `#74635b` | 116, 99, 91 | `08-conciergerie.jpg` | `#4b5159` |
| Notre-Dame weathered lead roof | `#837c84` | 131, 124, 132 | `01-notre-dame.jpg` | `#6e747c` |
| Terracotta chimney pots (mitrons, lit side) | `#966548` | 150, 101, 72 | `12-paris-zinc-roofs.jpg` | `#a45d3c` |
| Copper verdigris ornament / spire trim | `#497d75` | 73, 125, 117 | `11-haussmann-facade.jpg` | `#4f7d73` |

## 3. Street Furniture, Signage, and Accent Architecture

| Material | Raw Measured Hex | RGB | Source Photo | Recommended Skin Albedo |
|---|---|---|---|---|
| Wallace fountain ("vert wagon" green) | `#2b3c42` | 43, 60, 66 | `14-wallace-fountain.jpg` | `#233b34` |
| Morris column ("vert wagon" gloss green) | `#3b463e` | 59, 70, 62 | `15-morris-column.jpg` | `#2b4036` |
| Guimard Metro cast iron (patinated bronze-green) | `#788760` | 120, 135, 96 | `16-guimard-metro.jpg` | `#5f7354` |
| Guimard Metro amber-red glass globe | `#5b3c3a` | 91, 60, 58 | `16-guimard-metro.jpg` | `#b83b2a` (lit `#e66a3c`) |
| Guimard "METROPOLITAIN" enameled sign | `#f1eabe` | 241, 234, 190 | `16-guimard-metro.jpg` | `#ebd99d` |
| Paris royal-blue enamel street plaque | `#2e364f` | 46, 54, 79 | `07-centre-pompidou-street.jpg` | `#1e3768` |
| Centre Pompidou exterior blue HVAC duct | `#306990` | 48, 105, 144 | `07-centre-pompidou-street.jpg` | `#1d64a8` |

## 4. Water, Ground, and Parks

| Material | Raw Measured Hex | RGB | Source Photo | Recommended Skin Albedo |
|---|---|---|---|---|
| Seine water (overcast daylight surface) | `#939da8` | 147, 157, 168 | `18-seine-batobus.jpg` | `#4a605d` |
| Seine water (shaded olive-grey channel) | `#494836` | 73, 72, 54 | `08-conciergerie.jpg` | `#3d4e47` |
| Paris asphalt / granite roadway | `#a0a9ac` | 160, 169, 172 | `20-ratp-bus-idfm.jpg` | `#63676b` |
| Paris mastic sidewalk | `#d9cfc8` | 217, 207, 200 | `14-wallace-fountain.jpg` | `#8f8d88` |
| Park limestone gravel (sable stabilise) | `#aa927a` | 170, 146, 122 | `13-marais-place-des-vosges.jpg` | `#c5b699` |
| Formal park clipped lawn | `#434a17` | 67, 74, 23 | `13-marais-place-des-vosges.jpg` | `#4e6934` |

## 5. Transport Liveries (RATP / IDFM / Seine)

| Material | Raw Measured Hex | RGB | Source Photo | Recommended Skin Albedo |
|---|---|---|---|---|
| IDFM Metro MP 14 sky-blue livery stripe | `#739ceb` | 115, 156, 235 | `19-ratp-mp14.jpg` | `#6ec4e8` |
| IDFM Metro MP 14 white car body | `#cbc3d8` | 203, 195, 216 | `19-ratp-mp14.jpg` | `#eef0f2` |
| IDFM Metro MP 14 black cab mask | `#050505` | 5, 5, 5 | `19-ratp-mp14.jpg` | `#171a1e` |
| IDFM Bus silver-grey front fascia | `#b59b81` | 181, 155, 129 | `20-ratp-bus-idfm.jpg` | `#b8bcc0` |
| Batobus white hull | `#dbe5f1` | 219, 229, 241 | `18-seine-batobus.jpg` | `#edf0f3` |
| Batobus blue side band | `#0e2e81` | 14, 46, 129 | `18-seine-batobus.jpg` | `#1c4596` |
| Legacy RATP jade green (spec reference, not in MP 14 photo) | *(unmeasured in photo)* | *(brand spec)* | *(see gap in checklist.md)* | `#00aa91` |

## 6. Night Lighting and Stained Glass

| Material | Raw Measured Hex | RGB | Source Photo | Recommended Skin Albedo |
|---|---|---|---|---|
| Floodlit Lutetian limestone at night (Louvre) | `#f3b46f` | 243, 180, 111 | `04-louvre-pyramid-night.jpg` | `#e8b36b` |
| Louvre Pyramid warm interior glow | `#bbb595` | 187, 181, 149 | `04-louvre-pyramid-night.jpg` | `#f0d592` |
| Hotel de Ville floodlit facade | `#8d7455` | 141, 116, 85 | `05-hotel-de-ville.jpg` | `#dfb97c` |
| Gare de Lyon illuminated clock dial | `#fefefe` | 254, 254, 254 | `10-gare-de-lyon.jpg` | `#f7ecc8` |
| Sainte-Chapelle stained glass (cobalt-violet) | `#6059d7` | 96, 89, 215 | `02-sainte-chapelle.jpg` | `#4a4fd4` |
| Sainte-Chapelle starry vault (midnight blue) | `#252426` | 37, 36, 38 | `02-sainte-chapelle.jpg` | `#1d2b53` |
