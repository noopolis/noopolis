// Moves what stands in the lanes that a city's cars drive to the nearest free place beside them: the points of lamps,
// bollards, racks and bins in map.json, and the poles of the live lights in traffic.json. Nothing else changes. A rack
// without a place is left out, anything else stays and is named. Run it last, after the map and its traffic are baked:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-clear-lanes.ts <id | doral-detailed>
import { readFile, writeFile } from "node:fs/promises";
import { setRenderLook } from "../src/worlds/core/index.ts";
import { setCityMapFiles } from "#city-maps";
import { chooseCityData, provideMeasuredCity } from "../src/worlds/engines/street/layout/city-data-choice.ts";
import type { BakedCityTrafficFile } from "../src/worlds/engines/street/layout/city-traffic-format.ts";
import { files as plainDoral } from "../src/worlds/engines/street/layout/city-map-files-doral.ts";
import { CITY_UNIT, MAP_QUANTUM, decodeRuns, encodeRun, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { doralVenue } from "../src/worlds/engines/street/layout/doral-venue.ts";
import { laneStreets } from "./city-map-bake-lane-posts.ts";

const folder = process.argv[2] ?? "", id = folder === "doral-detailed" ? "doral" : folder;
// The plain look alone shows the plain map of Doral, and the posts of Berlin's map: its detailed streets draw their own (restOf).
setRenderLook(["doral", "berlin"].includes(folder) ? "current" : "detailed");
const file = (name: string): URL => new URL(`../../registry/cities/${folder}/${name}`, import.meta.url);
const read = async <T>(name: string): Promise<T> => JSON.parse(await readFile(file(name), "utf8")) as T;
const map = await read<CityMapFile>("map.json"), traffic = folder === id ? await read<BakedCityTrafficFile>("traffic.json") : undefined;
if (folder !== id) {
  setCityMapFiles(folder, { ...plainDoral, map });
  provideMeasuredCity(doralVenue);
  chooseCityData(true);
}
const streets = await laneStreets(id), { furniture } = map, points = decodeRuns(furniture.points)[0] ?? [], gone = new Set<number>(), from = new Map<number, readonly [number, number]>(), steps: number[] = [];
for (let i = 0, was = furniture.from ?? []; i + 2 < was.length; i += 3) from.set(was[i]!, [was[i + 1]!, was[i + 2]!]);
const round = (v: number, digits: number): number => Math.round(v * digits) / digits;
const posts = streets.posts().sort((a, b) => a.gap - b.gap);
for (const post of posts) {
  const move = streets.beside(post), name = `${post.kind} at ${post.at.map((v) => v.toFixed(1)).join(", ")}`;
  if (!move) {
    const drop = post.kind === "bike-rack";
    if (drop) gone.add(post.index);
    console.log(`${name}: no free place, ${drop ? "left out" : "stays"}`);
    continue;
  }
  const { step, first } = move;
  steps.push(Math.hypot(...step) * CITY_UNIT);
  if (post.kind === "live light") {
    const light = traffic!.signals[post.index]!, [x, y, z] = light.poleAt as [number, number, number];
    Object.assign(light, { poleAt: [round(x + step[0], 1000), y, round(z + step[1], 1000)], poleFrom: light.poleFrom ?? light.poleAt });
  } else {
    if (first) from.set(post.index, first);
    else from.delete(post.index);
    points[post.index] = [round(points[post.index]![0] + step[0], MAP_QUANTUM), round(points[post.index]![1] + step[1], MAP_QUANTUM)];
  }
}
const places = points.flatMap((_, n) => gone.has(n) ? [] : [n]);
if (from.size || furniture.from) furniture.from = places.flatMap((n, place) => from.has(n) ? [place, ...from.get(n)!] : []);
furniture.kind = furniture.kind.filter((_, n) => !gone.has(n));
furniture.points = [];
encodeRun(places.map((n) => points[n]!), furniture.points);
await writeFile(file("map.json"), JSON.stringify(map) + "\n");
if (traffic) await writeFile(file("traffic.json"), JSON.stringify(traffic) + "\n");
steps.sort((a, b) => a - b);
console.log(`${folder}: ${posts.length} in a lane, ${steps.length} moved (half of them up to ${(steps[steps.length >> 1] ?? 0).toFixed(2)} m, the farthest ${(steps.at(-1) ?? 0).toFixed(2)} m), ${gone.size} left out`);
