# Ancient City Materials and Paving

This document records the archaeological sources, material choices, texture scales, distance filtering, and explicit uncertainties behind the surface rendering paths for Imperial Rome, Classical Athens and Pompeii.

## 1. Verified Target Dates

- **Imperial Rome: AD 320** (reign of Constantine I, matching `docs/cities/rome/sources.md`). Monumental core at full classical development after the Maxentian and Constantinian restorations, before imperial focus shifted to Constantinople.
- **Classical Athens: c. 400 BC** (late 5th / early 4th century BC, immediately after the restoration of democracy in 403 BC, matching `docs/cities/athens/research.md`). Precedes Hellenistic and Roman paving interventions (such as the Roman-era stone paving of the Panathenaic Way).
- **Pompeii, AD 79** before the eruption, following [the Pompeii register](pompeii/sources.md).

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

#### Rome in the detailed look

Sizes and tones were measured on 52 photographs of standing Roman remains and of rebuilt Roman roofs and gardens. One
fit over all of them takes the light of each day out, so the tones below (sRGB) are those of one common light. Lightness
of two surfaces is compared inside one picture. The other looks keep the table above.

| Part | Measured | Drawn (`rome-roofs.ts`, `rome-roof-chunks.ts`, `rome-ground-chunks.ts`, `rome-wall-chunks.ts`) |
|---|---|---|
| Roofs | Flat tiles of 46 by 60 cm under round cover tiles, mean tone 184, 140, 108, each tile another ochre, red or brown | A house the map gives no pitch gets a tiled roof of 21 degrees: hipped, or round a court two slopes with the larger one into the court. One in ten stays a terrace of lime and crushed tile. The rows lie as the vertex colour says, so they do not shake |
| Basalt street | Blocks of 45 to 65 cm, joints of 2 to 3 cm, mean tone 121, 120, 117 | One rounded polygon a block, domed and worn, no two alike. Swept: earth fills the joints and buries a few low blocks. Two dark, polished wheel tracks, wet shine only in rain |
| Kerbs and walks | Old travertine, 116, 112, 105: 0.3 to 1.2 times as light as the basalt beside it | Kerb blocks of 0.9 m, slabs with wide joints, earth over parts of them, moss in the joints |
| Open ground | Trodden earth, 135, 126, 113: dry and in the sun; paler than basalt | Paths, stones with their own small shade, damp, and dry grass only where nobody walks |
| Brick | 168, 139, 113; courses under 6 cm that go at about 20 m; stains and repairs of 1 to 5 m carry the picture | Courses with sunk dark joints near by, repairs, rain runs, soot under the eaves and dirt at the foot. Runs and damp are half as strong on houses people live in. No white band in every storey |
| Garden walls | Plaster over brick and tufa under a tile coping | One of three builds a wall (plaster, tufa net work, brick) with a socle, stains and places where the plaster fell |
| Plain house fronts | Walls of the House of Diana 0.90 to 1.00 m thick; doors stand 40 to 60 cm deep; jambs and lintels of travertine about 30 cm wide (Via Biberatica); thresholds with a long groove for upright planks and a door hole on the right; a small window over the shop door lights a loft; arches of upright brick | The eye is followed into every opening (`rome-front-chunks.ts`): jamb, head, threshold, planks or room, with the sun followed back out. Travertine frames on two brick houses of three, a timber beam under a brick arch on the rest, timber frames on plaster. Shops keep a counter on the left, shelves, a ladder to the loft and a back door |
| Doorsteps and balconies | Worn blocks before the shops of Ostia; brick vaults on travertine corbels in the Via Biberatica and on the corner house at Ostia, timber beams elsewhere | Steps wherever a threshold lies 28 cm to 1.1 m over the walk and three treads are enough. Vaults on some first floor balconies without a shop roof below, greyed timber on the others |
| Squares | Colosseum: travertine 17 m wide up to boundary stones, a road of large blocks outside. Trajan's Forum: white marble. Forum Romanum: travertine | The same three, and travertine on the level ground between the fora. The size of the marble slabs is a guess, and so is the paving between the squares |

Awnings, jars, benches and boards before the shops are instanced (`rome-street-dressing.ts`) and stand where the front
shader opens a shop (`openShop` mirrors it).

### Classical Athens (c. 400 BC, `ancientMaterial = 2`)

| Surface | Archaeological Basis | Rendering Choice & Scale (`1 unit = 2.4 m`) |
|---|---|---|
| **Roads & Agora (Panathenaic Way)** | Excavations by the ASCSA (Thompson & Wycherley, *Agora XIV*; T. L. Shear Jr.) show the Classical Agora and Panathenaic Way were hard-packed earth, crushed limestone gravel, and potsherds (*ostraka*), not stone-paved until the Roman period. | Multi-scale packed Attic earth and crushed limestone pebbles (`ancientTile.r` + `ancientTile.g`), organic worn-earth compaction, pale limestone chips, and sparse terracotta potsherd flecks. |
| **Kerbs, steps & thresholds** | Dressed Attic grey and *poros* limestone curbstones and threshold blocks. | `0.38 u` dressed limestone kerb blocks and `0.28 u` slab courses with warm buff-grey variation and dusty joints. |
| **Domestic walls (*lithologema* + *plinthoi* + *koniamata*)** | Excavated Athenian Agora, Areopagus north-slope, and Olynthos courtyard houses used sun-dried mudbrick over a 0.5 to 1.0 m Attic limestone rubble socle, coated in coarse lime plaster (ASCSA *Agora XIV*). | Dressed/polygonal grey-buff limestone socle on lower `0.34 to 0.42 u` (~0.82 to 1.0 m), hand-troweled limewash plaster above, occasional muted Attic ochre lower dado (~30%), and pale limestone dust splashback at the foot. |
| **Civic & temple stone** | Pentelic marble (warm iron-oxide honey patina) and stuccoed *poros* limestone ashlar (YSMA; ASCSA). | Coursed ashlar joints (`0.48 x 0.24 u`) with subtle honey-gold mineral variation while preserving authored landmark polychromy. |
| **Roofs (Laconian & Corinthian tiles)** | Athenian Agora Pentelic marble Tile Standard (~60 to 70 cm long x 50 to 60 cm wide; ASCSA; Winter). | Slope-aligned terracotta tile courses (`0.185 x 0.245 u`) with cover-tile ribs, lap shadows, and warm terracotta-to-slipped-brown variation. |
| **Acropolis & Attic hills** | Grey-blue crystalline limestone cliffs (Acropolis, Areopagus, Pnyx) and dry Attic earth/scrub slopes. | Slope-aware limestone bedding strata on steep terrain (`Surface.plain`) and dry Mediterranean dust/grass variation on `Surface.grass`. |

### Pompeii (AD 79, `ancientMaterial = 3`)

One scene unit is 2.4 m. The existing city map supplies the roads, plots, building names and terrain. No photographs, plans, model files or image textures were imported for these surfaces. [Pompeii sources](pompeii/sources.md) records the map and published measurements. [Colours](pompeii/colours.md) records the starting pigments.

| Surface | Evidence | Reconstruction and size |
|---|---|---|
| Vesuvian *basoli* | [Mau, pp. 227 to 229](https://www.gutenberg.org/files/42715/42715-h/42715-h.htm) describes tightly fitted polygonal lava blocks, uneven wear and broad ruts. Poehler (2017) and Tsujimura (1991) are the basis for the existing cart gauge. | Irregular cells about 59 cm across, worn crowns, grit and narrow dusty seams. Two grooves about 12 cm wide are shaded on the road triangles, 1.35 m centre to centre. They follow the street bends. Their exact paths, depths and continuity are conjectural. Foot streets keep the lava without the wheel marks. |
| *Crepidines* and kerbs | Mau records raised walks in stone, concrete or earth, with lava or tuff borders. Surface varies by property. | Existing raised walk gains about 20 cm over ordinary walks. Modelled as tuff with crushed tile in lime (*cocciopesto*), with nominal 91 cm long, 31 cm wide pale kerbs. Sarno limestone or tuff is a palette choice here. No claim that every kerb is limestone. Stepping stones, fountains and drain locations are separate from the paving treatment. |
| Forum | The [University of Virginia material inventory](https://pompeii.iath.virginia.edu/317/bld-mat.html) distinguishes the fine light limestone used here from porous local Sarno stone. | Staggered pale slabs, 91 by 148 cm, with wear, sediment bands, pores, joints and bright lips. Course direction, joint widths and individual flags are reconstructed. |
| Cut lava, Sarno limestone, grey Nocera and yellow tuff, fine limestone | Local lava, fossil-bearing Sarno limestone and tuff are documented in the same inventory and Mau, pp. 35 to 37. | Nominal 98 by 46 cm dressed block module. Dense dark grains in cut lava, elongated pores in Sarno stone, paler flecks and holes in tuff, directional bedding in fine limestone. Yellow tuff is a selectable warm variant. Exact quarries and courses remain uncertain. |
| *Opus incertum*, *reticulatum*, *latericium* | Mau and the material inventory describe irregular rubble, diagonal tuff work and thin fired facing, especially in repairs and at openings. | Irregular pieces about 21 to 29 cm, diamonds 9.6 cm per side, or thin brick faces 15.6 cm long on a 4.35 cm course including joints. Extent of exposed masonry is a reconstruction. A brick finish describes the face only. The flank of Eumachia uses net-faced tuff, the Forum front white marble. |
| White and coloured marble, imitation marble | The [Park guide, pp. 90 and 94](https://pompeiisites.org/wp-content/uploads/A-Guide-to-the-Pompeii-Excavations-2.pdf) records marble at Fortuna Augusta and cautions that the carved doorway now at Eumachia was relocated. [Yale, lecture 5](https://oyc.yale.edu/history-art/hsar-252/lecture-5) describes plaster over local stone and brick columns. The [Basilica](https://www.pompeionline.net/en/buildings-and-places/regio-viii/833-basilica-viii-1-1) has moulded imitation marble. | Folded mineral banding about 1 m apart with fine veins. White facing at Fortuna and Eumachia and coloured trim on the civic halls are reconstructed. No individual veneer or doorway is attributed on colour alone. The Basilica uses lime-coated columns with painted marble imitation on the secondary trim. |
| Lime plaster and pigments | Surviving wall finishes in the [Pompeii colour record](pompeii/colours.md). | Sand, trowel marks, lower-wall damp, red and ochre dadoes 1.0 to 1.3 m high. Anonymous bays use a repeatable reconstruction. Explicitly painted faces preserve the supplied pigment. The Lupanar uses plain plaster. |
| Floors | The Forum district material records distinguish *cocciopesto* at the Basilica and Lupanar, small stone cubes in the baths and *opus sectile* in temple interiors. | Crushed clay flecks in lime, tesserae about 11.5 mm wide, or lozenges with diagonals about 38 and 56 cm. These are sample patterns. Specific compositions and room placement belong to the building and floor plans. |
| Fired roof clay | The Roman pan and cover system documented above. | About 40 by 54 cm, with curved *imbrices* over seams between *tegulae*, overlap shading and kiln variation. Pitch comes from the model. |
| Timber, bronze and bare ground | Roman joinery, fittings and unpaved areas described by Mau. | Wavy wood fibres around 11 cm per group, mottled bronze with local oxidation, and dusty volcanic earth with fine grit at street distance. Grain, patina and soil colours are inferred. |
| The town in the Detailed look | Tones measured on photographs of the Via dell'Abbondanza, Via di Mercurio, Via Stabiana and the roofs over the Villa of the Mysteries, with the light of each picture taken out: lava 136 136 127, beaten walks 154 153 144, kerbs 164 161 154 (sRGB). Roof clay as measured for Rome. | Lava blocks of about 65 cm with the two grooves, kerbs partly of lava and partly of tuff, walks of lime or crushed tile. The map lays one level deck over a house; the shader draws it as roofs with two slopes 7 m wide, ridges, gutters and tiles of many tones. That division is a guess, and so are the box hedges and beds in the gardens, the chips and runs on the plaster, and the mix of dry grass and brown soil outside the walls. |

The 25 source profiles in `scripts/pompeii-sources/forum-district-materials.json` are transcribed into `skin-pompeii-materials.ts`. They combine Pompeii Linked Open Data (P-LOD, CC BY), OpenStreetMap contributors (ODbL) and published facts. The reference register in `material-references.json` identifies 17 public domain, CC0 and CC BY comparison images. These include later ruins, comparative sites and illustrations. No pixels were reused. The profile describes a representative finish per part. It does not imply that every surveyed room or fitting exists in the current mesh.

Use `buildingPaint("pompeii", "VII.8.1a", "floor")` for the Capitolium floor profile or pass `ancientPaint("whiteMarble", "#e6dfd0")` for an explicit face. The address selector also accepts mapped names. Three unnamed properties use surveyed points inside the parcel, including VII.12.18. The similarly named Casa del lupanare in Regio VI is a different property. Model builders that only supply pigments use the building palette before face shading. Explicit faces take precedence. Lamp and window flags stay separate. Tags fit in existing street and landmark vertex buffers. The same recipes can serve other cities without changing the existing Rome or Athens selection.

## 4. Uncertainty and Scope Boundaries

- **Exposed brick vs. plastered *insulae* in AD 320 Rome**: Scholars debate what share of Roman apartment blocks left *opus latericium* / *opus vittatum* exposed versus lime-plastered. The shader follows each building's existing palette assignment rather than overriding city palettes.
- **Exterior domestic pigment saturation in Classical Athens**: Exterior lime plaster rarely survives in situ; domestic ochre dadoes are kept muted and earth-toned.
- **Readable human-scale texel sizing**: *Basoli* (`0.30 u` = 72 cm) and roof tiles (`0.165 to 0.185 u` = 40 to 44 cm) sit at the upper end of published archaeological ranges so joints and ribs stay legible at human street zoom without aliasing.
- **Distance filtering**: Every procedural joint, brick course, tile rib, and pebble fleck is attenuated via screen-space derivatives (`fwidth` / `sharp(...)`) alongside hardware trilinear mipmapping on `ancientTile`, eliminating shimmer at overview zoom.
- **Modern cities** keep profile zero and do not allocate the ancient texture. Rome and Athens retain profiles 1 and 2.
