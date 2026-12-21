// Writes the real roofs of a city's 3D building model (city.json `map.roofModel`, the 3D BAG's LoD2.2) beside its
// baked map, cities/<id>/roofs.json with the credit the model's licence asks for, fitted per building by
// city-roofs-fit.ts. The map loads it alongside, so the map itself does not grow. A mapped building takes the
// 3D BAG buildings its `ref:bag` names when they lie on it, else those whose footprints it mostly overlaps; buildings
// with no match keep the roof the view guesses. Run it after city-roofs-fetch.ts; city-map-bake.ts runs it after every
// bake of a city that names a roof model (docs/cities.md):
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-roofs.ts <id>
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { CITY_UNIT, eachRingGroup, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { decodeCityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { writeRoofModel, type CityRoofsFile, type RoofFrame } from "../src/worlds/engines/street/layout/city-map-roof-model.ts";
import { orientedBox } from "../src/worlds/shared/layout/index.ts";
import type { SettledMap } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import { bagId, rdToWgs84, readBagTile, type BagBuilding } from "./city-roofs-bag.ts";
import { fitRoof, type Face } from "./city-roofs-fit.ts";

type P = readonly [number, number];
interface Placed { osm?: number; ids: string[]; ring: P[]; box: [number, number, number, number] }
interface Bag extends Placed { faces: Face[]; holes: Face[][]; points?: P[] }

const CELL = 24;
const boxOf = (ring: readonly P[]): [number, number, number, number] =>
  [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];

function inRing(ring: readonly P[], [x, z]: P): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

// Points on a grid inside a footprint, about 120 of them.
function gridIn(rings: readonly (readonly P[])[]): P[] {
  const [l, r, n, f] = boxOf(rings[0] ?? []), step = Math.max(0.08, Math.sqrt(((r - l) * (f - n)) / 120)), out: P[] = [];
  for (let x = l + step / 2; x < r; x += step) for (let z = n + step / 2; z < f; z += step)
    if (rings.filter((ring) => inRing(ring, [x, z])).length % 2 === 1) out.push([x, z]);
  return out;
}

const centroid = (ring: readonly P[]): P => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
const median = (values: number[]): number => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

class Grid<T extends Placed> {
  private readonly cells = new Map<string, T[]>();
  add(item: T): void {
    const [l, r, n, f] = item.box;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++) for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
      const key = i + "," + j, list = this.cells.get(key);
      if (list) list.push(item); else this.cells.set(key, [item]);
    }
  }
  near([l, r, n, f]: readonly number[]): T[] {
    const out = new Set<T>();
    for (let i = Math.floor(l! / CELL); i <= Math.floor(r! / CELL); i++) for (let j = Math.floor(n! / CELL); j <= Math.floor(f! / CELL); j++)
      for (const item of this.cells.get(i + "," + j) ?? []) out.add(item);
    return [...out];
  }
}

// The bake and the drift check share registration and identity, never fitted heights.
export async function roofSurvey(id: string) {
  const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
  const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
  const model = city.map.roofModel;
  if (!model) throw Error(`No roof model for ${id}`);
  const source = new URL(`../../../.local/3dbag/${id}/`, import.meta.url);
  if (!existsSync(new URL("osm-refs.json", source))) throw Error(`.local/3dbag/${id}/ holds no tiles: run city-roofs-fetch.ts ${id} first.`);
  const { project } = cityProjection(city.map.origin);
  const rd = ([x, y]: readonly number[]): P => { const [lat, lon] = rdToWgs84(x!, y!); return project(lat, lon); };

  const raw: BagBuilding[] = [];
  for (const name of (await readdir(source)).filter((n) => n.endsWith(".city.json.gz")).sort())
    raw.push(...readBagTile(JSON.parse(gunzipSync(await readFile(new URL(name, source))).toString("utf8"))));
  const byId = new Map(raw.map((b) => [b.id, b]));
  const refs = (JSON.parse(await readFile(new URL("osm-refs.json", source), "utf8")) as
    { elements: { id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] }).elements
    .flatMap((e) => {
      const ref = e.tags?.[model.idTag], ring = (e.geometry ?? []).map((g) => project(g.lat, g.lon));
      return ref && ring.length >= 4 ? [{ osm: e.id, ids: ref.split(";").map(bagId), ring: ring.slice(0, -1), box: boxOf(ring) }] : [];
    });
  // The model's offset from the map: the median gap between a mapped footprint and the 3D BAG footprint it names.
  const gaps = refs.flatMap((r) => {
    const bag = r.ids.length === 1 ? byId.get(r.ids[0]!) : undefined;
    if (!bag) return [];
    const a = centroid(r.ring), b = centroid(bag.footprint.map(rd));
    return Math.hypot(a[0] - b[0], a[1] - b[1]) < 2 ? [[a[0] - b[0], a[1] - b[1]] as const] : [];
  });
  const shift: P = [median(gaps.map((g) => g[0])), median(gaps.map((g) => g[1]))];
  const scene = (p: readonly number[]): P => { const [x, z] = rd(p); return [x + shift[0], z + shift[1]]; };
  const bags = new Grid<Bag>(), bagOf = new Map<string, Bag>();
  for (const b of raw) {
    const ring = b.footprint.map(scene);
    const lift = (ring: BagBuilding["roofs"][number]["outer"]): Face =>
      ring.map((v) => { const [x, z] = scene(v); return [x, z, (v[2] - b.ground) / CITY_UNIT] as const; });
    const faces = b.roofs.map(({ outer }) => lift(outer));
    const bag: Bag = { ids: [b.id], ring, box: boxOf(ring), faces, holes: b.roofs.map((f) => f.holes.map(lift)) };
    bags.add(bag);
    bagOf.set(b.id, bag);
  }
  const tagged = new Grid<Placed>();
  for (const r of refs) tagged.add(r);

  function match(b: MapBuilding) {
    const points = gridIn(b.rings);
    if (points.length < 3) return { chosen: [], named: [], osm: [], covered: 0 };
    const share = (ring: readonly P[]): number => points.filter((p) => inRing(ring, p)).length / points.length;
    // How much of a 3D BAG footprint lies on this building.
    const onIt = (bag: Bag): number => { const own = bag.points ??= gridIn([bag.ring]); return own.filter((p) => b.rings.filter((r) => inRing(r, p)).length % 2).length / Math.max(1, own.length); };
    const ways = tagged.near(b.box).filter((r) => share(r.ring) > 0.5 && inRing(b.rings[0]!, centroid(r.ring)));
    const named = ways.flatMap((r) => r.ids).map((i) => bagOf.get(i)).filter((bag): bag is Bag => !!bag && onIt(bag) > 0.3);
    const around = bags.near(b.box).filter((bag) => !named.includes(bag) && onIt(bag) > 0.6);
    const chosen = [...named, ...around];
    const covered = points.filter((p) => chosen.some((bag) => inRing(bag.ring, p))).length / points.length;
    return { chosen, named, osm: ways.flatMap((w) => w.osm ?? []), covered };
  }
  return { match, shift, registrations: gaps.length };
}

/** Writes cities/<id>/roofs.json; false when the city names no roof model. */
export async function bakeCityRoofs(id: string): Promise<boolean> {
  const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
  const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
  const model = city.map.roofModel;
  if (!model) return false;
  const file = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
  const settled = JSON.parse(await readFile(new URL("settled.json", folder), "utf8")) as SettledMap;
  const map = decodeCityMap(id, { map: file, settled }, "kept");
  const { match, shift, registrations } = await roofSurvey(id);
  // Each building's frame, from its outline as baked (before settling), as decoding reads it.
  const frames: RoofFrame[] = [...eachRingGroup(file.buildings.rings)].map((rings) => orientedBox(rings[0] ?? []));
  const indices: number[] = [], data: number[] = [], counts = { tag: 0, overlap: 0, none: 0, single: 0, pieces: 0, bad: 0 };
  for (const b of map.buildings) {
    if (b.outline || b.hidden || b.shed || b.partOf !== undefined || b.use === "houseboat" || (b.rings[0]?.length ?? 0) < 3) continue;
    const { chosen, named, covered } = match(b);
    if (!chosen.length || covered < 0.5) { counts.none++; continue; }
    const frame = frames[b.index]!, local = ([x, z]: readonly number[]): P => [x! * frame.u[0] + z! * frame.u[1], x! * frame.v[0] + z! * frame.v[1]];
    const faces = chosen.flatMap((bag) => bag.faces).map((face): Face => face.map(([x, z, h]) => [...local([x, z]), h] as const));
    const fit = fitRoof(faces, b.rings.map((ring) => ring.map(local)), frame.lo, named.length === 1 && chosen.length === 1);
    if (!fit) { counts.none++; continue; }
    counts[named.length ? "tag" : "overlap"]++;
    counts[fit.kind]++;
    if (fit.bad > 0.15) counts.bad++;
    indices.push(b.index);
    writeRoofModel(fit.model, frame, data);
  }
  const roofs: CityRoofsFile = { attribution: model.attribution, buildings: indices.map((index, i) => index - (indices[i - 1] ?? 0)), data };
  const json = JSON.stringify(roofs);
  await writeFile(new URL("roofs.json", folder), json + "\n");
  console.log(`roofs ${indices.length} (by ${model.idTag} ${counts.tag}, by overlap ${counts.overlap}), unmatched ${counts.none}; ` +
    `${(json.length / 1e3).toFixed(0)} kB, one piece ${counts.single}, pieces ${counts.pieces}, poor fits ${counts.bad}; model shifted ${(shift[0] * CITY_UNIT).toFixed(2)} m east, ` +
    `${(-shift[1] * CITY_UNIT).toFixed(2)} m north over ${registrations} named footprints`);
  return true;
}

if (process.argv[1]?.endsWith("city-map-bake-roofs.ts")) await bakeCityRoofs(process.argv[2] ?? "");
