// Projects kept real-city walking corridors onto their drawn sidewalks, bridge edges and junction crossings
// so agents and crowds walk on pavements, footways and squares rather than down vehicle carriageways.
// Pure layout geometry (no three.js, no DOM).
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_BRIDGE } from "./city-map-format.ts";
import { DRIVABLE_WAYS, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import {
  chooseChainSideAndOffsets, dist2, mitredPoints, nudgeParallelFootway, ptKey, segNormal, SidewalkObstacles,
} from "./city-map-sidewalk-obstacles.ts";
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
  id: number;
  way: MapWay;
  wayIndex: number;
  surface: string;
  drivable: boolean;
  bridge: boolean;
  half: number;
  kerbs: readonly [boolean, boolean];
  points: Point2[];
  startKey: string;
  endKey: string;
  side: number;
  offset: number;
  shifted: Point2[];
}

interface JunctionArm {
  corridor: CorridorDraft;
  atStart: boolean;
  u: Point2;
  v: Point2;
  segLen: number;
}

function intersectLines(p1: Point2, u1: Point2, p2: Point2, u2: Point2): Point2 | null {
  const det = u1[0] * u2[1] - u1[1] * u2[0];
  if (Math.abs(det) < 0.3) return null;
  const rx = p2[0] - p1[0], rz = p2[1] - p1[1];
  const t = (rx * u2[1] - rz * u2[0]) / det;
  return [p1[0] + u1[0] * t, p1[1] + u1[1] * t];
}

function armVectors(d: CorridorDraft, atStart: boolean): { u: Point2; n: Point2; segLen: number } {
  const a = atStart ? d.points[0]! : d.points.at(-1)!;
  const b = atStart ? d.points[1]! : d.points.at(-2)!;
  const segLen = dist2(a, b) || 1;
  const u: Point2 = [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen];
  const n = atStart ? segNormal(a, b) : segNormal(b, a);
  return { u, n, segLen };
}

function resolveJunction(
  at: Point2,
  arms: readonly JunctionArm[],
  obstacles: SidewalkObstacles,
): { endpoints: Point2[]; crossings: [Point2, Point2][] } {
  if (arms.length === 1) {
    const a = arms[0]!;
    return { endpoints: [[at[0] + a.v[0], at[1] + a.v[1]]], crossings: [] };
  }
  if (arms.every((a) => Math.hypot(a.v[0], a.v[1]) < 1e-4)) {
    return { endpoints: arms.map(() => [at[0], at[1]]), crossings: [] };
  }

  // Degree-2 continuation (e.g. OSM way split at a width/tag change) on the same side: merge smoothly, no crossing.
  if (arms.length === 2) {
    const a = arms[0]!, b = arms[1]!;
    const vDot = a.v[0] * b.v[0] + a.v[1] * b.v[1];
    const uDot = a.u[0] * b.u[0] + a.u[1] * b.u[1];
    if (uDot < -0.5 && vDot > 0) {
      const lenA = Math.hypot(a.v[0], a.v[1]), lenB = Math.hypot(b.v[0], b.v[1]);
      const pick = lenA >= lenB ? a.v : b.v;
      const p: Point2 = [at[0] + pick[0], at[1] + pick[1]];
      return { endpoints: [p, p], crossings: [] };
    }
  }

  // Group arms into continuing axes that share the same physical sidewalk side.
  const axes: { u: Point2; v: Point2; members: number[] }[] = [];
  let lineConflict = false;
  for (let i = 0; i < arms.length; i++) {
    const arm = arms[i]!;
    let matched = false;
    for (const axis of axes) {
      const cross = Math.abs(axis.u[0] * arm.u[1] - axis.u[1] * arm.u[0]);
      const uDot = axis.u[0] * arm.u[0] + axis.u[1] * arm.u[1];
      if (cross < 0.52 && uDot < -0.5) {
        const vDot = axis.v[0] * arm.v[0] + axis.v[1] * arm.v[1];
        const vMagA = Math.hypot(axis.v[0], axis.v[1]), vMagB = Math.hypot(arm.v[0], arm.v[1]);
        const sameSide = (vMagA < 1e-4 && vMagB < 1e-4) || (vDot > 0 && Math.abs(vMagA - vMagB) < 0.9);
        if (sameSide) {
          axis.members.push(i);
          if (vMagB > vMagA) axis.v = arm.v;
          matched = true;
          break;
        }
        lineConflict = true;
      }
    }
    if (!matched) axes.push({ u: arm.u, v: arm.v, members: [i] });
  }

  if (!lineConflict && axes.length === 1) {
    let bestV = arms[0]!.v, bestLen = Math.hypot(bestV[0], bestV[1]);
    for (const arm of arms) {
      const l = Math.hypot(arm.v[0], arm.v[1]);
      if (l > bestLen) { bestLen = l; bestV = arm.v; }
    }
    const p: Point2 = [at[0] + bestV[0], at[1] + bestV[1]];
    return { endpoints: arms.map(() => p), crossings: [] };
  }

  // Clean 2-axis intersection (T, L, 4-way, or road + footway): intersect the two sidewalk lines into one corner node.
  if (!lineConflict && axes.length === 2) {
    const a0 = axes[0]!, a1 = axes[1]!;
    const p0: Point2 = [at[0] + a0.v[0], at[1] + a0.v[1]];
    const p1: Point2 = [at[0] + a1.v[0], at[1] + a1.v[1]];
    const corner = intersectLines(p0, a0.u, p1, a1.u);
    if (corner) {
      const maxV = Math.max(...arms.map((a) => Math.hypot(a.v[0], a.v[1])));
      const reach = dist2(corner, at);
      const overshoots = arms.some((arm) => {
        const proj = (corner[0] - at[0]) * arm.u[0] + (corner[1] - at[1]) * arm.u[1];
        return proj > arm.segLen * 0.72;
      });
      if (reach <= maxV * 2.5 + 1.5 && !overshoots && !obstacles.inBuilding(corner[0], corner[1]) && !obstacles.inWater(corner[0], corner[1])) {
        return { endpoints: arms.map(() => corner), crossings: [] };
      }
    }
  }

  // General fallback: keep each arm on its sidewalk up to C_r = J + v_r, cluster nearby C_r, and link with MST crossings.
  const clusters: { sumX: number; sumZ: number; count: number; arms: number[] }[] = [];
  for (let i = 0; i < arms.length; i++) {
    const cx = at[0] + arms[i]!.v[0], cz = at[1] + arms[i]!.v[1];
    let hit = clusters.find((c) => Math.hypot(c.sumX / c.count - cx, c.sumZ / c.count - cz) < 0.5);
    if (!hit) {
      hit = { sumX: 0, sumZ: 0, count: 0, arms: [] };
      clusters.push(hit);
    }
    hit.sumX += cx; hit.sumZ += cz; hit.count++; hit.arms.push(i);
  }
  const nodes: Point2[] = clusters.map((c) => [c.sumX / c.count, c.sumZ / c.count]);
  const endpoints: Point2[] = new Array(arms.length);
  for (let ci = 0; ci < clusters.length; ci++) {
    for (const armIdx of clusters[ci]!.arms) endpoints[armIdx] = nodes[ci]!;
  }
  const crossings: [Point2, Point2][] = [];
  if (nodes.length > 1) {
    const inTree = new Uint8Array(nodes.length);
    inTree[0] = 1;
    for (let step = 1; step < nodes.length; step++) {
      let bestU = 0, bestV = 0, bestD = Infinity;
      for (let u = 0; u < nodes.length; u++) {
        if (!inTree[u]) continue;
        for (let v = 0; v < nodes.length; v++) {
          if (inTree[v]) continue;
          const d = dist2(nodes[u]!, nodes[v]!);
          if (d < bestD) { bestD = d; bestU = u; bestV = v; }
        }
      }
      inTree[bestV] = 1;
      crossings.push([nodes[bestU]!, nodes[bestV]!]);
    }
  }
  return { endpoints, crossings };
}

/** Projects kept centreline walk runs onto sidewalks, keeping footways and pedestrian streets centred. */
export function buildSidewalkNetwork(
  runs: readonly KeptWalkRun[],
  allWays: readonly MapWay[],
  pins: readonly PinTarget[],
  map?: CityMap,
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

  // 2. Index door/stop target directions by centreline curb key.
  const pinTargets = new Map<string, Point2[]>();
  for (const pin of pins) {
    const k = ptKey(pin.curb);
    const list = pinTargets.get(k);
    if (list) list.push(pin.toward); else pinTargets.set(k, [pin.toward]);
  }

  // 3. Split runs into junction-to-junction corridors, deduplicating shared undirected segments.
  const obstacles = new SidewalkObstacles(allWays, map);
  const usedSegs = new Set<string>();
  const drafts: CorridorDraft[] = [];
  for (const run of runs) {
    const drivable = DRIVABLE_WAYS.has(run.way.kind);
    const bridge = !!(run.way.flags & WAY_BRIDGE);
    const half = wayHalfWidth(run.way);
    const kerbs = waySidewalkKerbs(run.way);
    let seg: Point2[] = [];
    const flush = (): void => {
      if (seg.length > 1) {
        drafts.push({
          id: drafts.length, way: run.way, wayIndex: run.wayIndex, surface: run.surface,
          drivable, bridge, half, kerbs, points: seg,
          startKey: ptKey(seg[0]!), endKey: ptKey(seg.at(-1)!),
          side: 0, offset: 0, shifted: [],
        });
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

  // 4. Chain collinear drivable corridors that meet at degree-2 way splits so one street never switches sides mid-block.
  const byNode = new Map<string, { draft: CorridorDraft; atStart: boolean }[]>();
  for (const d of drafts) {
    for (const [k, atStart] of [[d.startKey, true], [d.endKey, false]] as const) {
      const list = byNode.get(k);
      if (list) list.push({ draft: d, atStart }); else byNode.set(k, [{ draft: d, atStart }]);
    }
  }
  const chained = new Uint8Array(drafts.length);
  for (const startDraft of drafts) {
    if (!startDraft.drivable || chained[startDraft.id]) continue;
    const chain: { corridor: CorridorDraft; sign: number }[] = [{ corridor: startDraft, sign: 1 }];
    chained[startDraft.id] = 1;
    const queue = [0];
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = chain[queue[qi]!]!;
      for (const atStart of [true, false]) {
        const jKey = atStart ? cur.corridor.startKey : cur.corridor.endKey;
        const inc = byNode.get(jKey);
        if (!inc || inc.length !== 2) continue;
        const other = inc[0]!.draft === cur.corridor ? inc[1]! : inc[0]!;
        if (!other.draft.drivable || chained[other.draft.id]) continue;
        const vA = armVectors(cur.corridor, atStart), vB = armVectors(other.draft, other.atStart);
        if (vA.u[0] * vB.u[0] + vA.u[1] * vB.u[1] > -0.5) continue;
        // Sign flip when both corridors point into or out of the shared vertex (opposite digitizing directions).
        const sameNorm = vA.n[0] * vB.n[0] + vA.n[1] * vB.n[1] >= 0 ? 1 : -1;
        chained[other.draft.id] = 1;
        queue.push(chain.length);
        chain.push({ corridor: other.draft, sign: cur.sign * sameNorm });
      }
    }
    const chosen = chooseChainSideAndOffsets(chain, obstacles, pinTargets);
    for (let i = 0; i < chain.length; i++) {
      chain[i]!.corridor.side = chosen[i]!.side;
      chain[i]!.corridor.offset = chosen[i]!.offset;
    }
  }

  // 5. Compute mitred interior vertices and collect junction arms.
  const junctionArms = new Map<string, JunctionArm[]>();
  const addArm = (jKey: string, arm: JunctionArm): void => {
    const list = junctionArms.get(jKey);
    if (list) list.push(arm); else junctionArms.set(jKey, [arm]);
  };
  for (const d of drafts) {
    const startVec = armVectors(d, true), endVec = armVectors(d, false);
    let startV: Point2 = [startVec.n[0] * d.side * d.offset, startVec.n[1] * d.side * d.offset];
    let endV: Point2 = [endVec.n[0] * d.side * d.offset, endVec.n[1] * d.side * d.offset];
    if (d.drivable) {
      d.shifted = mitredPoints(d.points, d.side * d.offset);
      for (let i = 1; i + 1 < d.shifted.length; i++) {
        const q = d.shifted[i]!, orig = d.points[i]!;
        if (!obstacles.inBuilding(q[0], q[1]) && !obstacles.inWater(q[0], q[1])) continue;
        const dx = q[0] - orig[0], dz = q[1] - orig[1], cur = Math.hypot(dx, dz) || 1;
        const minOff = d.half + 0.06;
        for (const frac of [0.75, 0.55, 0.35]) {
          const nextOff = Math.max(minOff, cur * frac);
          const cx = orig[0] + (dx / cur) * nextOff, cz = orig[1] + (dz / cur) * nextOff;
          if (!obstacles.inBuilding(cx, cz) && !obstacles.inWater(cx, cz)) {
            d.shifted[i] = [cx, cz];
            break;
          }
        }
      }
    } else if (d.way.kind === "footway") {
      const nudged = nudgeParallelFootway(d.points, obstacles);
      d.shifted = nudged.shifted;
      startV = nudged.startV;
      endV = nudged.endV;
    } else {
      d.shifted = d.points.map((p) => [p[0], p[1]]);
    }
    addArm(d.startKey, { corridor: d, atStart: true, u: startVec.u, segLen: startVec.segLen, v: startV });
    addArm(d.endKey, { corridor: d, atStart: false, u: endVec.u, segLen: endVec.segLen, v: endV });
  }

  // 6. Resolve every junction and map centreline pin keys to shifted sidewalk nodes.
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
  for (const [jKey, arms] of junctionArms) {
    const at = coordByKey.get(jKey)!;
    const resolved = resolveJunction(at, arms, obstacles);
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i]!, ep = resolved.endpoints[i]!;
      if (arm.atStart) arm.corridor.shifted[0] = ep;
      else arm.corridor.shifted[arm.corridor.shifted.length - 1] = ep;
      recordPin(jKey, ep);
    }
    crossings.push(...resolved.crossings);
  }

  const corridors: SidewalkCorridor[] = drafts.map((d) => ({
    way: d.way,
    surface: d.surface,
    points: d.shifted,
    halfWidth: d.surface === "pavement" ? 0.85 : d.surface === "sidewalk" ? 0.34 : 0.32,
  }));

  const resolvePin = (curb: Point2, toward: Point2): Point2 => {
    const candidates = shiftedByKey.get(ptKey(curb));
    if (!candidates?.length) return curb;
    if (candidates.length === 1) return candidates[0]!;
    let best = candidates[0]!, bestD = dist2(best, toward);
    for (let i = 1; i < candidates.length; i++) {
      const d = dist2(candidates[i]!, toward);
      if (d < bestD) { bestD = d; best = candidates[i]!; }
    }
    return best;
  };

  return { corridors, crossings, resolvePin };
}
