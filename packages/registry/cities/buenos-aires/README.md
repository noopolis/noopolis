# Buenos Aires

The city uses a paged map of the 48 barrios. The camera can leave the district
where the simulation starts. Other districts stream in over a citywide overview.

## Data and credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under the Open Database License (ODbL). The map retains OSM streets, water,
building names, heights and roof tags where mapped, stops and points of interest.

Buenos Aires Ciudad supplies the following layers under
[CC BY 2.5 Argentina](https://creativecommons.org/licenses/by/2.5/ar/).

* [Tejido urbano](https://cdn.buenosaires.gob.ar/datosabiertos/datasets/secretaria-de-desarrollo-urbano/tejido-urbano/tejido.zip)
  supplies surveyed building volumes, lot identifiers and heights.
* [Manzanas](https://cdn.buenosaires.gob.ar/datosabiertos/datasets/secretaria-de-desarrollo-urbano/manzanas/manzanas.geojson)
  supplies the block outlines.
* [Arbolado público lineal 2017-2018](https://cdn.buenosaires.gob.ar/datosabiertos/datasets/atencion-ciudadana/arbolado-publico-lineal/arbolado-publico-lineal-2017-2018.csv)
  supplies street tree coordinates, scientific names and heights.

Street trees: Arbolado público lineal, Buenos Aires Ciudad (CC BY 2.5 AR).

The map projects, simplifies, combines and tiles these inputs. Each page carries
the attribution for display over the map. The tree join keeps the baked positions.
It matches the census at map precision, using a generic tree when no name is
available or records disagree. The register covers street trees. Unmatched trees
use a seeded local mix. Species groups share models. Flowering follows
the southern seasons, including the [jacaranda in November](https://buenosaires.gob.ar/gobierno-y-vinculo-ciudadano/gestion-comunal/arbopedia/especies-mas-frecuentes/jacaranda).

## Rebuilding

Follow [the map bake guide](../../../../docs/cities.md) for the fetch, imports,
pages, settlement and overview. To refresh existing pages with the census,
run from the repository root with Node 22 and workspace dependencies installed.

```sh
census=$(mktemp)
trap 'rm -f "$census"' EXIT
curl -fL 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/atencion-ciudadana/arbolado-publico-lineal/arbolado-publico-lineal-2017-2018.csv' -o "$census" &&
node --conditions=noopolis-source packages/builder/scripts/city-map-bake-page-trees.ts buenos-aires "$census" altura_arbol
```

For a local settlement update, append the page key to the settlement command.
It reads the eight adjacent squares when present and writes only the selected
page. The centre updates used 14-8, 14-9, 13-10 and 14-10. Run
`pnpm city:verify buenos-aires` after baking.

### Caminito

After a general bake, restore the small adjoining volumes along the mapped
lane. The importer takes footprints and heights from Tejido urbano. It keeps
separate roof heights and transfers names by largest footprint overlap.
Use the January 2021 shapefile. The command checks the archive before writing.

```sh
(
  set -e
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fL 'https://cdn.buenosaires.gob.ar/datosabiertos/datasets/secretaria-de-desarrollo-urbano/tejido-urbano/tejido.zip' -o "$tmp/tejido.zip"
  echo "236b942949f38be196af2d48c8e8c2666504238e8135b74a8f4f0a89d92acbd2  $tmp/tejido.zip" | shasum -a 256 -c -
  unzip -q "$tmp/tejido.zip" -d "$tmp"
  node --conditions=noopolis-source packages/builder/scripts/city-map-bake-caminito.ts "$tmp/tejido/tejido.shp"
  node --conditions=noopolis-source packages/builder/scripts/city-map-settle-pages.ts buenos-aires 16-13
  pnpm city:verify buenos-aires
)
```

## Visual references and limits

Building use, district, footprint and height guide the choice of facade and
home layout. A mapped roof takes precedence. The finishes, date bands, private
room layouts, side patio tiles, balcony patterns, weathering, light colours and
shop shutters are inferred. See the [house and patio reference](https://documentosboletinoficial.buenosaires.gob.ar/publico/20150908.pdf#page=170)
and the [Almagro sources](../../../../docs/cities/buenos-aires-almagro/sources.md).
The view places entrances by mapped Subte stations, posts along the curb by
colectivo stops and counters at buildings with kiosk names. Station points
do not establish exact stair positions.

The [six-groove paving specification](https://documentosboletinoficial.buenosaires.gob.ar/publico/PE-RES-MJGGC-SSOBRAS-68-21-ANX-1.pdf#page=2)
guides the 40 cm sidewalk tiles. [Café Tortoni](https://turismo.buenosaires.gob.ar/es/gastronomico/caf%C3%A9-tortoni)
uses its Avenida de Mayo 825 [location](https://mapcarta.com/es/27805322).
The terrace, newsstands near selected stops, [fileteado](https://turismo.buenosaires.gob.ar/es/article/el-fileteado-un-genuino-arte-porte%C3%B1o)
signs, murals, galleries, laundry and street art are illustrative.
The [Obelisco restoration](https://buenosaires.gob.ar/gcaba_historico/espaciopublicoehigieneurbana/noticias/el-obelisco-cumple-86-anos)
guides its Piedra París finish.

The landmark models use named footprints. Architectural details and interiors
are simplified for the engine. These references informed their silhouettes.

* [Obelisco](https://turismo.buenosaires.gob.ar/es/otros-establecimientos/obelisco), 67.5 m shaft and tip.
* [Casa Rosada](https://turismo.buenosaires.gob.ar/es/otros-establecimientos/casa-de-gobierno-casa-rosada), pink wings and central arch.
* [Congreso](https://www.congreso.gob.ar/palacio.php), green dome rising to 80 m.
* [Teatro Colón](https://teatrocolon.org.ar/wp-content/uploads/2025/07/guion-social_2025-1_compressed.pdf#page=5), arcades, entrance canopy and stage volume.
* [Palacio Barolo](https://turismo.buenosaires.gob.ar/es/otros-establecimientos/palacio-barolo), setbacks and lighthouse at 100 m.
* [Caminito](https://turismo.buenosaires.gob.ar/es/otros-establecimientos/calle-museo-caminito), painted sheet metal along the mapped street.
