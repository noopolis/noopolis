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
| `transit.json` | The real public transport lines and stops | `city-transit-bake.ts` |
| `traffic.json` | The road traffic plan | The traffic bake |

## Sources and credits

- Map data © OpenStreetMap contributors, under the
  [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/).
- Trees: Bomen, Gemeente Amsterdam (open data). The register supplies tree kinds and heights where it has them;
  unidentified trees use a seeded garden mix.
- Red-light windows: they stand only where OpenStreetMap maps a window room, the `amenity=brothel` nodes on
  Oudezijds Achterburgwal, Oudezijds Voorburgwal and the alleys around them (`night.windows[0].rooms`, each with its
  node id; © OpenStreetMap contributors, ODbL), read through the Overpass API on 2026-12-12. Trompetterssteeg has no
  window rooms: its windows have closed ([Atlas Obscura](https://www.atlasobscura.com/places/trompettersteeg)).
- Roofs: © 3DBAG by tudelft3d and 3DGI, under
  [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). See the
  [3DBAG copyright page](https://docs.3dbag.nl/en/copyright/).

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
