# Evian-les-Bains (G7 2026): Sources and Design Choices

The map behind the G7 Summit, Évian-les-Bains preset (`packages/registry/cities/evian/`). The summit's venue and dates were checked against public sources on 7 December 2026.

## Summit facts

- 52nd G7 Summit, French presidency (Emmanuel Macron), Évian-les-Bains, Haute-Savoie, on the south shore of Lake Geneva.
- Dates: 15 to 17 June 2026. The first announcement said 14 to 16 June; it was moved by one day. The preset uses 15 to 17 June.
- Venue: Hôtel Royal in the Évian Resort, which also hosted the 2003 G8 summit. Hôtel Ermitage is the resort's second hotel on the same hill.
- Sources: the Élysée's summit page (elysee.fr/en/G7evian, "June 15 to 17, 2026"); France Diplomatie (diplomatie.gouv.fr, "G7 : Quelles priorités pour le Sommet d'Évian ?"); La Libre Belgique, 15 June 2026, on the Hôtel Royal as the venue; G7 Research Group (g7.utoronto.ca) on the 14 to 16 June first plan and the 2003 G8 precedent.
- Press centre: no public source found names the 2026 International Press Centre's building. The preset puts it in the Palais Lumière, the town's largest public hall on the lakefront; this is a design choice, not a surveyed fact.

## Map

- OpenStreetMap, ODbL, baked once by `city-map-fetch.ts` and `city-map-bake.ts`. The credit stays shown over the view.
- Terrain: [AWS Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) Terrarium z12 tiles `12/2122/1450` and `12/2123/1450` (`city-map-dem.ts`), sole contributing source `eudem/eudem_dem_5deg_n45e005.tif`. Produced using Copernicus data and information funded by the European Union - EU-DEM layers; Generated using European Union's Copernicus Land Monitoring Service information ([CLMS Data Policy](https://land.copernicus.eu/en/data-policy); modified: filtered, smoothed, water-flattened, resampled), so the hotels sit on the hill above the lake and the lake stays flat.
- Real landmarks drawn as themselves: Hôtel Royal, Hôtel Ermitage, Palais Lumière, Casino d'Évian. Interiors are designed (plenary room, bilateral rooms, press centre), not surveyed.
- Roads: cars drive the streets between every place's door (`transport.drive`), so leaders' trips between the hotels, the Palais Lumière and the casino have a motorcade route.

## Presets on this map

- G7 Summit, Évian-les-Bains (`g7-world`): leaders and delegations move between real venues.
- Évian-les-Bains · Summit Town (`european-summit-district`, same id as before): the town hosting the summit, with residents, shops, the CGN ferry pier and the security perimeter.
- G7 newsroom replay (`evian-newsroom`): the organization sits in the Palais Lumière press centre.
- Officeholders are unchanged from the rosters in `summit-worlds.ts` (20 October 2026); no change by the summit date was found.
