import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { footprintOverlap, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { decodeRingGroups, decodeRuns, encodeRun } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { signedArea } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import type { CityMapFiles } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import { readPolygons } from "./city-map-shapefile.ts";

const source = process.argv[2];
if (!source?.endsWith(".shp")) throw Error("Provide the extracted Tejido urbano polygon shapefile");
const folder = new URL("../../registry/cities/buenos-aires/", import.meta.url);
const target = new URL("pages/16-13.json", folder);
const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), "buenos-aires");
const spec = city.map.imports?.find(item => item.kind === "buildings");
const {map} = JSON.parse(await readFile(target, "utf8")) as CityMapFiles;
if (!spec || !map.attribution.includes(spec.attribution)) throw Error("Missing building source");
const projection = cityProjection(city.map.origin), old = map.buildings;
if (old.outline.length || old.partOf.length) throw Error("Check building part ownership before replacing the surveyed frontage");
const lane = decodeRuns(map.ways.points).filter((_, index) => map.names[map.ways.name[index]!] === city.streetscape?.paintedStreet);
if (!lane.length) throw Error("Missing mapped Caminito");
const points = lane.flat(), east = points.map(point => point[0]), south = points.map(point => point[1]);
const [northLat, westLon] = projection.unproject(Math.min(...east) - 8, Math.min(...south) - 8);
const [southLat, eastLon] = projection.unproject(Math.max(...east) + 8, Math.max(...south) + 8);
const survey = readPolygons(await readFile(source), await readFile(source.replace(/\.shp$/, ".dbf")), [westLon, southLat, eastLon, northLat]);

function frontage(ring: readonly Point2[]): boolean {
  return ring.some(([x,z]) => lane.some(line => line.some(([x1,z1], index) => {
    const [x0,z0] = line[index - 1] ?? [x1,z1], dx = x1 - x0, dz = z1 - z0;
    const run = Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - x0 - run * dx, z - z0 - run * dz) < 5;
  })));
}

interface Volume {
  rings: Point2[][]; height: number; use: number; year: number; base: number; roof: number; name?: number;
}
const names = new Map<number, number>();
for (let index = 0; index < old.named.length; index += 2) names.set(old.named[index]!, old.named[index + 1]!);
const retained: Volume[] = [], replaced: Volume[] = [], measured: Volume[] = [];
for (const [index, rings] of decodeRingGroups(old.rings).entries()) {
  const name = names.get(index);
  (frontage(rings[0]!) ? replaced : retained).push({ rings, height: old.height[index]!, use: old.use[index]!,
    year: old.year[index]!, base: old.base[index]!, roof: old.roof[index]!, ...(name !== undefined && { name }) });
}
for (const record of survey) {
  const height = Math.round(Number(record.fields[spec.height]) * 10);
  if (!(height > 0)) continue;
  let volume: Volume | undefined;
  for (const raw of record.rings) {
    const snapped = raw.map(([lon,lat]) => projection.point([lat,lon]));
    const ring = snapped.filter(([x,z], index) => {
      const previous = snapped.at(index - 1)!;
      return x !== previous[0] || z !== previous[1];
    });
    const area = signedArea(ring);
    if (area < 0 && volume) volume.rings.push(ring);
    if (area <= 0) continue;
    volume = undefined;
    if (area < .8 || !frontage(ring)) continue;
    volume = {rings: [ring], height, use: 0, year: 0, base: 0, roof: 0};
    measured.push(volume);
  }
}
if (measured.length < 10) throw Error("Tejido urbano does not cover the street");
for (const previous of replaced) {
  const overlap = measured.map(volume => ({volume, area: footprintOverlap(previous.rings, volume.rings)}))
    .filter(match => match.area > .2).sort((a,b) => b.area - a.area);
  if (previous.name !== undefined) {
    const best = overlap[0]?.volume;
    if (!best) throw Error("Unmatched " + map.names[previous.name]);
    best.name = previous.name;
  }
  for (const {volume} of overlap) {
    if (previous.use) volume.use = previous.use;
    if (previous.year) volume.year = previous.year;
    if (previous.roof) volume.roof = previous.roof;
  }
}
const buildings = map.buildings = {rings: [], height: [], year: [], base: [], use: [], roof: [], outline: [], partOf: [], named: []} as typeof old;
for (const volume of [...retained, ...measured]) {
  if (volume.name !== undefined) buildings.named.push(buildings.use.length, volume.name);
  buildings.rings.push(volume.rings.length);
  for (const ring of volume.rings) encodeRun(ring, buildings.rings);
  for (const key of ["height","year","base","use","roof"] as const) buildings[key].push(volume[key]);
}
const settled = {buildings: buildings.use.length, ringData: buildings.rings.length, changes: []};
await writeFile(target, JSON.stringify({map, settled}) + "\n");
console.log("Replaced", replaced.length, "buildings with", measured.length, "surveyed volumes. Run city-map-settle-pages.ts buenos-aires 16-13.");
