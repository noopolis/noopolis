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
const streets = await laneStreets(id), { furniture } = map, points = decodeRuns(furniture.points)[0] ?? [], gone = new Set<number>(), looks = new Map<number, number>(), steps: number[] = [];
const round = (v: number, digits: number): number => Math.round(v * digits) / digits;
for (let i = 0; i + 1 < (furniture.looks?.length ?? 0); i += 2) looks.set(furniture.looks![i]!, furniture.looks![i + 1]!);
const posts = streets.posts().sort((a, b) => a.gap - b.gap);
for (const post of posts) {
  const move = streets.beside(post), name = `${post.kind} at ${post.at.map((v) => v.toFixed(1)).join(", ")}`;
  if (!move) {
    const drop = post.kind === "bike-rack";
    if (drop) gone.add(post.index);
    console.log(`${name}: no free place, ${drop ? "left out" : "stays"}`);
    continue;
  }
  const { step, look } = move;
  steps.push(Math.hypot(...step) * CITY_UNIT);
  if (post.kind === "live light") {
    const poleAt = traffic!.signals[post.index]!.poleAt as number[];
    [poleAt[0], poleAt[2]] = [round(poleAt[0]! + step[0], 1000), round(poleAt[2]! + step[1], 1000)];
  } else {
    if (look === undefined) looks.delete(post.index);
    else looks.set(post.index, look);
    points[post.index] = [round(points[post.index]![0] + step[0], MAP_QUANTUM), round(points[post.index]![1] + step[1], MAP_QUANTUM)];
  }
}
const places = points.flatMap((_, n) => gone.has(n) ? [] : [n]);
if (looks.size || furniture.looks) furniture.looks = places.flatMap((n, place) => looks.has(n) ? [place, looks.get(n)!] : []);
furniture.kind = furniture.kind.filter((_, n) => !gone.has(n));
furniture.points = [];
encodeRun(places.map((n) => points[n]!), furniture.points);
await writeFile(file("map.json"), JSON.stringify(map) + "\n");
if (traffic) await writeFile(file("traffic.json"), JSON.stringify(traffic) + "\n");
steps.sort((a, b) => a - b);
console.log(`${folder}: ${posts.length} in a lane, ${steps.length} moved (half of them up to ${(steps[steps.length >> 1] ?? 0).toFixed(2)} m, the farthest ${(steps.at(-1) ?? 0).toFixed(2)} m), ${gone.size} left out`);
