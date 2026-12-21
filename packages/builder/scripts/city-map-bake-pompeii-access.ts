// Amphitheatre II.6.1 footprint/cover alignment, attested access passages and general dangling-step snapping
// for the Pompeii AD 79 map bake.
import { CITY_UNIT, type CityProjection } from "@noopolis/model";
import { WAY_PASSAGE } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { orientRing, subtractPolygon } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import type { MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { nearestOnRing } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { HousePlan, HouseRoom } from "../src/worlds/engines/street/layout/ancient-house-plan.ts";
import { inFootprint, pointInRing, ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import {
  projectLonLatRing, simplifyRing,
  type BakedWay, type P, type PbmpEntity,
} from "./city-map-bake-pompeii-data.ts";
import type { RingEntry } from "./city-map-bake-pompeii-geo.ts";

// Surveyed P-LOD r2-i6-p1-space-5..84 elliptical frame (+u SSE, +v WSW toward Piazzale dell'Anfiteatro).
const AMPH_CX = 231.681;
const AMPH_CZ = -12.928;
const AMPH_UX = 0.49916;
const AMPH_UZ = 0.86651;
const AMPH_VX = -0.86651;
const AMPH_VZ = 0.49916;

const amphFromUv = (uM: number, vM: number): P => [
  AMPH_CX + (uM * AMPH_UX + vM * AMPH_VX) / CITY_UNIT,
  AMPH_CZ + (uM * AMPH_UZ + vM * AMPH_VZ) / CITY_UNIT,
];

const amphToUv = ([x, z]: P): P => {
  const dx = (x - AMPH_CX) * CITY_UNIT, dz = (z - AMPH_CZ) * CITY_UNIT;
  return [dx * AMPH_UX + dz * AMPH_UZ, dx * AMPH_VX + dz * AMPH_VZ];
};

const ptKey = ([x, z]: P): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

function nearestPointOnWay(p: P, pts: readonly P[]): { q: P; seg: number; t: number; distU: number } {
  let best = { q: pts[0]!, seg: 0, t: 0, distU: Infinity };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
    const q: P = [a[0] + dx * t, a[1] + dz * t];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.distU) best = { q, seg: i, t, distU: d };
  }
  return best;
}

function insertJunction(pts: P[], seg: number, t: number, q: P): P {
  const a = pts[seg]!, b = pts[seg + 1]!;
  if (Math.hypot(q[0] - a[0], q[1] - a[1]) < 0.08) return a;
  if (Math.hypot(q[0] - b[0], q[1] - b[1]) < 0.08) return b;
  if (t > 0 && t < 1) pts.splice(seg + 1, 0, q);
  return q;
}

function segmentCrossesBlocker(a: P, b: P, blockers: readonly RingEntry[]): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
  const z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
  const near = blockers.filter((e) => x0 <= e.box[1] && x1 >= e.box[0] && z0 <= e.box[3] && z1 >= e.box[2]);
  if (!near.length) return false;
  const steps = Math.max(2, Math.ceil((len * CITY_UNIT) / 0.8));
  for (let k = 1; k < steps; k++) {
    const p: P = [a[0] + (dx * k) / steps, a[1] + (dz * k) / steps];
    if (near.some((e) => pointInRing(p, e.ring))) return true;
  }
  return false;
}

/** Extracts the surveyed P-LOD Amphitheatre outer ellipse (`r2-i6-p1-space-85`) without the city-wall wedge. */
export function amphitheatreFootprintFromSpaces(spaces: readonly PbmpEntity[], proj: CityProjection): P[] | null {
  const s85 = spaces.find((s) => s.id === "r2-i6-p1-space-85");
  if (!s85) return null;
  const ring = simplifyRing(projectLonLatRing(s85.ring, proj), 0.08);
  return ring.length >= 16 ? ring : null;
}

/** Trims a plaza cover polygon clear of an overlapping monument footprint (e.g. Piazzale outside Amphitheatre). */
export function clipCoverClearOfRing(coverRing: readonly P[], obstacle: readonly P[]): P[] {
  const { pieces } = subtractPolygon(orientRing(coverRing, true), orientRing(obstacle, true));
  const best = pieces.sort((a, b) => ringArea(b) - ringArea(a))[0];
  return best && best.length >= 3 ? simplifyRing(best, 0.04) : [...coverRing];
}

/** Closes the Amphitheatre WSW upper rim walk across the double-stair landings and adds the West narrow passage. */
export function connectAmphitheatreAccess(ways: BakedWay[]): { rimClosed: boolean; westPassageAdded: boolean } {
  let rimClosed = false;
  let westPassageAdded = false;

  // 1. Close upper rim walkway across WSW terrace gap (-9.6, 50.7) -> (36.9, 46.0) where WSW stairs land.
  const rim = ways.find((w) => {
    if (w.kind !== "footway" || w.points.length < 20) return false;
    const s = amphToUv(w.points[0]!), e = amphToUv(w.points.at(-1)!);
    return Math.hypot(s[0] - 36.9, s[1] - 46.0) < 8 && Math.hypot(e[0] + 9.6, e[1] - 50.7) < 8;
  });
  if (rim) {
    rim.points.push(amphFromUv(6.1, 50.5), amphFromUv(13.5, 50.1), amphFromUv(21.0, 49.5), [...rim.points[0]!]);
    rimClosed = true;
  }

  // 2. Add attested West narrow passage (porta Libitinensis, u = 0, v = 56 -> 17.5) joining Piazzale to arena walk.
  const piazzale = ways.find((w) => w.kind === "pedestrian" && w.name === "Piazzale dell'Anfiteatro" && w.points.length >= 5);
  const arena = ways.find((w) => {
    if (w.kind !== "footway" || w.points.length < 2) return false;
    const mid: P = [(w.points[0]![0] + w.points.at(-1)![0]) / 2, (w.points[0]![1] + w.points.at(-1)![1]) / 2];
    return Math.hypot(mid[0] - AMPH_CX, mid[1] - AMPH_CZ) * CITY_UNIT < 8;
  });
  if (piazzale && arena) {
    const outerMouth = amphFromUv(0, 56);
    const innerMouth = amphFromUv(0, 17.5);
    const hitOut = nearestPointOnWay(outerMouth, piazzale.points);
    const hitIn = nearestPointOnWay(innerMouth, arena.points);
    const pOut = insertJunction(piazzale.points, hitOut.seg, hitOut.t, hitOut.q);
    const pIn = insertJunction(arena.points, hitIn.seg, hitIn.t, hitIn.q);
    ways.push({
      kind: "footway", flags: WAY_PASSAGE, layer: 0, widthDm: 20, lanes: 1,
      points: [[...pOut], outerMouth, innerMouth, [...pIn]],
    });
    westPassageAdded = true;
  }
  return { rimClosed, westPassageAdded };
}

/** Snaps dangling `steps` endpoints onto the nearest distinct walkable way within `maxGapM`, sharing exact junctions. */
export function snapDanglingSteps(
  ways: BakedWay[],
  maxGapM = 8.0,
  solidBlockers: readonly RingEntry[] = [],
): number {
  const walkable = new Set(["main", "street", "pedestrian", "footway", "steps"]);
  const maxGapU = maxGapM / CITY_UNIT;

  const buildGraph = (): { vWays: Map<string, Set<number>>; adj: Map<number, Set<number>> } => {
    const vWays = new Map<string, Set<number>>();
    const adj = new Map<number, Set<number>>();
    for (let wi = 0; wi < ways.length; wi++) {
      const w = ways[wi]!;
      if (!walkable.has(w.kind)) continue;
      for (const p of w.points) {
        const k = ptKey(p);
        let set = vWays.get(k);
        if (!set) vWays.set(k, (set = new Set()));
        set.add(wi);
      }
    }
    for (const set of vWays.values()) {
      if (set.size < 2) continue;
      for (const a of set) {
        let nbrs = adj.get(a);
        if (!nbrs) adj.set(a, (nbrs = new Set()));
        for (const b of set) if (b !== a) nbrs.add(b);
      }
    }
    return { vWays, adj };
  };

  let snapped = 0;
  for (let wi = 0; wi < ways.length; wi++) {
    const w = ways[wi]!;
    if (w.kind !== "steps" || w.points.length < 2) continue;
    const bestFor = (atStart: boolean): { targetIdx: number; q: P; seg: number; t: number; distU: number } | null => {
      const { vWays, adj } = buildGraph();
      const ep = atStart ? w.points[0]! : w.points.at(-1)!;
      if ((vWays.get(ptKey(ep))?.size ?? 0) >= 2) return null;
      const otherEp = atStart ? w.points.at(-1)! : w.points[0]!;
      const excluded = new Set<number>([wi]);
      const frontier = [...(vWays.get(ptKey(otherEp)) ?? [])];
      for (const x of frontier) excluded.add(x);
      for (const x of [...frontier]) {
        for (const y of adj.get(x) ?? []) excluded.add(y);
      }
      let best: { targetIdx: number; q: P; seg: number; t: number; distU: number } | null = null;
      for (let ti = 0; ti < ways.length; ti++) {
        if (excluded.has(ti)) continue;
        const tw = ways[ti]!;
        if (!walkable.has(tw.kind) || tw.kind === "steps" || (tw.flags & WAY_PASSAGE) !== 0 || tw.points.length < 2) continue;
        const hit = nearestPointOnWay(ep, tw.points);
        if (hit.distU > maxGapU || (best && hit.distU >= best.distU)) continue;
        if (segmentCrossesBlocker(ep, hit.q, solidBlockers)) continue;
        best = { targetIdx: ti, ...hit };
      }
      return best;
    };
    // Process whichever dangling endpoint sits closest to its target first so two-ended stairs keep true climb direction.
    const candStart = bestFor(true), candEnd = bestFor(false);
    const order = candEnd && (!candStart || candEnd.distU < candStart.distU) ? [false, true] : [true, false];
    for (const atStart of order) {
      const best = bestFor(atStart);
      if (!best) continue;
      const target = ways[best.targetIdx]!;
      const junction = insertJunction(target.points, best.seg, best.t, best.q);
      if (atStart) w.points.unshift([...junction]);
      else w.points.push([...junction]);
      snapped++;
    }
  }
  return snapped;
}

/** Relocates inferred street doors probing into an adjacent building onto an unblocked street edge in the same room component. */
export function relocateBlockedStreetDoors(
  plan: HousePlan,
  b: MapBuilding,
  cx: number,
  cz: number,
  cos: number,
  sin: number,
  visibleBuildings: readonly MapBuilding[],
): void {
  const outerRing = b.rings[0];
  if (!outerRing?.length) return;
  const toWorld = (lx: number, lz: number): P => [cx + (lx * cos + lz * sin) / CITY_UNIT, cz + (lx * sin - lz * cos) / CITY_UNIT];
  const toLocal = (wx: number, wz: number): Point2 => [((wx - cx) * cos + (wz - cz) * sin) * CITY_UNIT, ((wx - cx) * sin - (wz - cz) * cos) * CITY_UNIT];
  const hitsOther = (probe: P): boolean => visibleBuildings.some(
    (o) => o !== b && probe[0] >= o.box[0] && probe[0] <= o.box[1] && probe[1] >= o.box[2] && probe[1] <= o.box[3] && inFootprint(probe, o.rings),
  );
  const doorBlocked = (lx: number, lz: number): boolean => {
    const hit = nearestOnRing(toWorld(lx, lz), outerRing);
    let [nx, nz] = hit.normal;
    if (pointInRing([hit.at[0] + nx * 0.05, hit.at[1] + nz * 0.05], outerRing)) { nx = -nx; nz = -nz; }
    return hitsOther([hit.at[0] + nx * 0.45, hit.at[1] + nz * 0.45]);
  };
  const openPts: P[] = [];
  for (let ei = 0; ei < outerRing.length; ei++) {
    const ea = outerRing[ei]!, eb = outerRing[(ei + 1) % outerRing.length]!, elen = Math.hypot(eb[0] - ea[0], eb[1] - ea[1]);
    if (elen < 0.35) continue;
    let nx = (eb[1] - ea[1]) / elen, nz = -(eb[0] - ea[0]) / elen;
    const mid: P = [(ea[0] + eb[0]) * 0.5, (ea[1] + eb[1]) * 0.5];
    if (pointInRing([mid[0] + nx * 0.05, mid[1] + nz * 0.05], outerRing)) { nx = -nx; nz = -nz; }
    for (const t of [0.25, 0.5, 0.75]) {
      const pt: P = [ea[0] + (eb[0] - ea[0]) * t, ea[1] + (eb[1] - ea[1]) * t];
      if (!hitsOther([pt[0] + nx * 0.45, pt[1] + nz * 0.45])) openPts.push(pt);
    }
  }
  if (!openPts.length) return;
  const compOf = (startId: string): Set<string> => {
    const seen = new Set([startId]), q = [startId];
    while (q.length) {
      const cur = q.pop()!;
      for (const [da, db] of plan.doors) {
        if (da === "street" || db === "street") continue;
        if (da === cur && !seen.has(db)) { seen.add(db); q.push(db); }
        else if (db === cur && !seen.has(da)) { seen.add(da); q.push(da); }
      }
    }
    return seen;
  };
  const findBest = (target: HouseRoom, width: number) => {
    const maxDist = width * 0.5 + 0.14;
    let best: { pt: Point2; dist: number } | undefined;
    for (const wp of openPts) {
      const loc = toLocal(wp[0], wp[1]);
      const near = nearestOnRing(loc, target.ring);
      if (near.distance > maxDist * 2) continue;
      const pt: Point2 = [(loc[0] + near.at[0]) * 0.5, (loc[1] + near.at[1]) * 0.5];
      if (nearestOnRing(pt, plan.plot).distance >= maxDist || nearestOnRing(pt, target.ring).distance >= maxDist) continue;
      if (doorBlocked(pt[0], pt[1])) continue;
      if (!best || near.distance < best.dist) best = { pt, dist: near.distance };
    }
    return best;
  };
  for (let i = plan.doors.length - 1; i >= 0; i--) {
    const d = plan.doors[i]!;
    if (d[0] !== "street" || !doorBlocked(d[2], d[3])) continue;
    const rm = plan.rooms.find((r) => r.id === d[1]);
    if (!rm) continue;
    const best = findBest(rm, d[4]);
    if (best) { d[2] = best.pt[0]; d[3] = best.pt[1]; continue; }
    const sameComp = compOf(rm.id);
    const alt = plan.rooms.filter((r) => sameComp.has(r.id)).map((r) => ({ r, hit: findBest(r, d[4]) }))
      .filter((x) => x.hit).sort((a, c) => a.hit!.dist - c.hit!.dist)[0];
    if (alt?.hit) { d[1] = alt.r.id; d[2] = alt.hit.pt[0]; d[3] = alt.hit.pt[1]; }
  }
}
