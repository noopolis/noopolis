# Ancient wall paintings, mosaics, election notices and graffiti

## Overview and city reuse

The ancient paintings kit lives in shared layout and Three.js modules with zero city-specific branching in the renderer. Any ancient city (Pompeii, Rome, Athens, or later cities) can supply per-city inscriptions, room mappings, wall/floor bindings, and image credits without adding load cost to cities that do not register data (Rome and Amsterdam controls stay unchanged).

- **Layout kit (no three.js, no DOM):** `packages/builder/src/worlds/engines/street/layout/ancient-paintings-types.ts`, `ancient-paintings-kit.ts`, `ancient-paintings-house.ts`, `ancient-paintings-registry.ts`.
- **Shared GPU pass:** `packages/builder/src/worlds/shared/three/ancient-paintings-atlas.ts`, `ancient-inscriptions-atlas.ts`, `painting-shader.ts`, `painting-surfaces.ts`, plus the compressed atlas `ancient-paintings.ktx2`.
- **Streamed tile integration:** `packages/builder/src/worlds/engines/street/three/city-paintings.ts` hooked into `city-backdrop.ts`.
- **Pompeii AD 79 data and placements:** `pompeii-paintings-credits.ts`, `pompeii-paintings-inscriptions.ts`, `pompeii-paintings-rooms.ts`, `pompeii-paintings-placements.ts`.

To add paintings to Rome, Athens, or a future ancient city:

1. Create `<city>-paintings-inscriptions.ts`, `<city>-paintings-rooms.ts`, and `<city>-paintings-placements.ts` exporting a `CityPaintingsData` table and a `resolve<City>Paintings(map)` function.
2. Register the city in `ancient-paintings-registry.ts`.
3. Reuse the shared 20-layer `ancient-paintings.ktx2` styles and mosaics (or extend the baker in `packages/builder/scripts/bake-ancient-paintings.ts` with new open/procedural layers).

## Painted surfaces supported

| Category | Kit identifiers / Atlas layers | Notes |
| --- | --- | --- |
| Four Pompeian wall styles | `first` (layer 0), `second` (1), `third-black` (2), `third-red` (3), `fourth-red-yellow` (4), `fourth-yellow-white` (5), `neutral-dado` (8) | First Style painted stucco masonry blocks; Second Style architectural illusion; Third Style flat black/red fields with thin ornament and central vignette; Fourth Style fantastic framing with panels; neutral plaster with red dado for shops and excluded addresses. |
| Mosaic and mortar floors | `mosaic-bw` (layer 6), `opus-sectile` (7), `cocciopesto` (9), `emblema` (10, 15, 16, 17, 18) | Black-and-white geometric tesserae, polychrome marble opus sectile, cocciopesto with white tessera lattice, and framed central emblemata. |
| Framed mythological / still-life panels | Layers 11 to 14, 19 | Placed inside wall style bays via `insetArtwork` on `WallPaintingBinding`. |
| Painted election notices and trade signs | `programmata`, `sign` (`red_ochre_dipinto`, `black_dipinto`) | Rendered on demand into a mipmapped `1024x1024` (4x12 = 48 slots) procedural Roman *capitalis rustica* stroke atlas on weathered whitewashed *album* plaster bands. |
| Scratched graffiti | `graffito` (`scratched_graffito`) | Fine incised stylus strokes on transparent ground over plaster/stucco, fading cleanly at street distance. |

## Stable surface ID interface (house kit integration)

The kit aligns with the stable surface IDs defined in `docs/cities/ancient-house-kit.md` (`feat/pompeii-housekit`):

| Surface | Stable ID |
| --- | --- |
| Floor | `<plot>/<room>/floor` |
| Interior wall | `<plot>/<room>/wall/<edge>` |
| Exterior wall | `<plot>/wall/<edge>` |
| Reserved entrance mosaic | `r6-i8-p5/1/cave-canem` |

Call `paintHouseSolids(solids, wallBindings, floorBindings, buildingIndex, excludedAddresses, toWorld)` directly against an ancient house kit `CitySolids` (or `extractSurfacesFromSolids` and `applyPaintingsToSolids` for world-space solids) before flattening vertices. In Pompeii, this branch binds live onto the merged house kit:

1. Applies all 43 CIL IV inscriptions onto their recorded walls (using housekit's doorway-cut exterior piers so notices never cross an open shop or house entrance), plus Forum monument styles and floors aligned to `forumPoint` frames and House of the Faun mosaics.
2. Binds the 20-room House of the Tragic Poet (`r6-i8-p5`) directly onto its surveyed housekit surface IDs in `pompeii-paintings-rooms.ts`: Cave Canem inside `r6-i8-p5/1/cave-canem`, Wedding of Zeus & Hera on `r6-i8-p5/3/wall/5`, Achilles & Briseis on `r6-i8-p5/3/wall/8`, Admetus & Alcestis on `r6-i8-p5/8/wall/6`, Choragus Mosaic on `r6-i8-p5/8/floor`, Sacrifice of Iphigenia on `r6-i8-p5/10/wall/17`, Fourth Style Still Life on `r6-i8-p5/15/wall/7`, and polygon-clipped B&W geometric / cocciopesto floors seated cleanly below housekit's 3D borders, impluvium, and peristyle garden.
3. Keeps both Lupanar plots (`r7-i12-p18`, `r7-i12-p20`) strictly on plain housekit plaster with zero artworks or graffiti.

## Distance LOD, streaming and GPU budget

- **Compressed atlas:** `packages/builder/scripts/bake-ancient-paintings.ts` compiles 20 `256x256` layers with 9 Kaiser mipmap levels into `ancient-paintings.ktx2` via Basis Universal ETC1S (`-linear -ktx2 -q 220 -comp_level 2`), occupying **258.5 KB** raw (~345 KB base64-inlined in the lazy async chunk `ancient-paintings-atlas.ts`). Cities without paintings never load this chunk.
- **Deferred upload and lazy tier resolution:** `ancientPaintingLevels` performs zero layout work during `cityBackdrop` startup; each tier resolves via `resolveCityPaintingTier` only once the camera reaches its zoom threshold. `paintTilePaintings` triggers KTX2 decoding and batched inscription canvas generation only when a visible tile actually contains paintings or decals, keeping city-overview opens and cold-start load budgets unaffected.
- **Two-tier tile streaming:** Street facades, Forum monuments, and public notices stream on `48`-unit tiles starting at `from = 6` projected pixels per unit. Close-range room interiors and mosaics stream on `16`-unit tiles starting at `from = 36` (~55 m from the camera at 1600x1000 fov 62), so only rooms near the camera load full detail and block/city zooms pay zero room cost.
- **Shader LOD and lighting:** `painting-shader.ts` reuses `sunShade`, `lampLight`, `responseLight`, `skyTint`, `lodFade`, and `STOREY_CUT` for seamless day/night lighting, applies `polygonOffset` (`-1, -1`) plus small surface offsets to prevent z-fighting, blends artworks toward mip `3.5` with `fwidth(vUv)` to avoid mosaic moire, softens notices at distance, and fades fine graffiti completely past close range.

## Content policy, licences and rejected sources

- **Zero sexual content:** `isSafePaintingText`, `isSafeInscription`, and `POMPEII_EXCLUDED_ADDRESSES` (`VII.12.18`, `VII.12.19`, `VII.12.20`, `VII.12.18-20`) block erotic frescoes, erotic graffiti, and brothel panels at both data and geometry-emission layers. Excluded addresses downgrade automatically to `neutral-dado` walls and `cocciopesto` floors.
- **Open licences only:** Every shipped layer in `POMPEII_PAINTING_CREDITS` (layers `0..19`) is Public Domain, CC0, CC BY, CC BY-SA (with full credit, original URL, licence link, changes, and ShareAlike derived marking), original procedural, or repainted, enforced by `isValidShippedCredit` in unit tests.
  - **Layer 12 (`Achilles and Briseis`, MANN inv. 9105):** Sailko, `CC BY-SA 3.0` (`https://commons.wikimedia.org/wiki/File:Achille_costretto_a_cedere_briseide_a_ad_agamennone,_9105,_01.JPG`, licence `https://creativecommons.org/licenses/by-sa/3.0/`, changes: `crop, KTX2 layer 12`). Because layer 12 adapts a ShareAlike photo, the derived painting asset `packages/builder/src/worlds/shared/three/ancient-paintings.ktx2` is licensed **CC BY-SA 3.0** (`https://creativecommons.org/licenses/by-sa/3.0/`).
- **Rejected sources log (`POMPEII_PAINTING_REJECTED`):**
  - `tragic-poet-cave-canem.jpg` (`File:Cave Canem - Warder (43085574205).jpg`): rejected after visual audit revealed a modern Dutch dog sign in Warder, Netherlands; replaced with a freshly repainted 128x128 tessera Cave Canem mosaic (layer 10).
  - `tragic-poet-admetus-alcestis.jpg` (`File:Affreschi romani - pompei - alcesti e admeto2.jpg`): rejected because it came from commercial newspaper `napoli.repubblica.it` under a questionable `PD-Art-100` tag; replaced with Gary Lee Todd's FlickreviewR-verified Public Domain Mark photograph (`File:Roman Fresco Admetus and Alcestis, from House of the Tragic Poet, Pompeii (48452647967).jpg`, layer 14).
  - All Lupanar (`VII.12.18`) wall panels and explicit graffiti, and House of the Vettii Priapus/cubiculum erotic panels: rejected under strict content policy.
  - Wikimedia CC BY-NC / CC BY-ND / restricted MANN and Pompeii in Pictures photos, and all Google imagery/data: rejected under licence and hard-limit rules.
- **Regenerating the atlas:** From the repo root (requires `basisu` and open reference JPEGs in `../.local-evidence/cities/pilot/sources/images/`), run:
  `node --conditions=noopolis-source packages/builder/scripts/bake-ancient-paintings.ts`
