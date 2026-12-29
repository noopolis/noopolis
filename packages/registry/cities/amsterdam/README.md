# Amsterdam

The real map of Amsterdam's old centre, inside the Singelgracht. How a city folder works, and the commands that
fetch and bake it, are in [docs/cities.md](../../../../docs/cities.md). Never edit the baked files by hand.

| File | Holds | Written by |
|---|---|---|
| `city.json` | The configuration | Hand |
| `areas.geo.json` | Districts, neighbourhoods and landmarks | Hand |
| `map.json` | Buildings, water, land cover, ways, rails, stops, furniture and trees | `city-map-bake.ts` |
| `settled.json` | What settling the overlapping buildings changes | `city-map-settle.ts` |
| `roofs.json` | Each building's real roof | `city-map-bake-roofs.ts` |
| `roof-photos.json`, `roof-photos/` | Whole-house orthorectified, de-lit roof photo tiles (2048 near, 512 far) and 3D roof bodies (Detailed look) | Roof photo tile bake |
| `facades/` | Restored real-photo canal house facade atlases and manifest (Detailed look) | `city-facades-pilot.ts` |
| `street.json` | Houseboats, moored canal boats, parked cars, parked bicycles and street furniture | `city-map-bake-street.ts` |
| `transit.json` | The real public transport lines and stops | `city-transit-bake.ts` |
| `traffic.json` | The road traffic plan | The traffic bake |

## Sources and credits

- Map data © OpenStreetMap contributors, under the
  [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/).
- Trees: Bomen, Gemeente Amsterdam (open data) (source `Bomen (stamgegevens)`, Directie V&OR, Gemeente Amsterdam,
  published by Datateam Beheer Openbare Ruimte at `https://api.data.amsterdam.nl/v1/bomen/stamgegevens/`; dataset
  metadata states "openbaar, tenzij anders aangegeven / behoudens uitzonderingen" without a standard license URI, and
  formal municipal reuse terms remain unconfirmed). The register supplies tree kinds and heights where it has them;
  unidentified trees use a seeded garden mix.
- Red-light windows: they stand only where OpenStreetMap maps a window room, the `amenity=brothel` nodes on
  Oudezijds Achterburgwal, Oudezijds Voorburgwal and the alleys around them (`night.windows[0].rooms`, each with its
  node id; © OpenStreetMap contributors, ODbL), read through the Overpass API on 2026-12-12. Trompetterssteeg has no
  window rooms: its windows have closed ([Atlas Obscura](https://www.atlasobscura.com/places/trompettersteeg)).
- Roofs: © 3DBAG by tudelft3d and 3DGI, under
  [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). See the
  [3DBAG copyright page](https://docs.3dbag.nl/en/copyright/).
- Roof photos and heights: Beeldmateriaal Nederland / PDOK Luchtfoto (`2026_orthoHR`, `2025_orthoHR`, `2025_ortho25`,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and Actueel Hoogtebestand Nederland (AHN,
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)).
- Facades: Panorama, Gemeente Amsterdam (open data, `https://api.data.amsterdam.nl/panorama/panoramas/`).
- Houseboats, parked cars and street furniture: Gemeente Amsterdam BAG `ligplaatsen` (`api.data.amsterdam.nl`),
  and PDOK BGT `wegdeel` (`parkeervlak`), `paal` and `straatmeubilair`.

## Changes made to the 3DBAG data

`roofs.json` is not the 3DBAG itself. The bake changes the data as follows:

- It keeps only the LoD2.2 roof surfaces of the buildings on the map.
- It moves them onto the OpenStreetMap footprints, matched by the `ref:bag` tag or by overlap.
- It fits each roof again as a few planes over rectangles of the footprint, and drops small details.
- It rounds heights to 10 cm and slopes to steps of 0.05.

The view shows the credit "Roofs: © 3DBAG by tudelft3d and 3DGI (CC BY 4.0, docs.3dbag.nl/en/copyright),
simplified" with the OpenStreetMap credit in the bottom right corner of the map.

## Refresh the roofs

```sh
node --conditions=noopolis-source packages/builder/scripts/city-roofs-fetch.ts amsterdam
node --conditions=noopolis-source packages/builder/scripts/city-map-bake-roofs.ts amsterdam
```

The fetch downloads the 3DBAG tiles over the map and the mapped `ref:bag` ids into `.local/3dbag/amsterdam/`,
which git ignores.

## Bridge structures

The bridge bake uses OpenStreetMap ways for traffic, outlines for deck edges and pier footprints for boat clearance.
A bascule tag can describe either an overhead balance beam or a counterweight below the road.
The bake identifies the visible forms by their mapped outlines. Cross sections set the lateral scale.
Beam heights and counterweights are estimates. Movable spans appear closed.

The [Magere Brug](https://monumentenregister.cultureelerfgoed.nl/monumenten/518383) and
[Walter Süskindbrug](https://brugbericht.nl/bruggen/amsterdam/walter-suskindbrug-brug-237) have double lifting frames.
The [Staalmeestersbrug](https://amsterdamopdekaart.nl/1850-1940/Staalstraat/Staalmeestersbrug) and
[Aluminiumbrug](https://amsterdamopdekaart.nl/1850-1940/Staalstraat/Aluminiumbrug) use single frames.
Photographs show the yellow frame on the
[Nijlpaardenbrug](https://www.amsterdamopdekaart.nl/1966-1990/Plantage_Kerklaan/Nijlpaardenbrug),
separate weights on the [Pelikaanbrug](https://www.amsterdamopdekaart.nl/1966-1990/Overhaalsgang/Pelikaanbrug)
and the two side arches on the
[Mr. J.J. van der Veldebrug](https://amsterdamlightfestival.com/nl/kunstwerken/mr-j-j-van-der-veldebrug).
