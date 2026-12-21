# Third-party notices

## City data and artwork

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  under the Open Database License. The [city definitions](packages/registry/cities)
  record local datasets and credits. See also the [city source notes](docs/cities).
- Amsterdam roofs use simplified [3DBAG](https://docs.3dbag.nl/en/copyright/)
  data from tudelft3d and 3DGI under CC BY 4.0. Amsterdam trees include
  Bomen from Gemeente Amsterdam. Berlin trees include Baumbestand Berlin
  under dl-de/zero-2.0.
- Buenos Aires buildings, trees and blocks use Tejido urbano, Arbolado público
  lineal and Manzanas from Buenos Aires Ciudad under CC BY 2.5 AR.
  See [Almagro sources and transformations](docs/cities/buenos-aires-almagro/sources.md).
- Rome uses Regione Lazio terrain data (CC BY 4.0) and Pleiades points
  (CC BY 3.0). See [the terrain and street sources](docs/cities/rome/sources.md).
- Pompeii uses [Pompeii Linked Open Data](https://p-lod.org/)
  (CC BY, `urn:p-lod:id:pompeii`). See [the reconstruction sources](docs/cities/pompeii/sources.md).
- The derived ancient paintings atlas is licensed under
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
  It includes a cropped photograph of Achilles and Briseis by Sailko.
  The [image register](packages/builder/src/worlds/engines/street/layout/pompeii-paintings-credits.ts)
  records credits, source URLs and changes for individual layers.
- For the Athens terrain notice and processing details see
  [Copernicus WorldDEM-30 credits](docs/cities/countryside.md#athens).
- Terrain from [AWS Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
  includes European terrain produced using Copernicus data and information
  funded by the European Union (EU-DEM). Global GMTED2010 and SRTM terrain
  data are courtesy of the U.S. Geological Survey. See the [Pompeii](docs/cities/pompeii/sources.md)
  and [Evian](docs/cities/evian/sources.md) source records.

## Models

- The [custom adult characters](docs/custom-characters.md) use head geometry
  derived from [Google GNM](https://github.com/google/gnm) and its
  [v4 head model](https://huggingface.co/google/gnm-v4). Faces are fitted to
  the character rig and packed into game meshes. See the [upstream Apache 2.0
  license and MIT notice for Salvador Medina's tongue meshes](docs/GNM-LICENSE.txt).
- The adult bodies, rigs and hair use CC0 MakeHuman and MPFB2 assets.
  Their tailored clothing is CC0.
- Five tree groups use [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree).
  See the [MIT notice](packages/builder/src/worlds/shared/three/trees/ProcThreeTree.LICENSE)
  and [tree model build notes](packages/builder/src/worlds/shared/three/trees/AGENTS.md).

## Fonts and illustrations

- DM Sans is copyright 2014 The DM Sans Project Authors. See the
  [SIL Open Font License 1.1 and sign outlines](packages/builder/src/worlds/shared/layout/city-sign-font.ts).
- The nine fictional portraits in `cast.webp` are resized from an AI-generated image.
- The [preset covers](packages/builder/scripts/capture-preset-covers.ts)
  and [landing clips](packages/builder/scripts/capture-landing-media.ts)
  are captures of the simulation. The city data credits above also apply to these views.
