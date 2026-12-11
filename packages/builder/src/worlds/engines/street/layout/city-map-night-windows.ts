// A city's signature night light (city.json `night.windows`): the footprint edges of buildings of the named uses that
// front one of the named streets or stretches, or, for a group that maps its rooms, the walls those rooms stand on.
// The view's backdrop lights their ground floors after dusk in the skin's colour (Amsterdam: De Wallen's windows).
import type { CityStretch } from "@noopolis/model";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { CityMap, MapBuilding, MapWay } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { windowRooms } from "./city-map-window-rooms.ts";
import type { Point2 } from "./street-path-types.ts";
import { closestOnSegment, FRONT_REACH, gap, middle, type Segment } from "./city-map-night-windows-geometry.ts";

export { closestOnSegment, FRONT_REACH, frontsSegment, type Segment } from "./city-map-night-windows-geometry.ts";

const segmentsOf = (ways: readonly MapWay[]): Segment[] =>
  ways.flatMap((way) => way.points.slice(1).map((point, i): Segment => [way.points[i]!, point]));

// The point of `from` closest to any point of `to`.
function meeting(from: readonly Segment[], to: readonly Segment[]): Point2 | undefined {
  let best: Point2 | undefined, distance = Infinity;
  for (const s of from)
    for (const t of to)
      for (const p of t) {
        const c = closestOnSegment(p, s), d = gap(c, p);
        if (d < distance) [best, distance] = [c, d];
      }
  return best;
}

/** Every street name a city's night windows front, whole or in stretches. */
export const nightWindowStreets = (map: CityMap): string[] =>
  cityById(map.city).definition.night.windows.flatMap((group) => [...group.streets, ...(group.stretches ?? []).map((stretch) => stretch.street)]);

// The centre-line segments of one stretch: north (-z) of where its cross streets meet it, or between two cross
// streets on the side they meet it.
function stretchSegments(named: (...names: readonly string[]) => Segment[], stretch: CityStretch): Segment[] {
  const street = named(stretch.street);
  if ("northOf" in stretch) {
    const cut = meeting(named(...stretch.northOf), street);
    return cut ? street.filter((s) => middle(s)[1] < cut[1]) : [];
  }
  const a = meeting(named(stretch.between[0]), street), b = meeting(named(stretch.between[1]), street);
  if (!a || !b) return [];
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
  return street.filter((s) => {
    const m = middle(s), t = ((m[0] - a[0]) * dx + (m[1] - a[1]) * dz) / (length * length);
    return t >= -0.05 && t <= 1.05 && Math.abs((m[0] - a[0]) * dz - (m[1] - a[1]) * dx) / length < stretch.side;
  });
}

/** The centre-line segments of every street one group of night windows fronts. */
export function nightWindowSegments(map: CityMap, group = 0): Segment[] {
  const windows = cityById(map.city).definition.night.windows[group];
  if (!windows) return [];
  const named = (...names: readonly string[]): Segment[] => segmentsOf(map.ways.filter((way) => way.name && names.includes(way.name)));
  return [...named(...windows.streets), ...(windows.stretches ?? []).flatMap((stretch) => stretchSegments(named, stretch))];
}

/** Building index to the outline edges (index i is the edge from point i to i + 1) that front a night-window street. */
export function nightWindowFronts(map: CityMap): Map<number, Set<number>> {
  return finishSteps(nightWindowFrontsInSteps(map));
}

// The same, pausing every few thousand buildings.
export function* nightWindowFrontsInSteps(map: CityMap): WorkSteps<Map<number, Set<number>>> {
  const fronts = new Map<number, Set<number>>(), groups = cityById(map.city).definition.night.windows;
  let mapped = false;
  for (let group = 0; group < groups.length; group++) {
    yield;
    const win = groups[group]!;
    // A group that maps its rooms one by one lights only the walls they stand on (city-map-window-rooms.ts).
    if (win.rooms) {
      if (!mapped) for (const room of windowRooms(map)) fronts.set(room.building, (fronts.get(room.building) ?? new Set<number>()).add(room.edge));
      mapped = true;
      continue;
    }
    const segments = nightWindowSegments(map, group);
    yield;
    yield* frontsOf(map, segments, new Set(win.uses), fronts, win.frontReach ?? FRONT_REACH);
  }
  return fronts;
}

// Spatial grid cell edge for segment lookup (units).
const SEG_CELL = 10;
const segKey = (cx: number, cz: number): number => (cx + 4096) * 8192 + cz + 4096;

/** The edges of buildings of `uses` (any use when left out) that front `segments`, added to `fronts`. */
export function* frontsOf(
  map: CityMap,
  segments: readonly Segment[],
  uses: ReadonlySet<string> | undefined,
  fronts: Map<number, Set<number>>,
  frontReach = FRONT_REACH,
): WorkSteps<void> {
  if (!segments.length) return;
  const reach = frontReach + 1, reach2 = frontReach * frontReach;
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  const grid = new Map<number, number[]>();
  const sBox = new Float32Array(segments.length * 4);
  for (let si = 0; si < segments.length; si++) {
    const [p, q] = segments[si]!;
    const sl = Math.min(p[0], q[0]), sr = Math.max(p[0], q[0]), sn = Math.min(p[1], q[1]), sf = Math.max(p[1], q[1]);
    sBox[si * 4] = sl; sBox[si * 4 + 1] = sr; sBox[si * 4 + 2] = sn; sBox[si * 4 + 3] = sf;
    if (sl < l) l = sl; if (sr > r) r = sr; if (sn < n) n = sn; if (sf > f) f = sf;
    for (let cx = Math.floor(sl / SEG_CELL); cx <= Math.floor(sr / SEG_CELL); cx++)
      for (let cz = Math.floor(sn / SEG_CELL); cz <= Math.floor(sf / SEG_CELL); cz++) {
        const key = segKey(cx, cz), list = grid.get(key);
        if (list) list.push(si);
        else grid.set(key, [si]);
      }
    if (si % 10 === 9) yield;
  }
  const near = (b: MapBuilding): boolean => b.box[0] <= r + reach && b.box[1] >= l - reach && b.box[2] <= f + reach && b.box[3] >= n - reach;
  const seen = new Uint32Array(segments.length);
  const close: Segment[] = [];
  let stamp = 0;
  yield;
  for (const [index, building] of map.buildings.entries()) {
    if (index % 4 === 3) yield;
    if ((uses && !uses.has(building.use)) || building.outline || building.hidden || !near(building)) continue;
    const ring = building.rings[0] ?? [];
    const [bl, br, bn, bf] = building.box;
    close.length = 0;
    stamp++;
    for (let cx = Math.floor((bl - reach) / SEG_CELL); cx <= Math.floor((br + reach) / SEG_CELL); cx++)
      for (let cz = Math.floor((bn - reach) / SEG_CELL); cz <= Math.floor((bf + reach) / SEG_CELL); cz++) {
        const list = grid.get(segKey(cx, cz));
        if (!list) continue;
        for (const si of list) {
          if (seen[si] === stamp) continue;
          seen[si] = stamp;
          const off = si * 4;
          if (sBox[off]! <= br + reach && sBox[off + 1]! >= bl - reach
            && sBox[off + 2]! <= bf + reach && sBox[off + 3]! >= bn - reach) close.push(segments[si]!);
        }
      }
    if (!close.length) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
      if (len2 < 0.25) continue;
      const len = Math.sqrt(len2), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, nx = dz / len, nz = -dx / len;
      let hit = false;
      for (let k = 0; k < close.length; k++) {
        const [p, q] = close[k]!;
        const sdx = q[0] - p[0], sdz = q[1] - p[1], slen2 = sdx * sdx + sdz * sdz;
        const t = slen2 > 0 ? Math.max(0, Math.min(1, ((mx - p[0]) * sdx + (mz - p[1]) * sdz) / slen2)) : 0;
        const ox = p[0] + sdx * t - mx, oz = p[1] + sdz * t - mz, d2 = ox * ox + oz * oz;
        if (d2 <= reach2 && (d2 < 0.0025 || (ox * nx + oz * nz) > 0.5 * Math.sqrt(d2))) { hit = true; break; }
      }
      if (hit) {
        const edges = fronts.get(building.index) ?? new Set<number>();
        fronts.set(building.index, edges.add(i));
      }
    }
  }
}
