# Ancient houses, shop fronts and workplaces

## Using the kit

Start in `packages/builder/src/worlds/engines/street/layout`. The geometry functions have no city lookup.

1. Rotate the plot into a local frame in metres. Facing inward from the street, x runs right and z runs into the house. Height y starts at the finished ground floor. Supply an open outer ring with no repeated end vertex.
2. Call `romanHousePlan` in `ancient-house-plan.ts` with a permanent property ID, plot and any known room rings. Each room has an ID, use and clear-floor ring. An optional door list contains tuples of two IDs, local x, local z and clear width. Use `street` for the exterior.
3. Call `drawHouse` in `ancient-house-kit.ts` twice at different distances. With detail off it draws the shell, roof apertures and basic shop fixtures. Add the detail mesh nearby for room floors, partitions, fittings, shop sills, shutters, basins and colonnades. Together they make the whole house.
4. Pass roof height, optional storey height, court rectangles and a material dictionary keyed by surface ID. A court rectangle uses left, right, front and rear coordinates. The openings in the roof match the impluvium and garden below. The shop kit also works independently in metres.
5. Give each city its own inverse projection, terrain base and tile integration. Rome can use the same generator. This change only registers a layer in Pompeii. Its cells are 28.8 m wide, include the full plot bounds and drop detail below 36 projected pixels per scene unit. The eye camera also drops the interior layer more than two scene units above its highest roof bound. The shell and detail spans can be hidden for cutaways.

The survey path clips clear floors to the actual plot and keeps the largest contiguous piece above 0.3 square metres. Detached rooms with no usable overlap are excluded. Supplied rooms take precedence. Without usable rooms the result carries `source: "generated"`. A narrow dwelling or shop gets a front room and possible rear room. A full domus has entrance passage, atrium, alae, sleeping rooms, tablinum, kitchen, dining room and garden. The `shops` flag adds flanking tabernae. When doors are unknown, the generator connects neighbouring sills, including the inner boundary of an enclosing room. These joins and inferred room uses are reconstructions even on a survey plan.

## Painting, materials and people

Read `pompeiiHouse(building)` for the fitted plan. Pass the plan to `pompeiiHouseMesh(plan, detail, materials)`. In the returned solids, read `owners.get(surfaceId)?.faces` before baking vertices. A single ID can own several spans around door apertures and several pigment bands. A material override replaces the main finish for that surface. Use the cut faces to avoid painting across a doorway. Assign artwork before flattening and before placed-building ownership is applied.

| Surface | Stable ID |
| --- | --- |
| Floor | `<plot>/<room>/floor` |
| Interior wall | `<plot>/<room>/wall/<edge>` |
| Exterior wall | `<plot>/wall/<edge>` |
| Upper exterior | `<plot>/upper/wall/<edge>` |
| Stair wall above landing | `r7-i12-p20/g/upper/wall/<edge>` |
| Reserved threshold | `r6-i8-p5/1/cave-canem` |

Edge numbers start at zero on the fitted counterclockwise ring. Edge i goes from vertex i to the next vertex, wrapping at the end. Its inward unit normal in x,z is (-dz,dx) divided by the edge length. Use the actual face list for short jambs. Upper room IDs carry the prefix `upper-`. IDs are independent of tile order, detail range, map index and people. A new survey that changes ring topology needs a fresh edge check.

Room floors are 0.012 m above the local base. The upper floor starts at 3.04 m. For the Tragic Poet, relief projects up to 0.013 m into the room. The blank Cave Canem field centres at (-0.71, -14.14) m, measures 1.31 by 1.71 m and has a border up to y 0.034 m. These are placement choices. The door, field and wall panels contain no copied art. The Lupanar uses neutral plaster on both floors. Keep the explicit inscriptions and wall panels out.

`pompeii-house-finishes.ts` maps pigments to named finishes for the separate material renderer. For example, use `r6-i8-p5/8/floor` for the tablinum mosaic bed. The local branch supplies colour, relief and finish names. The material shader and artwork are separate integrations.

Use `plan.world(x,z)` for map coordinates and `housePoint(plan, building.base, [x,y,z])` for a 3D point. Each scene unit is 2.4 m. The two bars and both Lupanar plots receive a 0.13 scene-unit sill above their terrain seats. The same offset applies to the visit stop and keeps raised street paving below the floor. The stable place IDs below match the residents inventory. The guest position becomes the visit stop. Staff coordinates are available from `plan.place.staff`. Both values there are already world x,z pairs.

| Address | ID | Guest x,z in local metres | Staff x,z in local metres |
| --- | --- | --- | --- |
| VII.5.17 | `vii-5-17-thermopolium` | 0.30, -7.05 | 0.25, -5.21 |
| VII.2.33 | `vii-2-33-thermopolium` | 0.30, -2.62 | 0.25, -0.85 |
| VII.12.18 | `vii-12-18-lupanar` | -1.75, -1.50 | 0, 0.45 |

## Pompeii data and limits

Regenerate after a street or parcel rebake. From the repository root, with the two RDF exports in the current directory, run `node --conditions=noopolis-source packages/builder/scripts/city-map-bake-pompeii-houses.ts property.ttl space.ttl`. The bake matches current parcel bounds and writes `packages/registry/cities/pompeii/house-plots.json`. Browser, worker and offline loaders read it with the Pompeii map. Map coordinates snap to a 24 cm grid. Clear-floor coordinates use the unrounded projection before simplification and storage in centimetres. The district lies between 14.4822 and 14.4884 east and 40.7479 and 40.7512 north. Existing landmarks retain priority.

- [Pompeii Bibliography and Mapping Project and P-LOD](https://p-lod.org/) publish [property](https://p-lod.github.io/p-lod-data/property.ttl) and [space](https://p-lod.github.io/p-lod-data/space.ttl) RDF under CC BY. Expand each property key as `urn:p-lod:id:<plot>` and each surveyed room as `urn:p-lod:id:<plot>-space-<room>`. The exception is `urn:p-lod:id:r7-i12-p18-space-g`, located in the parcel `urn:p-lod:id:r7-i12-p20`. Projected, simplified, clipped and rotated here.
- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, for existing mapped street directions used to estimate ordinary frontage. Known entrances have their own frames. The district shop inventory also uses Wikidata under CC0. Address matches use P-LOD IDs.
- The Tragic Poet, VI.8.3 to 5, has 20 surveyed rooms in `urn:p-lod:id:r6-i8-p5`. [Mau, Pompeii, Its Life and Art, chapter XL](https://www.gutenberg.org/cache/epub/42715/pg42715-images.html#fig152) informs the axial rooms and uses, including kitchen 13 and bedroom 14. A conventional room name is an interpretation. The atrium opening, cistern, peristyle fittings, roof heights, furniture and finishes are reconstructed.
- [VII.5.17](https://www.pompeiiinpictures.com/pompeiiinpictures/R7/7%2005%2017.htm) records a two-sided counter with five dolia. [VII.2.33](https://www.pompeiiinpictures.com/pompeiiinpictures/R7/7%2002%2033.htm) records four sides with seven. Only factual descriptions were used. Bench dimensions, shelf steps, vessels, shrine, pigments and serving positions are reconstructed. The district inventory supplies four more counts. Other sales benches use three jars by convention. Bakery rooms use a representative pair of mills and an oven, independent of the excavated mill count.
- [VII.12.18 to 20](https://www.pompeionline.net/en/buildings-and-places/regio-vii/lupanar-vii-12-18-20) and [the published architectural discussion](https://www.cambridge.org/core/books/prostitutes-and-matrons-in-the-roman-world/prostitutes-and-matrons-in-the-urban-landscape/A32FD428A0367AD136F99B6119769929) inform the cells, beds, separate street stair and latrine. The upper five rooms reuse lower alignments as a reconstruction. The balcony, vault, individual steps and bed forms are estimates. No protected plans, photos or models were traced or embedded.
