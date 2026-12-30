// Generic data-driven night street-light baking from city.json `night.streetLight`: street-lamp pools along
// avenues and alleys plus warm commercial accent glow in declared neon districts, excluding quiet districts
// (such as palace moats) and keeping elevated railway tracks and ballast dark.
import type { CityStreetLight } from "@noopolis/model";
import type { CityMap } from "../layout/city-map-data.ts";
import { WAY_TUNNEL } from "../layout/city-map-format.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityDistrictAt } from "../layout/city-streetscape.ts";
import type { Point2 } from "../../../shared/layout/index.ts";

export type LightSplat = (x: number, z: number, reach: number, peak: number, channel: number) => void;

const RAIL_CELL = 6;
const cellKey = (cx: number, cz: number): number => (cx + 4096) * 8192 + cz + 4096;

/** Builds a fast coarse spatial set of cells occupied by surface railway tracks so rail ballast stays dark. */
function railExclusionCells(map: CityMap): ReadonlySet<number> {
  const cells = new Set<number>();
  for (const rail of map.rails) {
    if (rail.kind !== "rail" || (rail.flags & WAY_TUNNEL)) continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const [ax, az] = rail.points[i]!, [bx, bz] = rail.points[i + 1]!;
      const x0 = Math.floor((Math.min(ax, bx) - 2.5) / RAIL_CELL);
      const x1 = Math.floor((Math.max(ax, bx) + 2.5) / RAIL_CELL);
      const z0 = Math.floor((Math.min(az, bz) - 2.5) / RAIL_CELL);
      const z1 = Math.floor((Math.max(az, bz) + 2.5) / RAIL_CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) cells.add(cellKey(cx, cz));
    }
  }
  return cells;
}

/** Splats a city's street lamps and commercial night spill in yielded steps while keeping quiet districts and rail ballast dark. */
export function* splatCityStreetLight(
  map: CityMap,
  config: CityStreetLight,
  splat: LightSplat,
): Generator<void, void> {
  const exclude = new Set(config.excludeDistricts ?? []);
  const neon = new Set(config.neonDistricts ?? []);
  const avenueSpacing = config.avenueSpacing ?? 18;
  const alleySpacing = config.alleySpacing ?? 16;
  const lampReach = config.lampReach ?? 4.4;
  const neonReach = config.neonReach ?? 3.8;
  const railCells = railExclusionCells(map);
  const cityId = map.city;
  let ops = 0;

  for (const way of map.ways) {
    if (way.flags & WAY_TUNNEL) continue;
    if (way.kind === "footway" || way.kind === "cycleway" || way.kind === "steps" || way.kind === "service") continue;
    const isMain = way.kind === "main" || way.kind === "busway";
    const isAlley = way.kind === "pedestrian";
    const spacing = isMain ? avenueSpacing : alleySpacing;

    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 2.0) continue;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const district = exclude.size || neon.size ? cityDistrictAt(cityId, mx, mz) : "";
      if (exclude.has(district)) continue;

      const steps = Math.max(1, Math.round(len / spacing));
      const neonArea = neon.has(district);
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        // Keep railway viaduct tracks and ballast dark at night.
        if (railCells.has(cellKey(Math.floor(x / RAIL_CELL), Math.floor(z / RAIL_CELL)))) continue;
        splat(x, z, lampReach, isMain ? 135 : 92, 0);
        if (neonArea && (isMain || isAlley)) {
          splat(x, z, neonReach, 110, 1);
          splat(x, z, 0.85, 160, 3);
        }
        if (++ops % 32 === 0) yield;
      }
    }
  }
}

// How far a mapped lamp keeps the assumed ones away, in units: about the spacing of lamps along a street.
const MAPPED_NEAR = 12;

/** The street lamps the baked light assumes where the map knows none near: the field of single lamps takes them too. */
export function* unmappedLamps(map: CityMap, known: readonly Point2[]): Generator<void, Point2[]> {
  const config = cityById(map.city).definition.night?.streetLight, lamps: Point2[] = [], cells = new Set<number>();
  if (!config) return lamps;
  const cell = (v: number): number => Math.floor(v / MAPPED_NEAR);
  for (const [x, z] of known) cells.add(cellKey(cell(x), cell(z)));
  const near = (x: number, z: number): boolean => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => cells.has(cellKey(cell(x) + i, cell(z) + j))));
  yield* splatCityStreetLight(map, config, (x, z, _reach, _peak, channel) => { if (channel === 0 && !near(x, z)) lamps.push([x, z]); });
  return lamps;
}
