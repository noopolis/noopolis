// Where neighbours can stand at the windows of a real map's buildings: the street fronts of the buildings near some
// points, each window the facade shader lights after dusk (facade-shader.ts, worked out here by the same rule and the
// same rand), and on fronts the Porteno dressing gives balconies (city-backdrop-porteno.ts) the balcony before it. A
// spot stands in the window frame or on the balcony, facing out. DOM-free; looks only.
import type { Point2 } from "../../../shared/layout/index.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { nightWindowFronts } from "../layout/city-map-night-windows.ts";
import { shaderRand as rand } from "../layout/red-window-figures.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import { hashOf } from "./city-backdrop-sink.ts";
import { DRIVABLE } from "./city-detail-index.ts";

/** A place to stand at a lit window: feet `at`, facing `heading` (out along `out`), on a balcony or in the frame. */
export interface WindowSpot { id: string; building: number; at: [number, number, number]; heading: number; out: Point2; balcony: boolean; storey: number; reach: number }

// The Porteno balconies' storeys and depth (city-backdrop-porteno.ts), the narrowest front that gets them, how far a
// road may lie from a front, and a front's narrowest length.
const GROUND = 1.65, STOREY = 1.3, LOW = GROUND + 2 * STOREY, ROAD_REACH = 9, FRONT = 1.4;

interface Window { lit: boolean; y0: number; lo: number }

/** The facade shader's window at column `col` of storey `k` (k >= 1) for a wall of `style`, `seed` and `bay` under a
 * roof `roof` above the floor, in facade mode `mode`: whether it shows, and if so whether it is lit after dusk. */
export function facadeWindow(mode: number, style: number, seed: number, col: number, k: number, bay: number, roof: number): Window | undefined {
  if (mode === 1 || style < 1 || style > 3 || k < 1) return undefined;
  const s = seed % 512, localFront = mode === 3, zinc = localFront && s >= 256;
  const stucco = localFront ? s >= 128 && s < 256 : mode === 2 && style <= 2;
  const ground = zinc ? 1.09 : 1.65, storey = zinc ? 1.15 : 1.3, y0 = ground + (k - 1) * storey;
  let lo = .3, hi = 1.12;
  if (style === 3) { lo = .32; hi = 1.05; }
  if (stucco) { lo = localFront ? .12 : .26; hi = 1.1; }
  if (zinc) { lo = .12; hi = .91; }
  if (!(hi > lo + .15 && y0 + hi + (zinc ? .06 : .22) <= roof)) return undefined;
  const share = .35 + .2 * rand(s, 1, 1) + .3 * (rand(s, k, 7) - .5);
  return { lit: rand(s, col, k) < share, y0, lo };
}

/** A map's carriageway segments within `reach` of a point, for testing fronts against. */
function roadsNear(map: CityMap, [x, z]: Point2, reach: number): [Point2, Point2][] {
  const out: [Point2, Point2][] = [];
  for (const way of map.ways) {
    if (!DRIVABLE.has(way.kind)) continue;
    for (let i = 1; i < way.points.length; i++) {
      const a = way.points[i - 1]!, b = way.points[i]!;
      if (Math.min(a[0], b[0]) > x + reach || Math.max(a[0], b[0]) < x - reach || Math.min(a[1], b[1]) > z + reach || Math.max(a[1], b[1]) < z - reach) continue;
      out.push([a, b]);
    }
  }
  return out;
}

// The street fronts of a building as the Porteno near detail finds them: outer edges at least FRONT long whose outside
// is open ground, with a road beyond them running along them.
function streetFronts(map: CityMap, building: MapBuilding, roads: readonly [Point2, Point2][]): { edge: number; a: Point2; b: Point2; length: number }[] {
  const ring = building.rings[0] ?? [], fronts = [];
  for (let edge = 0; edge < ring.length; edge++) {
    const a = ring[edge]!, b = ring[(edge + 1) % ring.length]!, east = b[0] - a[0], south = b[1] - a[1], length = Math.hypot(east, south);
    if (length < FRONT) continue;
    const mx = a[0] + east / 2, mz = a[1] + south / 2, nx = south / length, nz = -east / length;
    if (map.buildingsNear(mx + nx * .35, mz + nz * .35).some((o) => !o.outline && !o.hidden && inFootprint([mx + nx * .35, mz + nz * .35], [o.rings[0] ?? []]))) continue;
    const road = roads.some(([p, q]) => {
      const dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((mx - p[0]) * dx + (mz - p[1]) * dz) / l2));
      const fx = p[0] + dx * t - mx, fz = p[1] + dz * t - mz, l = Math.sqrt(l2);
      return Math.hypot(fx, fz) <= ROAD_REACH && fx * nx + fz * nz >= .5 && Math.abs(dx * east + dz * south) / l >= length * .65;
    });
    if (road) fronts.push({ edge, a, b, length });
  }
  return fronts;
}

/** Every spot at a lit window on the street fronts of the buildings within `reach` of `centre`, nearest first, leaving
 * out the buildings `skip` holds a point of (a home the view opens) and buildings of no facade the shader windows. */
export function windowSpots(map: CityMap, centre: Point2, reach: number, skip: readonly Point2[] = []): WindowSpot[] {
  const streetscape = cityStreetscape(map.city), mode = streetscape?.buildingDressing === "classical-masonry" ? 1
    : streetscape?.altbauFronts ? 2 : streetscape?.balconies ? 3 : 0;
  if (mode === 1) return [];
  const roads = roadsNear(map, centre, reach + ROAD_REACH), avenues = nightWindowFronts(map), spots: WindowSpot[] = [];
  for (const building of map.buildingsNear(centre[0], centre[1], reach)) {
    if (building.outline || building.hidden || !["house", "shop"].includes(building.use)) continue;
    const ring = building.rings[0] ?? [];
    if (ring.length < 3 || skip.some((p) => inFootprint(p, [ring]))) continue;
    const shell = shellOf(building, building, map.city), eave = (shell.platform?.eave ?? shell.gable?.eave ?? shell.top) - shell.floor;
    const fronts = streetFronts(map, building, roads).sort((x, y) => y.length - x.length);
    const balconied = !!streetscape?.balconies && (eave > LOW + STOREY || !!shell.platform || shell.seed >= 256);
    fronts.forEach(({ edge, a, b, length }, rank) => {
      const style = avenues.get(building.index)?.has(edge) && shell.style <= 3 && shell.style > 0 && shell.porteno ? 2 : shell.style;
      const { bay } = facadeWall(style, shell.seed, length, shell.area, 1, false);
      const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, out: Point2 = [uz, -ux], heading = Math.atan2(out[1], out[0]);
      // The balconies' spans along the front (a running one, or two French balconies), as the dressing draws them.
      const h = hashOf(building.index * 31 + edge), run = (h & 3) !== 0, depth = shell.seed >= 128 && shell.seed < 256 ? .31 : .38;
      const spans: [number, number][] = balconied && rank < (shell.platform ? 2 : 1) && length >= 1.8 ? (run ? [[.12, .88]] : [[.12, .4], [.6, .88]]) : [];
      for (let k = 1; k < 16; k++) {
        let shown = false;
        for (let col = 0; col < Math.round(length / bay); col++) {
          const w = facadeWindow(mode, style, shell.seed, col, k, bay, eave);
          if (!w) continue;
          shown = true;
          if (!w.lit) continue;
          const t = (col + .5) * bay / length, on = spans.some(([s0, s1]) => t > s0 + .04 && t < s1 - .04);
          const level = on ? GROUND + (k - 1) * STOREY + .06 : w.y0, step = on ? depth * .55 : .06;
          if (on && level - .06 + STOREY >= eave - .2) continue;
          const x = a[0] + (b[0] - a[0]) * t + out[0] * step, z = a[1] + (b[1] - a[1]) * t + out[1] * step;
          spots.push({ id: `${building.index}.${edge}.${k}.${col}`, building: building.index, at: [x, shell.floor + level, z], heading, out, balcony: on, storey: k,
            reach: Math.hypot(x - centre[0], z - centre[1]) });
        }
        if (!shown) break;
      }
    });
  }
  return spots.filter((s) => s.reach <= reach).sort((p, q) => p.reach - q.reach);
}
