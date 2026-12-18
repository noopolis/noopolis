// Projects kept real-city walking corridors onto both drawn sidewalks, bridge edges, shared lanes,
// junction crossings and real OSM crossings so walkers use both sides and doors pin to their own side.
// Pure layout geometry (no three.js, no DOM).
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { DRIVABLE_WAYS, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import { indexCrossingPoints, insertCrossingPoints, mergeContinuationCorridors, simplifySafe } from "./city-map-sidewalk-crossings.ts";
import { resolveJunction, type JunctionArm } from "./city-map-sidewalk-junctions.ts";
import {
  bendFootwayOffRoads, bridgeOffset, dist2, evaluateCorridorSide, isSharedStreet, mitredPoints, nudgeParallelFootway,
  ptKey, segNormal, SidewalkObstacles,
} from "./city-map-sidewalk-obstacles.ts";
import { clearOfOtherCarriageway, liftOffCarriageway } from "./city-map-kerb-steps.ts";
import { shiftNetworkOffRails } from "./city-map-rail-walk.ts";
import type { Point2 } from "./street-path-types.ts";

export interface KeptWalkRun {
  way: MapWay;
  wayIndex: number;
  surface: string;
  points: Point2[];
}

export interface PinTarget {
  curb: Point2;
  toward: Point2;
}

export interface SidewalkCorridor {
  way: MapWay;
  surface: string;
  points: Point2[];
  halfWidth: number;
}

export interface SidewalkResult {
  corridors: SidewalkCorridor[];
  crossings: [Point2, Point2][];
  resolvePin: (curb: Point2, toward: Point2) => Point2;
}

interface CorridorDraft {
  way: MapWay;
  wayIndex: number;
  surface: string;
  drivable: boolean;
  bridge: boolean;
  half: number;
  points: Point2[];
  startKey: string;
  endKey: string;
  side: number;
  offset: number;
  shifted: Point2[];
  protectedIdx: Set<number>;
}

interface CrossingLink {
  posDraft: CorridorDraft;
  negDraft: CorridorDraft;
  vertexIndex: number;
}

function pinSidesOnSegment(points: readonly Point2[], pinTargets: ReadonlyMap<string, Point2[]>): [boolean, boolean] {
  let pos = false, neg = false;
  for (let i = 0; i < points.length; i++) {
    const targets = pinTargets.get(ptKey(points[i]!));
    if (!targets) continue;
    const refA = i > 0 ? points[i - 1]! : points[i]!;
    const refB = i + 1 < points.length ? points[i + 1]! : points[i]!;
    if (dist2(refA, refB) < 1e-4) continue;
    const [nx, nz] = segNormal(refA, refB);
    for (const t of targets) {
      const dot = (t[0] - points[i]![0]) * nx + (t[1] - points[i]![1]) * nz;
      if (dot > 0.1) pos = true;
      else if (dot < -0.1) neg = true;
    }
  }
  return [pos, neg];
}

function armVectors(points: readonly Point2[], atStart: boolean): { u: Point2; n: Point2; segLen: number } {
  const a = atStart ? points[0]! : points.at(-1)!;
  const b = atStart ? points[1]! : points.at(-2)!;
  const segLen = dist2(a, b) || 1;
  const u: Point2 = [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen];
  const n = atStart ? segNormal(a, b) : segNormal(b, a);
  return { u, n, segLen };
}

function corridorHalfWidth(surface: string, wayHalf: number): number {
  if (surface === "pavement") return 0.85;
  if (surface === "shared-street") return Math.min(0.45, Math.max(0.24, wayHalf * 0.6));
  if (surface === "sidewalk") return 0.34;
  return 0.32;
}

// A pruned side street still provides a legal place to cross its through-road.
function mappedJunctions(ways: readonly MapWay[], kept: ReadonlyMap<string, Point2>): Set<string> {
  const neighbours = new Map<string, Set<string>>();
  for (const way of ways) {
    if (way.flags & WAY_TUNNEL) continue;
    const keys = way.points.map(ptKey);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;
      if (!kept.has(key)) continue;
      let seen = neighbours.get(key);
      if (!seen) neighbours.set(key, (seen = new Set()));
      if (i > 0) seen.add(keys[i - 1]!);
      if (i + 1 < keys.length) seen.add(keys[i + 1]!);
    }
  }
  return new Set([...neighbours].filter(([, seen]) => seen.size >= 3).map(([key]) => key));
}

/** Projects kept centreline walk runs onto both drawn sidewalks, shared streets, and explicit crossings. */
export function buildSidewalkNetwork(
  runs: readonly KeptWalkRun[],
  allWays: readonly MapWay[],
  pins: readonly PinTarget[],
  map?: CityMap,
  obstacles = new SidewalkObstacles(allWays, map),
): SidewalkResult {
  // 1. Count undirected centreline vertex degrees and track where distinct runs meet.
  const adj = new Map<string, Set<string>>();
  const runTouches = new Map<string, number>();
  const coordByKey = new Map<string, Point2>();
  const touch = (a: Point2, b: Point2): void => {
    const ka = ptKey(a), kb = ptKey(b);
    if (ka === kb) return;
    coordByKey.set(ka, a); coordByKey.set(kb, b);
    let sa = adj.get(ka); if (!sa) adj.set(ka, (sa = new Set())); sa.add(kb);
    let sb = adj.get(kb); if (!sb) adj.set(kb, (sb = new Set())); sb.add(ka);
  };
  for (const run of runs) {
    const seen = new Set<string>();
    for (let i = 0; i < run.points.length; i++) {
      const p = run.points[i]!, k = ptKey(p);
      coordByKey.set(k, p);
      if (!seen.has(k)) { seen.add(k); runTouches.set(k, (runTouches.get(k) ?? 0) + 1); }
      if (i > 0) touch(run.points[i - 1]!, p);
    }
  }
  const isJunction = (k: string): boolean => (adj.get(k)?.size ?? 0) !== 2 || (runTouches.get(k) ?? 0) > 1;

  // 2. Index door/stop target directions by centreline curb key and OSM crossing nodes.
  const pinTargets = new Map<string, Point2[]>();
  for (const pin of pins) {
    const k = ptKey(pin.curb);
    const list = pinTargets.get(k);
    if (list) list.push(pin.toward); else pinTargets.set(k, [pin.toward]);
  }
  const junctions = mappedJunctions(allWays, coordByKey);
  const junctionCrossings: Point2[] = [];
  for (const [k, nbrs] of adj) if (nbrs.size >= 3) junctionCrossings.push(coordByKey.get(k)!);
  const midBlockJunctions = [...junctions].filter(k => !isJunction(k)).map(k => coordByKey.get(k)!);
  const crossingGrid = indexCrossingPoints(map, midBlockJunctions);
  const markedCrossings = new Set(map?.furniture.filter(item => item.kind === "crossing").map(item => ptKey(item.at)));
  const canCrossHere = (key: string, point: Point2): boolean =>
    markedCrossings.has(key) || (junctions.has(key) && !junctionCrossings.some(existing => dist2(point, existing) < 22));
  const emittedCrossings: Point2[] = [];

  // 3. Split runs into junction-to-junction corridors, emitting both sidewalks where both are drawn.
  const usedSegs = new Set<string>();
  const drafts: CorridorDraft[] = [];
  const markedLinks: CrossingLink[] = [];

  const pushDraft = (
    way: MapWay, wayIndex: number, surface: string, drivable: boolean, bridge: boolean,
    half: number, points: Point2[], side: number, offset: number, crossingIndices: readonly number[],
  ): CorridorDraft => {
    const protectedIdx = new Set<number>([0, points.length - 1, ...crossingIndices]);
    for (let i = 1; i + 1 < points.length; i++) {
      if (pinTargets.has(ptKey(points[i]!))) protectedIdx.add(i);
    }
    const draft: CorridorDraft = {
      way, wayIndex, surface, drivable, bridge, half, points,
      startKey: ptKey(points[0]!), endKey: ptKey(points.at(-1)!),
      side, offset, shifted: [], protectedIdx,
    };
    drafts.push(draft);
    return draft;
  };

  for (const run of runs) {
    const drivable = DRIVABLE_WAYS.has(run.way.kind);
    const bridge = !!(run.way.flags & WAY_BRIDGE);
    const half = wayHalfWidth(run.way);
    const kerbs = waySidewalkKerbs(run.way);
    let seg: Point2[] = [];

    const flush = (): void => {
      if (seg.length <= 1) { seg = []; return; }
      if (!drivable) {
        pushDraft(run.way, run.wayIndex, run.surface, false, bridge, half, seg, 0, 0, []);
        seg = [];
        return;
      }
      const scoreable = { way: run.way, bridge, half, kerbs, points: seg };
      const pos = evaluateCorridorSide(scoreable, 1, obstacles);
      const neg = evaluateCorridorSide(scoreable, -1, obstacles);

      if (isSharedStreet(scoreable, pos, neg)) {
        pushDraft(run.way, run.wayIndex, "shared-street", true, false, half, seg, 0, 0, []);
        seg = [];
        return;
      }

      if (bridge) {
        if (run.way.kind === "main" || run.way.kind === "street") {
          const off = bridgeOffset(run.way, half);
          pushDraft(run.way, run.wayIndex, run.surface, true, true, half, seg, 1, off, []);
          pushDraft(run.way, run.wayIndex, run.surface, true, true, half, seg, -1, off, []);
        } else {
          pushDraft(run.way, run.wayIndex, run.surface, true, true, half, seg, 0, 0, []);
        }
        seg = [];
        return;
      }

      const [hasPinPos, hasPinNeg] = pinSidesOnSegment(seg, pinTargets);
      const shortApproach = seg.length === 2 && dist2(seg[0]!, seg[1]!) < half + 2;
      const usable = (evaluation: typeof pos, hasPin: boolean): boolean =>
        evaluation.clear || (!evaluation.waterBlocked && (
          (!evaluation.otherRoadBlocked && hasPin) || (shortApproach && !evaluation.buildingBlocked)
        ));
      let emitPos = kerbs[0] ? usable(pos, hasPinPos) : hasPinPos && pos.clear;
      let emitNeg = kerbs[1] ? usable(neg, hasPinNeg) : hasPinNeg && neg.clear;
      if (!emitPos && !emitNeg) {
        // Fallback: keep at least the cleaner drawn kerb side so connectivity never breaks.
        if (kerbs[0] && (!kerbs[1] || pos.score <= neg.score)) emitPos = true;
        else if (kerbs[1]) emitNeg = true;
        else { pushDraft(run.way, run.wayIndex, "shared-street", true, false, half, seg, 0, 0, []); seg = []; return; }
      }

      if (emitPos && emitNeg) {
        const split = insertCrossingPoints(seg, half, crossingGrid, emittedCrossings, junctionCrossings);
        const posDraft = pushDraft(run.way, run.wayIndex, run.surface, true, false, half, split.points, 1, pos.offset, split.crossingIndices);
        const negDraft = pushDraft(run.way, run.wayIndex, run.surface, true, false, half, split.points, -1, neg.offset, split.crossingIndices);
        for (const vertexIndex of split.crossingIndices) {
          markedLinks.push({ posDraft, negDraft, vertexIndex });
        }
      } else if (emitPos) {
        pushDraft(run.way, run.wayIndex, run.surface, true, false, half, seg, 1, pos.offset, []);
      } else {
        pushDraft(run.way, run.wayIndex, run.surface, true, false, half, seg, -1, neg.offset, []);
      }
      seg = [];
    };

    for (let i = 1; i < run.points.length; i++) {
      const a = run.points[i - 1]!, b = run.points[i]!;
      const ka = ptKey(a), kb = ptKey(b);
      if (ka === kb) continue;
      const eKey = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      if (usedSegs.has(eKey)) { flush(); continue; }
      usedSegs.add(eKey);
      if (!seg.length) seg.push(a);
      seg.push(b);
      if (isJunction(kb)) flush();
    }
    flush();
  }

  // 4. Compute mitred interior vertices and collect junction arms.
  const junctionArms = new Map<string, { draft: CorridorDraft; atStart: boolean; arm: JunctionArm }[]>();
  const addArm = (jKey: string, entry: { draft: CorridorDraft; atStart: boolean; arm: JunctionArm }): void => {
    const list = junctionArms.get(jKey);
    if (list) list.push(entry); else junctionArms.set(jKey, [entry]);
  };
  for (const d of drafts) {
    const startVec = armVectors(d.points, true), endVec = armVectors(d.points, false);
    let startV: Point2 = [startVec.n[0] * d.side * d.offset, startVec.n[1] * d.side * d.offset];
    let endV: Point2 = [endVec.n[0] * d.side * d.offset, endVec.n[1] * d.side * d.offset];
    if (d.drivable && d.side !== 0) {
      d.shifted = mitredPoints(d.points, d.side * d.offset);
      for (let i = 1; i + 1 < d.shifted.length; i++) {
        const q = d.shifted[i]!, orig = d.points[i]!;
        if (!obstacles.inBuilding(q[0], q[1]) && !obstacles.inWater(q[0], q[1]) && !obstacles.inOtherRoad(q[0], q[1], d.wayIndex)) continue;
        const dx = q[0] - orig[0], dz = q[1] - orig[1], cur = Math.hypot(dx, dz) || 1;
        const minOff = d.half + (map?.hasTerrain ? 0.14 : 0.22);
        for (const frac of map?.hasTerrain ? [0.85, 0.72, 0.6, 0.45, 0.3] : [0.85, 0.72, 0.6]) {
          const nextOff = Math.max(minOff, cur * frac);
          const cx = orig[0] + (dx / cur) * nextOff, cz = orig[1] + (dz / cur) * nextOff;
          if (!obstacles.inBuilding(cx, cz) && !obstacles.inWater(cx, cz) && !obstacles.inOtherRoad(cx, cz, d.wayIndex)) {
            d.shifted[i] = [cx, cz];
            break;
          }
        }
      }
    } else if (!d.drivable && d.way.kind === "footway") {
      const nudged = nudgeParallelFootway(d.points, obstacles);
      d.shifted = nudged.shifted;
      if (nudged.sharedStreet) d.surface = "shared-street";
      startV = nudged.startV;
      endV = nudged.endV;
    } else {
      d.shifted = d.points.map((p) => [p[0], p[1]]);
    }
    if (d.drivable && d.side !== 0) {
      for (let i = 0; i < d.shifted.length; i++) {
        d.shifted[i] = clearOfOtherCarriageway(d.shifted[i]!, d.points[Math.min(i, d.points.length - 1)]!, d.half, d.wayIndex, obstacles);
      }
    }
    const roadHalf = d.drivable && d.surface !== "shared-street" ? d.half : 0;
    addArm(d.startKey, { draft: d, atStart: true, arm: { u: startVec.u, v: startV, segLen: startVec.segLen, roadHalf } });
    addArm(d.endKey, { draft: d, atStart: false, arm: { u: endVec.u, v: endV, segLen: endVec.segLen, roadHalf } });
  }

  // 5. Resolve every junction, add OSM crossings, and index shifted pin candidates.
  const shiftedByKey = new Map<string, Point2[]>();
  const recordPin = (origKey: string, shiftedPt: Point2): void => {
    const list = shiftedByKey.get(origKey);
    if (!list) shiftedByKey.set(origKey, [shiftedPt]);
    else if (!list.some((p) => dist2(p, shiftedPt) < 1e-4)) list.push(shiftedPt);
  };
  for (const d of drafts) {
    for (let i = 1; i + 1 < d.points.length; i++) recordPin(ptKey(d.points[i]!), d.shifted[i]!);
  }
  const crossings: [Point2, Point2][] = [];
  for (const [jKey, entries] of junctionArms) {
    const at = coordByKey.get(jKey)!;
    const resolved = resolveJunction(at, entries.map((e) => e.arm), obstacles, canCrossHere(jKey, at));
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!, ep = resolved.endpoints[i]!;
      if (entry.atStart) entry.draft.shifted[0] = ep;
      else entry.draft.shifted[entry.draft.shifted.length - 1] = ep;
      recordPin(jKey, ep);
    }
    crossings.push(...resolved.crossings);
  }
  for (const link of markedLinks) {
    const a = link.posDraft.shifted[link.vertexIndex]!, b = link.negDraft.shifted[link.vertexIndex]!;
    if (dist2(a, b) > 0.25) crossings.push([a, b]);
  }

  const rawCorridors: SidewalkCorridor[] = drafts.map((d) => {
    const points = simplifySafe(d.shifted, d.protectedIdx, obstacles, d.surface !== "shared-street", 0.35);
    // A footway's vertices stand clear of the road, but a chord between them can still cut along it.
    const footway = !d.drivable && d.way.kind === "footway" && d.surface !== "shared-street";
    return { way: d.way, surface: d.surface, points: footway ? bendFootwayOffRoads(points, obstacles) : points, halfWidth: corridorHalfWidth(d.surface, d.half) };
  });
  const merged = mergeContinuationCorridors(rawCorridors, crossings, shiftedByKey, pinTargets, obstacles);
  const moved = shiftNetworkOffRails(merged.corridors, merged.crossings, obstacles);
  for (const corridor of merged.corridors) {
    if (corridor.surface === "crossing") continue;
    corridor.points = liftOffCarriageway(corridor.points, obstacles, corridor.surface === "sidewalk" ? 2 : 1);
  }

  const resolvePin = (curb: Point2, toward: Point2): Point2 => {
    const candidates = shiftedByKey.get(ptKey(curb));
    if (!candidates?.length) return curb;
    if (candidates.length === 1) return moved.get(ptKey(candidates[0]!)) ?? candidates[0]!;
    let best = candidates[0]!, bestD = dist2(best, toward);
    for (let i = 1; i < candidates.length; i++) {
      const d = dist2(candidates[i]!, toward);
      if (d < bestD) { bestD = d; best = candidates[i]!; }
    }
    return moved.get(ptKey(best)) ?? best;
  };

  return { corridors: merged.corridors, crossings: merged.crossings, resolvePin };
}
