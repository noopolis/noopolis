// The sources of the ground between a city's streets and houses, beside the survey's layers in the same folder
// (city-map-bake-survey-fetch.ts): the open map's greens and paths with the city's own green areas (open_greens.json), its register of buildings (houses.json),
// the city's height models (heights/) and what the map has there already (map_ground.json, map_trees.json).
// city-map-trace-yards.py reads them.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";

type Degrees = [number, number];
interface Line { geometry?: readonly { lat: number; lon: number }[]; role?: string }
interface Found extends Line { tags: Record<string, string>; members?: readonly Line[] }
interface Feature { type: "Feature"; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }

const HEIGHTS = "https://gdi.berlin.de/data/";
/** The height models' squares of 2 km over each city: their corners' kilometres, east and north. */
const SQUARES: Readonly<Record<string, readonly [east: readonly number[], north: readonly number[]]>> = { berlin: [[388, 390, 392], [5818, 5820]] };
const GREENS = `(wr["leisure"~"^(park|garden|dog_park)$"];wr["landuse"~"^(cemetery|grass|recreation_ground|village_green|forest|meadow|allotments|flowerbed|religious)$"];` +
  `wr["amenity"="grave_yard"];wr["natural"~"^(wood|scrub|grassland|shrubbery)$"];);out tags geom;way["highway"~"^(footway|path|pedestrian|steps|track|service)$"]["tunnel"!="yes"]["indoor"!="yes"];out tags geom;`;
// What the map draws as it should already; its squares and its trees' places stay open for the photo.
const KEPT: ReadonlySet<string> = new Set(["grass", "garden", "trees", "flowerbed", "playground", "pitch", "platform", "bridge", "pier", "construction", "parking"]);

const collection = (features: readonly unknown[]): string => JSON.stringify({ type: "FeatureCollection", features });

/** Joins the ways of a relation's outline end to end into closed rings. */
export function closeRings(ways: readonly (readonly Degrees[])[]): Degrees[][] {
  const left = ways.filter((way) => way.length > 1).map((way) => [...way]), rings: Degrees[][] = [];
  const same = (a: Degrees | undefined, b: Degrees | undefined): boolean => a?.[0] === b?.[0] && a?.[1] === b?.[1];
  for (let ring = left.pop(); ring; ring = left.pop()) {
    while (!same(ring[0], ring.at(-1))) {
      const next = left.findIndex((way) => same(way[0], ring!.at(-1)) || same(way.at(-1), ring!.at(-1)));
      if (next < 0) break;
      const [way = []] = left.splice(next, 1);
      ring.push(...(same(way[0], ring.at(-1)) ? way : way.reverse()).slice(1));
    }
    if (ring.length > 3 && same(ring[0], ring.at(-1))) rings.push(ring);
  }
  return rings;
}

const degrees = ({ geometry = [] }: Line): Degrees[] => geometry.map(({ lon, lat }) => [lon, lat]);

function greensOf(found: readonly Found[]): Feature[] {
  return found.flatMap(({ tags, members, ...way }): Feature[] => {
    if (tags.highway) return [{ type: "Feature", properties: { look: tags.highway, surface: tags.surface ?? "" }, geometry: { type: "LineString", coordinates: degrees(way) } }];
    const outer = closeRings(members ? members.filter(({ role }) => role !== "inner").map(degrees) : [degrees(way)]);
    const inner = closeRings((members ?? []).filter(({ role }) => role === "inner").map(degrees));
    if (!outer.length) return [];
    return [{ type: "Feature", properties: { look: tags.leisure ?? tags.landuse ?? tags.amenity ?? tags.natural ?? "" },
      geometry: { type: "MultiPolygon", coordinates: outer.map((ring, i) => i ? [ring] : [ring, ...inner]) } }];
  });
}

export interface YardSources {
  folder: string;
  map: CityMap;
  unproject: (x: number, z: number) => Degrees;
  ask: (query: string) => Promise<unknown[]>;
  /** The city's own green areas. */
  parks: () => Promise<unknown[]>;
  /** The city's own register of buildings: the map leaves some out, and no garden may grow on them. */
  houses: () => Promise<unknown[]>;
}

export async function fetchYards({ folder, map, unproject, ask, parks, houses }: YardSources): Promise<void> {
  if (!existsSync(join(folder, "open_greens.json"))) {
    const features = [...greensOf(await ask(GREENS) as Found[]), ...await parks()];
    await writeFile(join(folder, "open_greens.json"), collection(features));
    console.log("open_greens", features.length);
  }
  if (!existsSync(join(folder, "houses.json"))) {
    const features = await houses();
    await writeFile(join(folder, "houses.json"), collection(features));
    console.log("houses", features.length);
  }
  await mkdir(join(folder, "heights"), { recursive: true });
  const [east = [], north = []] = SQUARES[map.city] ?? [];
  for (const x of east) for (const y of north)
    for (const [part, kind] of [["dom", "DOM1"], ["dgm1", "DGM1"]] as const) {
      const name = `${kind}_${x}_${y}.zip`;
      if (existsSync(join(folder, "heights", name))) continue;
      const response = await fetch(`${HEIGHTS}${part}/atom/${name}`, { signal: AbortSignal.timeout(180_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${name}`);
      await writeFile(join(folder, "heights", name), Buffer.from(await response.arrayBuffer()));
      console.log(name);
    }
  const closed = (ring: readonly Point2[]): Degrees[] => [...ring, ring[0]!].map(([x, z]) => unproject(x, z));
  const area = (look: string, rings: readonly (readonly Point2[])[]): Feature => ({ type: "Feature", properties: { look }, geometry: { type: "Polygon", coordinates: rings.filter((ring) => ring.length > 2).map(closed) } });
  await writeFile(join(folder, "map_ground.json"), collection([
    ...map.buildings.filter(({ hidden }) => !hidden).map(({ rings }) => area("house", rings)),
    ...map.water.map((rings) => area("water", rings)),
    ...map.cover.filter(({ kind }) => KEPT.has(kind)).flatMap(({ kind, rings }) => [area("cover", rings), ...["grass", "garden", "trees"].includes(kind) ? [area("park", rings)] : []]),
  ]));
  await writeFile(join(folder, "map_trees.json"), collection(map.trees.map(([x, z]) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: unproject(x, z) } }))));
}
