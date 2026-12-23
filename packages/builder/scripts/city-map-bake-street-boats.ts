// The water rules of the Amsterdam street bake: a houseboat or a moored boat takes a berth only where the size it is
// drawn at lies whole on the water, clear of every other hull and of the whole way of every moving boat.
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import { type canalFleet, hullsMeet } from "../src/worlds/engines/street/layout/city-canal-boats.ts";
import { poseAt } from "../src/worlds/engines/street/layout/city-canal-routes.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { StreetAssetKind } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { carOverlapsCar, houseboatFullyOnWater } from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import { houseboatSize } from "../src/worlds/engines/street/three/city-street-props.ts";
import { amsterdamStreetSize } from "../src/worlds/shared/three/index.ts";
import { createCarBoxIndex } from "./city-map-bake-street-fetch.ts";

type Fleet = ReturnType<typeof canalFleet>;
const WIDE_KINDS: readonly StreetAssetKind[] = ["houseboat-woonark", "houseboat-box"];
const NARROW_KINDS: readonly StreetAssetKind[] = ["houseboat-barge", "houseboat-ship", "houseboat-woonark"];
const CELL = 12;

export interface Berths {
  /** The kind and heading of a houseboat that fits a berth, its gangway toward the nearest quay; it takes the berth. */
  houseboat(x: number, z: number, yaw: number, lengthM: number, widthM: number, seed: number): { kind: StreetAssetKind; yaw: number } | null;
  /** Whether a moored boat fits here. */
  fits(kind: StreetAssetKind, x: number, z: number, yaw: number): boolean;
  /** Keeps the water of a moored boat from every later one. */
  take(kind: StreetAssetKind, x: number, z: number, yaw: number): void;
}

export function createBerths(map: CityMap, fleet: Fleet): Berths {
  const taken = createCarBoxIndex(14), across = (yaw: number): number => Math.atan2(-Math.cos(yaw), Math.sin(yaw));
  const meetsHull = (x: number, z: number, yaw: number, l: number, w: number): boolean =>
    taken.near(x, z).some(([ox, oz, oy, ol, ow]) => carOverlapsCar(x, z, across(yaw), l, w, ox, oz, across(oy), ol, ow, 0.4, CITY_UNIT));
  // The hulls of the moving boats along their whole routes.
  const passing = new Map<string, [Point2, number, Fleet["routes"][number]["hull"]][]>();
  for (const route of fleet.routes) for (let s = 0; s < route.total; s += 0.4) {
    const p = poseAt(route, s), key = `${Math.floor(p.at[0] / CELL)}_${Math.floor(p.at[1] / CELL)}`, list = passing.get(key);
    if (list) list.push([p.at, p.heading, route.hull]); else passing.set(key, [[p.at, p.heading, route.hull]]);
  }
  const meetsRoute = (x: number, z: number, yaw: number, l: number, w: number): boolean => {
    const own = { length: l / CITY_UNIT, beam: w / CITY_UNIT, height: 1 };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const [at, heading, hull] of passing.get(`${Math.floor(x / CELL) + i}_${Math.floor(z / CELL) + j}`) ?? [])
        if (hullsMeet([x, z], yaw, at, heading, own, hull, 0.05)) return true;
    return false;
  };
  return {
    houseboat(x, z, berthYaw, lengthM, widthM, seed) {
      const nx = -Math.sin(berthYaw), nz = Math.cos(berthYaw);
      // The gangway lies on the model's -z side: turn the boat so that it points at the nearest quay.
      const bankM = (side: number): number => {
        for (let d = 0.5; d <= 9; d += 0.5) {
          const off = side * (widthM * 0.5 + d) / CITY_UNIT;
          if (!onWater(map, x + nx * off, z + nz * off)) return d;
        }
        return 9;
      };
      const yaw = bankM(1) < bankM(-1) ? berthYaw + Math.PI : berthYaw, pool = widthM >= 4.35 ? WIDE_KINDS : NARROW_KINDS;
      // A model stretches only so far: the size it is drawn at must fit the water and its neighbours too.
      const kind = pool.map((_, i) => pool[(seed + i) % pool.length]!).find((k) => {
        const [l, w] = houseboatSize(k, lengthM, widthM);
        return houseboatFullyOnWater(map, x, z, yaw, l + 0.1, w + 0.1)
          && !meetsHull(x, z, yaw, Math.max(l, lengthM), Math.max(w, widthM)) && !meetsRoute(x, z, yaw, l, w);
      });
      if (!kind) return null;
      const [l, w] = houseboatSize(kind, lengthM, widthM);
      taken.add(x, z, yaw, Math.max(l, lengthM), Math.max(w, widthM));
      return { kind, yaw };
    },
    fits(kind, x, z, yaw) {
      const [nominalL, w] = amsterdamStreetSize(kind)!, l = nominalL + 0.1;
      return houseboatFullyOnWater(map, x, z, yaw, l + 0.2, w + 0.3) && !meetsHull(x, z, yaw, l, w) && !meetsRoute(x, z, yaw, l, w)
        && [-0.5, -0.25, 0, 0.25, 0.5].every((u) => !onBridgeDeck(map, x + Math.cos(yaw) * u * l / CITY_UNIT, z + Math.sin(yaw) * u * l / CITY_UNIT));
    },
    take(kind, x, z, yaw) {
      const [l, w] = amsterdamStreetSize(kind)!;
      taken.add(x, z, yaw, l, w);
    },
  };
}
