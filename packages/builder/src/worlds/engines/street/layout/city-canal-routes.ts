// The routes boats keep on a real map's canals. The mapped canal centrelines join into chains that run on straight
// through junctions. Along each chain, sampled every unit, the free corridor is measured across it: from the quay walls
// and the moored houseboats on either side. A boat keeps to the right of the corridor's middle, so two pass each other
// with room, and turns where the water opens wide enough to swing its whole hull round; a route is that loop, out on
// one side and back on the other. Pure geometry, worked out a slice at a time (city-canal-boats.ts).
import type { Point2 } from "../../../shared/layout/index.ts";
import { undersideAt, type BridgeArch } from "./city-bridge-arches.ts";
import type { CityMap } from "./city-map-data.ts";

export interface Hull { length: number; beam: number; height: number }
export interface CanalRoute {
  // The closed loop a boat's middle follows, every half unit, and how far along it each point lies.
  loop: Point2[];
  along: number[];
  total: number;
  hull: Hull;
}

const SAMPLE = 1, REACH = 16, CELL = 4;
// The room kept between a hull and a wall or houseboat, between two boats passing, and the widest water a route keeps
// to (the open IJ belongs to the ferries).
export const WALL_GAP = 0.35, PASS_GAP = 0.5, CLEARANCE = 0.05, MIN_RUN = 30;
const BEND = Math.cos(35 * Math.PI / 180);

const key = (p: Point2): string => Math.round(p[0] * 2) + "," + Math.round(p[1] * 2);
const sub = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]];
const unit = (v: Point2): Point2 => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/** The canal centrelines joined into chains that go on straight through each junction, longest first. */
export function canalChains(map: CityMap): Point2[][] {
  const lines = map.canals.filter((c) => c.points.length >= 2).map((c) => c.points);
  const ends = new Map<string, { line: number; head: boolean }[]>();
  lines.forEach((pts, line) => {
    for (const head of [true, false]) {
      const k = key(head ? pts[0]! : pts.at(-1)!), list = ends.get(k) ?? [];
      list.push({ line, head });
      ends.set(k, list);
    }
  });
  // The direction a line leaves a junction by.
  const out = (line: number, head: boolean): Point2 => {
    const pts = lines[line]!;
    return unit(head ? sub(pts[Math.min(1, pts.length - 1)]!, pts[0]!) : sub(pts.at(-2)!, pts.at(-1)!));
  };
  // At each junction, pair the ends that run on straightest into each other, best pairs first.
  const next = new Map<string, { line: number; head: boolean }>();
  for (const list of [...ends.values()]) {
    const pairs: [number, number, number][] = [];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = out(list[i]!.line, list[i]!.head), b = out(list[j]!.line, list[j]!.head), straight = -(a[0] * b[0] + a[1] * b[1]);
        if (straight >= BEND && list[i]!.line !== list[j]!.line) pairs.push([straight, i, j]);
      }
    pairs.sort((p, q) => q[0] - p[0] || p[1] - q[1] || p[2] - q[2]);
    const used = new Set<number>();
    for (const [, i, j] of pairs) {
      if (used.has(i) || used.has(j)) continue;
      used.add(i).add(j);
      const a = list[i]!, b = list[j]!;
      next.set(a.line + (a.head ? "h" : "t"), b);
      next.set(b.line + (b.head ? "h" : "t"), a);
    }
  }
  const seen = new Set<number>(), chains: Point2[][] = [];
  const walk = (line: number, head: boolean): Point2[] => {
    const pts: Point2[] = [];
    // Enter `line` at its head (or tail) end and follow the pairs on from its other end.
    for (let at: { line: number; head: boolean } | undefined = { line, head }; at && !seen.has(at.line);) {
      seen.add(at.line);
      const own = at.head ? lines[at.line]! : [...lines[at.line]!].reverse();
      pts.push(...(pts.length ? own.slice(1) : own));
      at = next.get(at.line + (at.head ? "t" : "h"));
    }
    return pts;
  };
  lines.forEach((_, line) => {
    if (seen.has(line)) return;
    // Start from a chain's end: go back along the pairs as far as they lead first.
    let at = { line, head: true };
    for (let back = next.get(line + "h"), guard = 0; back && guard < lines.length; guard++) {
      at = { line: back.line, head: !back.head };
      if (at.line === line) break;
      back = next.get(back.line + (back.head ? "t" : "h"));
    }
    chains.push(walk(at.line, at.head));
  });
  return chains.map(resample).filter((c) => c.length > 8).sort((a, b) => b.length - a.length);
}

function resample(points: readonly Point2[]): Point2[] {
  const out: Point2[] = [points[0]!];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = SAMPLE - carry;
    for (; s <= len; s += SAMPLE) out.push([a[0] + (b[0] - a[0]) * s / len, a[1] + (b[1] - a[1]) * s / len]);
    carry = len - (s - SAMPLE);
  }
  return out;
}

/** The walls and houseboats a boat keeps clear of: their edges, and the areas themselves, filed by cell. */
export class Obstacles {
  private readonly edges = new Map<number, [Point2, Point2][]>();
  private readonly areas = new Map<number, { contains(x: number, z: number): boolean; boat: boolean }[]>();

  /** The map's water and houseboats filed in, a few dozen areas a step. */
  static *of(map: CityMap): Generator<void, Obstacles> {
    const obstacles = new Obstacles(), boats = map.buildings.filter((b) => b.use === "houseboat" && !b.hidden && (b.rings[0]?.length ?? 0) >= 3);
    for (const [i, [rings, boat]] of [...map.water.map((r) => [r, false] as const), ...boats.map((b) => [[b.rings[0]!], true] as const)].entries()) {
      if (i % 20 === 19) yield;
      obstacles.file(rings, boat);
    }
    // A mapped pier can also carry a building tag. Its footprint blocks even the lowest boat.
    for (const way of map.ways) for (const pier of way.piers ?? []) obstacles.file([pier], true);
    return obstacles;
  }

  private file(rings: readonly (readonly Point2[])[], boat: boolean): void {
    const outer = rings[0] ?? [];
    if (outer.length < 3) return;
    for (const ring of rings) for (let i = 0; i < ring.length; i++) this.fileEdge(ring[i]!, ring[(i + 1) % ring.length]!);
    const [shore, ...islands] = rings.map(shoreline);
    const area = { boat, contains: (x: number, z: number) => shore!(x, z) && !islands.some(contains => contains(x, z)) };
    const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]);
    for (const k of cells(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs))) {
      const list = this.areas.get(k);
      if (list) list.push(area); else this.areas.set(k, [area]);
    }
  }

  private fileEdge(a: Point2, b: Point2): void {
    for (const k of cells(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]))) {
      const list = this.edges.get(k);
      if (list) list.push([a, b]); else this.edges.set(k, [[a, b]]);
    }
  }

  /** How far a ray from `p` along `d` (a unit vector) runs before it meets a wall or houseboat, up to REACH. */
  ray(p: Point2, d: Point2): number {
    let best = REACH;
    const seen = new Set<[Point2, Point2][]>();
    for (let s = 0; s <= best + CELL; s += CELL / 2) {
      const list = this.edges.get(cellOf(p[0] + d[0] * s, p[1] + d[1] * s));
      if (!list || seen.has(list)) continue;
      seen.add(list);
      for (const [a, b] of list) {
        const ex = b[0] - a[0], ez = b[1] - a[1], den = d[0] * ez - d[1] * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((a[0] - p[0]) * ez - (a[1] - p[1]) * ex) / den, u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
        if (t >= 0 && u >= 0 && u <= 1 && t < best) best = t;
      }
    }
    return best;
  }

  /** Whether a point stands on open water: on the map's water and out of every houseboat. */
  open(x: number, z: number): boolean {
    let wet = false;
    for (const { contains, boat } of this.areas.get(cellOf(x, z)) ?? []) {
      if (!contains(x, z)) continue;
      if (boat) return false;
      wet = true;
    }
    return wet;
  }
}

const cellOf = (x: number, z: number): number => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
function cells(l: number, r: number, n: number, f: number): number[] {
  const out: number[] = [];
  for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++)
    for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) out.push(i * 65536 + j);
  return out;
}
// A point's horizontal ray can cross only the shoreline edges in the same row of cells.
function shoreline(ring: readonly Point2[]): (x: number, z: number) => boolean {
  const rows = new Map<number, number[]>();
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]![1], b = ring[j]![1];
    if (a === b) continue;
    const first = Math.floor(Math.min(a, b) / CELL), end = Math.ceil(Math.max(a, b) / CELL);
    for (let row = first; row < end; row++) {
      const edges = rows.get(row);
      if (edges) edges.push(i);
      else rows.set(row, [i]);
    }
  }
  return (x, z) => {
    let hit = false;
    for (const i of rows.get(Math.floor(z / CELL)) ?? []) {
      const a = ring[i]!, b = ring[i ? i - 1 : ring.length - 1]!;
      if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
}

/** The corridor along a chain: at each sample, the left of the chain and how far to its left the free water's middle
 * lies, a few hundred samples a step. */
export function* corridor(chain: readonly Point2[], obstacles: Obstacles): Generator<void, { middle: number[]; normal: Point2[] }> {
  const normal: Point2[] = [], raw: number[] = [];
  for (let i = 0; i < chain.length; i++) {
    if (i % 300 === 299) yield;
    const t = unit(sub(chain[Math.min(chain.length - 1, i + 1)]!, chain[Math.max(0, i - 1)]!)), n: Point2 = [-t[1], t[0]];
    normal.push(n);
    raw.push((obstacles.ray(chain[i]!, n) - obstacles.ray(chain[i]!, [-n[0], -n[1]])) / 2);
  }
  // The middle eases along the chain, so a boat holds its line past a moored houseboat or a wall's kink.
  const window = 6;
  return { normal, middle: raw.map((_, i) => {
    const near = raw.slice(Math.max(0, i - window), i + window + 1);
    return near.reduce((sum, m) => sum + m, 0) / near.length;
  }) };
}

/** The route a hull keeps along a chain, or none where it cannot pass or turn; it keeps `apart` from earlier routes. */
export function* routeOf(chain: readonly Point2[], hull: Hull, obstacles: Obstacles, arches: readonly BridgeArch[],
  water: number, apart: (p: Point2, reach: number) => boolean = () => true): Generator<void, CanalRoute | undefined> {
  const { middle, normal } = yield* corridor(chain, obstacles);
  const lane = hull.beam / 2 + PASS_GAP / 2, top = water + hull.height + CLEARANCE, reach = hullReach(hull);
  const at = (i: number, side: number): Point2 => [chain[i]![0] + normal[i]![0] * (middle[i]! + side), chain[i]![1] + normal[i]![1] * (middle[i]! + side)];
  // A hull fits at a sample on a lane where its whole outline, a wall's gap wider, lies on open water under any arch.
  const fits = (i: number, side: number): boolean => {
    const p = at(i, side), a = at(Math.max(0, i - 1), side), b = at(Math.min(chain.length - 1, i + 1), side);
    return hullFits(obstacles, arches, p, Math.atan2(b[1] - a[1], b[0] - a[0]), hull, top);
  };
  const ok: boolean[] = [];
  for (let i = 0; i < chain.length; i++) {
    if (i % 150 === 149) yield;
    ok.push(i > 0 && i < chain.length - 1 && fits(i, -lane) && fits(i, lane) && apart(at(i, 0), reach + lane));
  }
  const swing = turnRadius(hull), bad = new Set<number>();
  const turns = (i: number): boolean => {
    const c = at(i, 0);
    for (let r = swing / 3; r <= swing + 1e-6; r += swing / 3)
      for (let k = 0; k < 16; k++)
        if (!obstacles.open(c[0] + Math.cos(k * Math.PI / 8) * r, c[1] + Math.sin(k * Math.PI / 8) * r)) return false;
    return undersideAt(arches, c[0], c[1]) === Infinity && apart(c, swing);
  };
  // The longest stretch the hull passes, turning at the places nearest its ends; then every place a boat passes round
  // the loop is checked, and a sample where its hull would touch is struck off and the loop laid again.
  for (let attempt = 0; attempt < 12; attempt++) {
    let best: [number, number] = [0, -1];
    for (let i = 0; i < ok.length;) {
      if (!ok[i] || bad.has(i)) { i++; continue; }
      let j = i;
      while (j + 1 < ok.length && ok[j + 1] && !bad.has(j + 1)) j++;
      if (j - i > best[1] - best[0]) best = [i, j];
      i = j + 1;
    }
    let from = best[0], to = best[1];
    while (from < to && !turns(from)) from++;
    while (to > from && !turns(to)) to--;
    if ((to - from) * SAMPLE < Math.max(MIN_RUN, hull.length * 4)) return undefined;
    const loop: Point2[] = [], samples: number[] = [], lay = (i: number, side: number): void => { loop.push(at(i, side)); samples.push(i); };
    for (let i = from; i <= to; i++) lay(i, -lane);
    for (const p of arc(at(to, 0), at(to, -lane), at(to, lane), at(to, -lane), at(to - 1, -lane))) { loop.push(p); samples.push(to); }
    for (let i = to; i >= from; i--) lay(i, lane);
    for (const p of arc(at(from, 0), at(from, lane), at(from, -lane), at(from, lane), at(from + 1, lane))) { loop.push(p); samples.push(from); }
    const along = [0];
    for (let i = 1; i < loop.length; i++) along.push(along[i - 1]! + Math.hypot(loop[i]![0] - loop[i - 1]![0], loop[i]![1] - loop[i - 1]![1]));
    const route = { loop, along, total: along.at(-1)! + Math.hypot(loop[0]![0] - loop.at(-1)![0], loop[0]![1] - loop.at(-1)![1]), hull };
    yield;
    const before = bad.size;
    for (let n = 1, s = 0; s < route.total; s += 0.2, n++) {
      if (n % 300 === 0) yield;
      const { at: p, heading, index } = poseAt(route, s);
      if (!hullFits(obstacles, arches, p, heading, hull, top)) for (const k of [index, (index + 1) % loop.length]) bad.add(samples[k]!);
    }
    if (bad.size === before) return route;
  }
  return undefined;
}

/** Where a boat is `distance` round its route's loop, which way it heads and the loop point it last passed. */
export function poseAt(route: CanalRoute, distance: number): { at: Point2; heading: number; index: number } {
  const { loop, along, total } = route, s = ((distance % total) + total) % total;
  let lo = 0, hi = along.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (along[mid]! <= s) lo = mid; else hi = mid - 1;
  }
  const a = loop[lo]!, b = loop[(lo + 1) % loop.length]!, end = lo + 1 < along.length ? along[lo + 1]! : total;
  const t = end > along[lo]! ? (s - along[lo]!) / (end - along[lo]!) : 0;
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: Math.atan2(b[1] - a[1], b[0] - a[0]), index: lo };
}

/** How far a hull reaches from the point its route runs through: half its length, or its sweep round a turn. */
export const hullReach = (hull: Hull): number => Math.max(hull.length / 2, turnRadius(hull) - hull.beam / 2 - PASS_GAP / 2);
// The open water a hull swings round in at a route's end, from the turn's middle.
const turnRadius = (hull: Hull): number => Math.hypot(hull.beam + PASS_GAP / 2, hull.length / 2) + WALL_GAP;

/** The corners and side middles of a hull's outline at a point and heading, grown by `grow`. */
export function hullOutline(p: Point2, heading: number, hull: Hull, grow = 0): Point2[] {
  const c = Math.cos(heading), s = Math.sin(heading), l = hull.length / 2 + grow, b = hull.beam / 2 + grow, out: Point2[] = [];
  for (const [u, v] of [[l, b], [0, b], [-l, b], [-l, 0], [-l, -b], [0, -b], [l, -b], [l, 0]] as const)
    out.push([p[0] + u * c - v * s, p[1] + u * s + v * c]);
  return out;
}

/** Whether a hull at a point and heading lies on open water, clear of walls and houseboats and under every arch. */
export function hullFits(obstacles: Obstacles, arches: readonly BridgeArch[], p: Point2, heading: number, hull: Hull,
  top: number): boolean {
  return hullOutline(p, heading, hull, WALL_GAP).every(([x, z]) => obstacles.open(x, z) && undersideAt(arches, x, z) >= top);
}

// Half a turn round `c` from `a` to `b`, which lie either side of it, bulging away from `back` (where the boat came
// from), without its two ends.
function arc(c: Point2, a: Point2, b: Point2, from: Point2, back: Point2): Point2[] {
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]), start = Math.atan2(a[1] - c[1], a[0] - c[0]), ahead = unit(sub(from, back));
  let sweep = Math.atan2(b[1] - c[1], b[0] - c[0]) - start;
  while (sweep <= -Math.PI) sweep += 2 * Math.PI;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  const mid = start + sweep / 2;
  if (Math.cos(mid) * ahead[0] + Math.sin(mid) * ahead[1] < 0) sweep -= Math.sign(sweep || 1) * 2 * Math.PI;
  const steps = Math.max(6, Math.ceil(Math.abs(sweep) * r / 0.5)), out: Point2[] = [];
  for (let k = 1; k < steps; k++) out.push([c[0] + Math.cos(start + sweep * k / steps) * r, c[1] + Math.sin(start + sweep * k / steps) * r]);
  return out;
}
