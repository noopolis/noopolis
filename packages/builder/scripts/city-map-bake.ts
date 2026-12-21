// Turns a city's OpenStreetMap download in .local/osm/<id>/ (scripts/city-map-fetch.ts) into its shipped map,
// packages/registry/cities/<id>/map.json, then keeps what settling its buildings changes beside it
// (city-map-settle.ts). Every rule here is general; the city's configuration (city.json) gives its origin and clip.
// Run it once after a fetch (docs/cities.md):
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake.ts <id>
import { readdir, readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityAreas, parseCityDefinition } from "@noopolis/model";
import { MAP_QUANTUM } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { convexHull, grow, signedArea, type P } from "./city-map-geometry.ts";
import { bakeBridges } from "./city-map-bake-bridges.ts";
import { bakeMapFile } from "./city-map-bake-core.ts";
import { elementGeometry, readElements, type LatLon } from "./city-map-bake-elements.ts";

const id = process.argv[2] ?? "";
const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
const areas = parseCityAreas(JSON.parse(await readFile(new URL("areas.geo.json", folder), "utf8")));
const raw = new URL(`../../../.local/osm/${id}/`, import.meta.url);
const target = new URL("map.json", folder);
const proj = cityProjection(city.map.origin);
const { project: projectLatLon } = proj;

const all = [...(await readElements((await readdir(raw)).filter((name) => name.endsWith(".json")).map((name) => new URL(name, raw)))).values()];
const project = (g: LatLon): P => projectLatLon(g.lat, g.lon);
const { line } = elementGeometry(project);

// The clip: the extent area, or the hull of the named waterways and extra points grown by `grow` (Amsterdam: the
// Singelgracht ring closed along the IJ, grown to take in its outer quay).
function clipOutline(): P[] {
  const { clip } = city.map;
  if (clip === "extent") {
    const extent = areas.features.find((f) => f.properties.role === "extent");
    if (extent?.geometry.type !== "Polygon") throw Error("cities/" + id + " clips to its extent but areas.geo.json has none.");
    const pts = (extent.geometry.coordinates[0] ?? []).slice(0, -1).map(([lon, lat]) => projectLatLon(lat, lon));
    return signedArea(pts) > 0 ? pts : [...pts].reverse();
  }
  const ringWater = all.filter((e) => e.type === "way" && e.tags?.["waterway"] && clip.hull.waterways.includes(e.tags["name"] ?? ""));
  const extra: P[] = clip.hull.points.map(([lat, lon]) => projectLatLon(lat, lon));
  return grow(convexHull([...ringWater.flatMap((e) => line(e.geometry)), ...extra]), clip.hull.grow);
}
const outline = clipOutline();

const TERRARIUM_ATTRIBUTION = "Terrain: AWS Terrain Tiles (Terrarium: Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers; Generated using European Union's Copernicus Land Monitoring Service information; global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey; modified: filtered, smoothed, water-flattened, resampled)";

const { file, counts } = bakeMapFile(city, all, outline, project);
if (city.terrain) {
  const { bakeDemTerrain } = await import("./city-map-dem.ts");
  const [b0, b1, b2, b3] = file.bounds;
  file.terrain = await bakeDemTerrain(id, proj, [b0!, b1!, b2!, b3!], file.water.rings);
  if (!file.attribution.includes("AWS Terrain Tiles")) file.attribution += "; " + TERRARIUM_ATTRIBUTION;
}

if (city.canals) file.bridges = bakeBridges(file, all);
const json = JSON.stringify(file);
await writeFile(target, json + "\n");
console.log(`buildings ${counts.buildings}, water ${file.water.rings.length}, cover ${file.cover.kind.length}, ways ${file.ways.kind.length}, ` +
  `rails ${file.rails.kind.length}, trees ${counts.trees}, stops ${counts.stops}, furniture ${counts.furniture}, barriers ${file.barriers.kind.length}, ${(json.length / 1e6).toFixed(2)} MB, quantum 1/${MAP_QUANTUM}`);
if (city.map.treeRegister) await (await import("./city-map-bake-trees.ts")).bakeCityTrees(id);
await (await import("./city-map-settle.ts")).settle(id);
if (city.map.roofModel) await (await import("./city-map-bake-roofs.ts")).bakeCityRoofs(id);
