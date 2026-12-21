# Third-party notices

This file records third-party data, model, font, portrait and software credits
carried by the Noopolis builder and website. It is an attribution record, not a
legal clearance.

## City maps and artwork

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
  under the Open Database License (ODbL 1.0). The city definitions in
  `packages/registry/cities` record local datasets and credits.
- Amsterdam roofs use simplified [3DBAG](https://docs.3dbag.nl/en/copyright/)
  data from tudelft3d and 3DGI under CC BY 4.0. Amsterdam trees include Bomen
  (stamgegevens) from Directie V&OR, Gemeente Amsterdam (published by Datateam
  Beheer Openbare Ruimte at
  `https://api.data.amsterdam.nl/v1/bomen/stamgegevens/`; dataset metadata
  states "openbaar, tenzij anders aangegeven / behoudens uitzonderingen"
  without a standard license URI; formal municipal reuse terms remain
  unconfirmed).
- Berlin trees include Baumbestand Berlin from Senatsverwaltung für Mobilität,
  Verkehr, Klimaschutz und Umwelt under `dl-de/zero-2.0`.
- Buenos Aires buildings, trees and blocks use Tejido Urbano, Arbolado Público
  Lineal 2017-2018 and Manzanas from Gobierno de la Ciudad de Buenos Aires under
  CC BY 2.5 AR.
- Athens terrain: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014
  and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by
  the European Union and ESA; all rights reserved. The organisations in charge
  of the Copernicus programme by law or by delegation do not incur any
  liability for any use of the Copernicus WorldDEM-30.
- Rome uses Regione Lazio Carta Tecnica Regionale Numerica (CTRN) 1:5.000
  DTM passo 5mt 2002-2003 (CC BY 4.0,
  `https://www.regione.lazio.it/cittadini/urbanistica/sistema-informativo-territoriale-regionale/consultazione-archivi`),
  Pleiades points (CC BY 3.0), Lanciani Forma Urbis Romae 1893-1901
  (Public Domain; Edizioni Quasar scans), OpenStreetMap coordinates (ODbL 1.0),
  and SITAR Open Geoservices by Soprintendenza Speciale Archeologia Belle Arti
  e Paesaggio di Roma (`https://www.archeositarproject.it/open-data/`,
  CC BY-SA 4.0 `https://creativecommons.org/licenses/by-sa/4.0/`).
- Pompeii uses [Pompeii Linked Open Data](https://p-lod.org/) / PBMP (CC BY,
  `urn:p-lod:id:pompeii`), Pleiades (CC BY 3.0), and TINITALY 1.1 (Tarquini,
  Isola, Favalli, Battistini, Dotta 2023, INGV, CC BY 4.0,
  `https://doi.org/10.13127/tinitaly/1.1`).
- Evian terrain uses
  [AWS Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
  (Terrarium z12 tiles `12/2122/1450` and `12/2123/1450`, sole contributing
  source `eudem/eudem_dem_5deg_n45e005.tif`): Produced using Copernicus data
  and information funded by the European Union - EU-DEM layers; Generated using
  European Union's Copernicus Land Monitoring Service information
  (`https://land.copernicus.eu/en/data-policy`; modified: filtered, smoothed,
  water-flattened, resampled).
- Regional terrain for Pompeii uses
  [AWS Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
  (Terrarium): Europe terrain data produced using Copernicus data and
  information funded by the European Union - EU-DEM layers; global GMTED2010
  and SRTM terrain data courtesy of the U.S. Geological Survey.
- The derived ancient paintings atlas (`ancient-paintings.ktx2`) is licensed
  under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
  Layer 12 includes a cropped photograph of Achilles and Briseis by Sailko,
  CC BY-SA 3.0 (`https://commons.wikimedia.org/wiki/File:Achille_costretto_a_cedere_briseide_a_ad_agamennone,_9105,_01.JPG`;
  changes: crop, KTX2 layer 12). Other open-image layers use Metropolitan Museum
  of Art (CC0 1.0) and Wikimedia Commons public-domain tagged photographs by
  Gary Todd and museums.

## 3D models

- Adult character heads in the ten Almagro resident models (`almagro-*.glb`,
  excluding `almagro-child.glb`) and the two customizable adult bases
  (`custom-man.glb`, `custom-woman.glb`) use head geometry derived from
  [Google GNM](https://github.com/google/gnm) and its
  [v4 head model](https://huggingface.co/google/gnm-v4) under the Apache
  License 2.0, including the MIT notice for Salvador Medina's tongue meshes
  (full text in `docs/GNM-LICENSE.txt` and `third-party-notices.txt`).
- Adult bodies, the 65-joint rig, hair, the child model (`almagro-child.glb`)
  and tailored clothing (`tailored-cc0.v1`) use CC0 MakeHuman and MPFB2 assets.
- Five tree groups (`elm`, `plane`, `linden`, `maple`, `blossom`) and the tree
  crown atlas (`trees/crowns.ktx2`) use
  [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (revision
  `d3cfc7a`, MIT License, Copyright (c) 2026 SamG-Coder and contributors).

## Fonts, portraits and captures

- DM Sans (`dm-sans-latin-wght-normal-*.woff2` and sign outlines in
  `city-sign-font.ts`) is Copyright 2014 The DM Sans Project Authors
  (`https://github.com/googlefonts/dm-fonts`), licensed under the SIL Open Font
  License 1.1 (full text in `font-license.txt` and `third-party-notices.txt`).
- The nine fictional portraits in `cast.webp` are resized from an AI-generated
  image created on 2026-11-21 using OpenAI `gpt-image` (C2PA metadata was
  stripped during WebP conversion). They are not photographs of real people.
- Preset covers, landing clips, and home/build preview tiles are captures of
  the simulation. The city data credits above also apply to those views.

## Third-party software

The packaged builder and static site bundle open-source libraries under their
own licenses, including:

- `three` (MIT) and its Basis Universal KTX2 transcoder (Apache-2.0)
- `react`, `react-dom`, `@base-ui/react`, `fflate`, `zod`, `astro`,
  `@astrojs/starlight`, `cookie` (MIT)
- `yaml` (ISC)
- `wouter` (Unlicense)
- `@huggingface/transformers` and `@mlc-ai/web-llm` (Apache-2.0)

Optional in-browser AI model weights listed in the builder catalog are not
shipped with this site; they are fetched directly by the user at runtime from
third-party hosts under each model family's own license and terms.
