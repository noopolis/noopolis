# Ancient City Materials and Paving (Imperial Rome AD 320 and Classical Athens c. 400 BC)

This document records the archaeological sources, material choices, texture scales, distance filtering, and explicit uncertainties behind the surface rendering paths for Imperial Rome (`map.city === "rome"`) and Classical Athens (`map.city === "athens"`).

## 1. Verified Target Dates

- **Imperial Rome: AD 320** (reign of Constantine I, matching `docs/cities/rome/sources.md`). Monumental core at full classical development after the Maxentian and Constantinian restorations, before imperial focus shifted to Constantinople.
- **Classical Athens: c. 400 BC** (late 5th / early 4th century BC, immediately after the restoration of democracy in 403 BC, matching `docs/cities/athens/research.md`). Precedes Hellenistic and Roman paving interventions (such as the Roman-era stone paving of the Panathenaic Way).

## 2. Diagnosis: Why Ancient Cities Fell Behind Modern Cities

Before this change, `city-backdrop.ts` omitted `streetSurface` for all `era === "ancient"` cities so modern Dutch/European street shaders (`streetFinish`) would not leak onto ancient maps. That left Rome and Athens without material detail:

1. **Flat untextured walls**: `facade-shader.ts` skipped `masonry(...)` and fell back to vertex albedo plus a weak horizontal sine wave (`sin(up * 18.0) * 0.022`). Neither Roman *opus latericium* / *opus vittatum mixtum* nor Athenian limestone socles and lime plaster were drawn.
2. **Flat untextured roofs**: Rome and Athens use `customWallRoof` palettes rather than Amsterdam's `RoofCover` tagging, so pitched terracotta *insula* and *oikos* roofs rendered as flat untextured polygons.
3. **Oversized or blurry paving**: Roman *basoli* cells (`0.52` city units = `1.25 m`) and travertine Forum slabs (`0.62 x 1.02` units = `1.49 x 2.46 m`) were oversized and lacked stone grain, crown doming, or weathered joints. Classical Athens' packed-earth roads and Agora (`Surface.gravel`) showed soft low-frequency noise without mineral pebbles, limestone dust, or potsherd grit. `Surface.basalt` (18) and `Surface.ashlar` (19) were also skipped in `ground-detail-chunks.ts`.

## 3. Archaeological Sources and Material Specification

All textures are procedurally synthesized in `packages/builder/src/worlds/shared/three/ancient-texture.ts` (one 256x256 mipmapped linear RGBA `DataTexture`, ~341 KB with mipmaps, generated lazily only when `ancientMaterial > 0` and disposed with `SceneMaterials`). No third-party textures or unlicensed assets are used.

### Imperial Rome (AD 320, `ancientMaterial = 1`)

| Surface | Archaeological Basis | Rendering Choice & Scale (`1 unit = 2.4 m`) |
|---|---|---|
| **Roadways (*selce* / *basoli*)** | Polygonal Alban Hills leucitite lava blocks (*basoli*), excavated at 30 to 65 cm across on the Via Sacra and Forum Romanum (LTUR; Platner & Ashby). | Domain-warped Voronoi polygons at `0.30 u` (~72 cm, scaled slightly for human-scale readability), cool slate to warm charcoal block variation, domed crowns, subtle traffic-rut darkening, warm sandy pozzolana joints. |
| **Fora & plazas (*lapis Tiburtinus*)** | Rectangular Tiburtine travertine flagstones (~0.8 to 1.5 m modular layouts in the Forum Romanum and Imperial Fora; LTUR "Forum Romanum"). | Coursed ashlar slabs at `0.38 x 0.62 u` (~0.91 x 1.49 m) with directional sedimentary banding, porous mineral grain, bevelled edges, and dusty lime joints. |
| **Sidewalks & kerbs (*crepidines*)** | Raised travertine kerb blocks and stone sidewalk slabs bordering basalt roadways. | `0.38 u` kerb blocks and `0.28 u` sidewalk slabs with mineral grain and sunlit edge lips separating pedestrian walks from dark basalt roads. |
| **Brick walls (*opus latericium* / *opus vittatum mixtum*)** | Flat Roman triangular facing bricks (3.5 to 5 cm thick, 25 to 35 cm long) with thick pozzolana-lime mortar beds (1.5 to 2.5 cm), periodic *bipedales* leveling courses, and 4th-century Constantinian *opus vittatum mixtum* alternating tufa and brick bands (Ostia Antica; Lancaster; DeLaine). | 32 courses x 8 stretchers tiled at `1.10 x 0.96 u` (~7.2 cm course pitch, ~33 cm face), periodic bonding lines every `0.62 u` (~1.5 m), and alternating tufa/brick bands on ~26% of terracotta brick walls. |
| **Lime plaster (*tectorium*) & earth pigments** | Multi-coat lime-pozzolana plaster (*trullissatio* + *intonaco*), often finished with iron-oxide red ochre (*sinopis*) or waterproof *opus signinum* lower dadoes (Vitruvius VII; Ostia & Pompeii wall evidence). | Organic trowel mottling, fine sand grain, faint hairline crazing, and muted red-ochre / *opus signinum* ground-floor dadoes on ~48% of plastered domestic fronts. |
| **Roofs (*tegulae* & *imbrices*)** | Flat flanged pan tiles (~40 to 60 cm long x 30 to 45 cm wide) covered at vertical joints by half-round *imbrices* (Ostia Antica; JRA). | Slope-aligned tile courses (`0.165 x 0.225 u`) on pitched terracotta surfaces with cover-tile ribs, horizontal overlap shadows, and kiln-fired clay variation; mottled *cocciopesto* variation on flat terracotta roofs. |
| **Dirt, wear & terrain** | Capillary street damp at wall bases, rainwater wash under eaves, and volcanic tuff/earth hills (Palatine, Capitoline, Oppian). | Noise-modulated lower-wall damp (`up < 0.66 u`), eave wash, and slope-aware tuff strata on `Surface.plain` terrain meshes. |

### Classical Athens (c. 400 BC, `ancientMaterial = 2`)

| Surface | Archaeological Basis | Rendering Choice & Scale (`1 unit = 2.4 m`) |
|---|---|---|
| **Roads & Agora (Panathenaic Way)** | Excavations by the ASCSA (Thompson & Wycherley, *Agora XIV*; T. L. Shear Jr.) show the Classical Agora and Panathenaic Way were hard-packed earth, crushed limestone gravel, and potsherds (*ostraka*), not stone-paved until the Roman period. | Multi-scale packed Attic earth and crushed limestone pebbles (`ancientTile.r` + `ancientTile.g`), organic worn-earth compaction, pale limestone chips, and sparse terracotta potsherd flecks. |
| **Kerbs, steps & thresholds** | Dressed Attic grey and *poros* limestone curbstones and threshold blocks. | `0.38 u` dressed limestone kerb blocks and `0.28 u` slab courses with warm buff-grey variation and dusty joints. |
| **Domestic walls (*lithologema* + *plinthoi* + *koniamata*)** | Excavated Athenian Agora, Areopagus north-slope, and Olynthos courtyard houses used sun-dried mudbrick over a 0.5 to 1.0 m Attic limestone rubble socle, coated in coarse lime plaster (ASCSA *Agora XIV*). | Dressed/polygonal grey-buff limestone socle on lower `0.34 to 0.42 u` (~0.82 to 1.0 m), hand-troweled limewash plaster above, occasional muted Attic ochre lower dado (~30%), and pale limestone dust splashback at the foot. |
| **Civic & temple stone** | Pentelic marble (warm iron-oxide honey patina) and stuccoed *poros* limestone ashlar (YSMA; ASCSA). | Coursed ashlar joints (`0.48 x 0.24 u`) with subtle honey-gold mineral variation while preserving authored landmark polychromy. |
| **Roofs (Laconian & Corinthian tiles)** | Athenian Agora Pentelic marble Tile Standard (~60 to 70 cm long x 50 to 60 cm wide; ASCSA; Winter). | Slope-aligned terracotta tile courses (`0.185 x 0.245 u`) with cover-tile ribs, lap shadows, and warm terracotta-to-slipped-brown variation. |
| **Acropolis & Attic hills** | Grey-blue crystalline limestone cliffs (Acropolis, Areopagus, Pnyx) and dry Attic earth/scrub slopes. | Slope-aware limestone bedding strata on steep terrain (`Surface.plain`) and dry Mediterranean dust/grass variation on `Surface.grass`. |

## 4. Uncertainty and Scope Boundaries

- **Exposed brick vs. plastered *insulae* in AD 320 Rome**: Scholars debate what share of Roman apartment blocks left *opus latericium* / *opus vittatum* exposed versus lime-plastered. The shader follows each building's existing palette assignment rather than overriding city palettes.
- **Exterior domestic pigment saturation in Classical Athens**: Exterior lime plaster rarely survives in situ; domestic ochre dadoes are kept muted and earth-toned.
- **Readable human-scale texel sizing**: *Basoli* (`0.30 u` = 72 cm) and roof tiles (`0.165 to 0.185 u` = 40 to 44 cm) sit at the upper end of published archaeological ranges so joints and ribs stay legible at human street zoom without aliasing.
- **Distance filtering**: Every procedural joint, brick course, tile rib, and pebble fleck is attenuated via screen-space derivatives (`fwidth` / `sharp(...)`) alongside hardware trilinear mipmapping on `ancientTile`, eliminating shimmer at overview zoom.
- **Protection of modern cities and Pompeii**: `ancientMaterial` is set only for `"rome"` (`1`) and `"athens"` (`2`) in `city-backdrop.ts`. Modern cities (Amsterdam, Paris, Berlin, Tokyo, Florence, Buenos Aires, New York, Doral, Evian) and Pompeii have `ancientMaterial = 0`, bypass all ancient shader branches, and never allocate `ancientTile`.
