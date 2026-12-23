// The quays of the canal belt as stretches: each street along the water becomes one line with the houses on its left
// and the canal on its right. Along (s) and across (t, to the water) are metres.
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { wayHalfWidth } from "../src/worlds/engines/street/layout/city-map-way-width.ts";

/** The four canals of the belt and the canals that cross them. */
export const CANAL_STREETS = [
  "Prinsengracht", "Keizersgracht", "Herengracht", "Singel",
  "Brouwersgracht", "Leliegracht", "Leidsegracht", "Reguliersgracht", "Spiegelgracht", "Blauwburgwal",
] as const;

const WATER_M = 16, SHORT_M = 14, STEP_M = 3, WET = 0.6;

export interface Stretch {
  readonly name: string;
  readonly longM: number;
  /** Half the width of its road. */
  readonly halfM: number;
  at(s: number, t: number): [x: number, z: number];
  along(x: number, z: number): [s: number, t: number];
  /** The heading of its line at `s`. */
  heading(s: number): number;
}

type Points = readonly (readonly [number, number])[];

export function lineStretch(name: string, halfM: number, points: Points): Stretch {
  const parts = points.slice(1).map((b, i) => ({ a: points[i]!, b })).filter(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6);
  let longM = 0;
  const legs = parts.map(({ a, b }) => {
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]), leg = { a, ux: (b[0] - a[0]) / far, uz: (b[1] - a[1]) / far, s: longM, far: far * CITY_UNIT };
    longM += leg.far;
    return leg;
  });
  const legAt = (s: number): typeof legs[number] => legs.findLast((leg) => leg.s <= s) ?? legs[0]!;
  return {
    name, longM, halfM,
    at(s, t) { const { a, ux, uz, s: s0 } = legAt(s), d = s - s0; return [a[0] + (ux * d - uz * t) / CITY_UNIT, a[1] + (uz * d + ux * t) / CITY_UNIT]; },
    along(x, z) {
      let best: [number, number] = [0, Infinity], nearest = Infinity;
      legs.forEach(({ a, ux, uz, s, far }, i) => {
        const d = ((x - a[0]) * ux + (z - a[1]) * uz) * CITY_UNIT, t = ((z - a[1]) * ux - (x - a[0]) * uz) * CITY_UNIT;
        // The first and the last leg go on beyond their ends.
        const over = Math.max(i ? -d : 0, i < legs.length - 1 ? d - far : 0, 0), away = Math.hypot(over, t);
        if (away < nearest) { nearest = away; best = [s + Math.min(Math.max(d, i ? 0 : -Infinity), i < legs.length - 1 ? far : Infinity), t]; }
      });
      return best;
    },
    heading(s) { const { ux, uz } = legAt(s); return Math.atan2(uz, ux); },
  };
}

/** Every street of the belt that runs along a canal. */
export function canalStretches(map: CityMap, names: readonly string[] = CANAL_STREETS): Stretch[] {
  const wanted = new Set(names), out: Stretch[] = [];
  for (const way of map.ways) {
    if (!way.name || !wanted.has(way.name) || (way.flags & WAY_BRIDGE) || (way.kind !== "street" && way.kind !== "service" && way.kind !== "pedestrian")) continue;
    const half = wayHalfWidth(way) * CITY_UNIT, line = lineStretch(way.name, half, way.points);
    if (line.longM < SHORT_M) continue;
    let left = 0, right = 0, all = 0;
    for (let s = STEP_M / 2; s < line.longM; s += STEP_M, all++) {
      const wet = (side: number): number => { for (let t = half; t <= WATER_M; t += 0.5) if (onWater(map, ...line.at(s, t * side))) return t; return Infinity; };
      const [l, r] = [wet(-1), wet(1)];
      if (l < r) left++; else if (r < l) right++;
    }
    if (Math.max(left, right) < all * WET) continue;
    out.push(right > left ? line : lineStretch(way.name, half, way.points.toReversed()));
  }
  return out;
}
