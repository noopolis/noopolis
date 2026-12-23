// Parks cars in the bays the city keeps in its parking register (parkeervakken, data.amsterdam.nl): each bay is one
// polygon. A bay whose car would not stand level, or would touch a tree, a lamp or a bridge, stays empty.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cityProjection } from "@noopolis/model";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import type { StreetAssetKind } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { carAxes, carHitsBridge, carHitsBuilding, carHitsWater, carOnUniformSurface, carPointClearanceM, createWaySurfaceQuery, WATER_EDGE_MARGIN_M } from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import { boxBody, type PlacedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { KIND_TO_CAR_ID, STREET_CAR_SPECS } from "../src/worlds/shared/three/index.ts";
import { extractRings, fetchJson, orientedRect, projectRing, type GeoFeature } from "./city-map-bake-street-fetch.ts";

const TREE_M = 0.82, LAMP_M = 0.55, BRIDGE_M = 5, FILLED = 0.85, END_GAP_M = 0.4, SAME_KIND_M = 14;
const KINDS: readonly StreetAssetKind[] = ["car-hatch-a", "car-saloon-a", "car-suv-a", "car-hatch-b", "car-saloon-b", "car-saloon-d", "car-city-a", "van-delivery-a"];

export interface Bay { readonly x: number; readonly z: number; readonly yaw: number; readonly lengthM: number }
export interface ParkedCar { readonly kind: StreetAssetKind; readonly x: number; readonly z: number; readonly yaw: number; readonly y: number; readonly body: PlacedBody }

/** Every bay along the kerb of the named streets, in map units. */
export async function canalBays(repoRoot: string, streets: readonly string[], origin: readonly [number, number]): Promise<Bay[]> {
  const folder = join(repoRoot, ".local/street/amsterdam"), { project } = cityProjection(origin), bays: Bay[] = [];
  await mkdir(folder, { recursive: true });
  for (const street of streets) {
    const cache = join(folder, `bays-${street.toLowerCase().replace(/\W+/g, "-")}.json`), found: GeoFeature[] = [];
    if (existsSync(cache)) found.push(...JSON.parse(await readFile(cache, "utf8")) as GeoFeature[]);
    else {
      let next: string | undefined = `https://api.data.amsterdam.nl/v1/parkeervakken/parkeervakken?_format=geojson&_pageSize=2000&straatnaam=${encodeURIComponent(street)}`;
      while (next) {
        const page = await fetchJson(next) as { features: GeoFeature[]; _links?: { rel?: string; href?: string }[] };
        found.push(...page.features);
        next = page._links?.find((l) => l.rel === "next")?.href;
      }
      await writeFile(cache, JSON.stringify(found));
    }
    for (const bay of found) for (const ring of extractRings(bay)) {
      const rect = orientedRect(projectRing(ring, project));
      if (rect && bay.properties?.["type"] === "Langs") bays.push({ x: rect.cx, z: rect.cz, yaw: rect.yaw, lengthM: rect.len * CITY_UNIT });
    }
  }
  return bays;
}

export interface BayScene {
  readonly map: CityMap;
  readonly heightAt: (x: number, z: number) => number | undefined;
  readonly lamps: readonly (readonly [number, number])[];
  /** Whether a body meets something that stands or drives there. */
  readonly taken: (body: PlacedBody) => boolean;
}

/** Fills 85 of 100 bays; which ones stay empty and which car stands where follows from the seed. */
export function parkInBays(bays: readonly Bay[], { map, heightAt, lamps, taken }: BayScene, roll: () => number): ParkedCar[] {
  const parked: ParkedCar[] = [], want = Math.round(bays.length * FILLED), ways = createWaySurfaceQuery(map);
  const nearBridge = (x: number, z: number): boolean => Array.from({ length: 12 }, (_, i) => i * Math.PI / 6)
    .some((a) => onBridgeDeck(map, x + Math.cos(a) * BRIDGE_M / CITY_UNIT, z + Math.sin(a) * BRIDGE_M / CITY_UNIT));
  const level = (x: number, z: number, yaw: number, long: number, wide: number): number | undefined => {
    const { fx, fz, rx, rz } = carAxes(yaw), under: number[] = [];
    for (const l of [-0.36, -0.29, 0.29, 0.36]) for (const w of [-0.47, -0.36, 0.36, 0.47]) {
      const y = heightAt(x + (fx * long * l + rx * wide * w) / CITY_UNIT, z + (fz * long * l + rz * wide * w) / CITY_UNIT);
      if (y === undefined) return undefined;
      under.push(y);
    }
    return Math.max(...under) - Math.min(...under) <= 0.01 / CITY_UNIT ? Math.max(...under) : undefined;
  };
  const tryBay = (bay: Bay): ParkedCar | undefined => {
    const yaw = Math.atan2(-Math.cos(bay.yaw), Math.sin(bay.yaw)) + (roll() < 0.5 ? Math.PI : 0) + (roll() - 0.5) * 0.03, start = Math.floor(roll() * KINDS.length);
    const kinds = KINDS.map((_, i) => KINDS[(start + i) % KINDS.length]!).filter((kind) => STREET_CAR_SPECS[KIND_TO_CAR_ID[kind]!].lengthM <= bay.lengthM - END_GAP_M
      && !parked.some((p) => p.kind === kind && Math.hypot(p.x - bay.x, p.z - bay.z) * CITY_UNIT < SAME_KIND_M));
    for (const kind of kinds) for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) for (const ahead of [0, 0.3, -0.3]) {
      const { lengthM, widthM } = STREET_CAR_SPECS[KIND_TO_CAR_ID[kind]!], c = Math.cos(bay.yaw), s = Math.sin(bay.yaw), side = step * 0.15;
      if (Math.abs(ahead) > (bay.lengthM - lengthM) / 2) continue;
      const x = bay.x + (c * ahead - s * side) / CITY_UNIT, z = bay.z + (s * ahead + c * side) / CITY_UNIT, y = level(x, z, yaw, lengthM, widthM);
      if (y === undefined || !carOnUniformSurface(ways, x, z, yaw, lengthM + 0.06, widthM + 0.06) || nearBridge(x, z) || carHitsBridge(map, x, z, yaw, lengthM, widthM) || carHitsWater(map, x, z, yaw, lengthM, widthM, WATER_EDGE_MARGIN_M + 0.03)
        || carHitsBuilding(map.buildings, x, z, yaw, lengthM, widthM, 0.33)) continue;
      const clear = (points: readonly (readonly number[])[], gap: number): boolean => points.every(([px = 0, pz = 0]) => Math.abs(px - x) > 3 || Math.abs(pz - z) > 3
        || carPointClearanceM(x, z, yaw, lengthM, widthM, px, pz, CITY_UNIT) >= gap);
      const body = boxBody([x, z], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), lengthM, widthM, 0.2, 1.9);
      if (clear(map.trees, TREE_M) && clear(lamps, LAMP_M) && !taken(body)) return { kind, x, z, yaw, y, body };
    }
    return undefined;
  };
  const order = bays.map((bay) => ({ bay, at: roll() })).sort((a, b) => a.at - b.at);
  for (const { bay } of order) {
    if (parked.length >= want) break;
    const car = tryBay(bay);
    if (car) parked.push(car);
  }
  return parked;
}
