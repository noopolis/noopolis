// Cyclic spoke-and-wedge junction resolution for two-sided real-city sidewalks and footpaths.
// Snaps adjacent sidewalks around corners without dragging incoming arms across carriageways,
// and emits explicit crossing edges at multi-way junctions. Pure layout geometry (no three.js, no DOM).
import { dist2, type SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import type { Point2 } from "./street-path-types.ts";

export interface JunctionArm {
  u: Point2;
  v: Point2;
  segLen: number;
  roadHalf: number;
}

interface Spoke {
  u: Point2;
  angle: number;
  roadHalf: number;
  plusArms: number[];
  minusArms: number[];
  centerArms: number[];
}

function intersectLines(p1: Point2, u1: Point2, p2: Point2, u2: Point2): Point2 | null {
  const det = u1[0] * u2[1] - u1[1] * u2[0];
  if (Math.abs(det) < 0.25) return null;
  const rx = p2[0] - p1[0], rz = p2[1] - p1[1];
  const t = (rx * u2[1] - rz * u2[0]) / det;
  return [p1[0] + u1[0] * t, p1[1] + u1[1] * t];
}

function maxOffsetVector(arms: readonly JunctionArm[], indices: readonly number[]): Point2 {
  let best = arms[indices[0]!]!.v;
  let bestLen = Math.hypot(best[0], best[1]);
  for (let i = 1; i < indices.length; i++) {
    const v = arms[indices[i]!]!.v;
    const len = Math.hypot(v[0], v[1]);
    if (len > bestLen) { bestLen = len; best = v; }
  }
  return best;
}

function minSegLen(arms: readonly JunctionArm[], indices: readonly number[]): number {
  let min = Infinity;
  for (const idx of indices) {
    const l = arms[idx]!.segLen;
    if (l < min) min = l;
  }
  return min;
}

function inSpokeCarriageway(p: Point2, at: Point2, spokes: readonly Spoke[], skipIdx = -1): boolean {
  const dx = p[0] - at[0], dz = p[1] - at[1];
  for (let i = 0; i < spokes.length; i++) {
    if (i === skipIdx) continue;
    const s = spokes[i]!;
    if (s.roadHalf <= 0) continue;
    const along = dx * s.u[0] + dz * s.u[1];
    if (along < -s.roadHalf * 0.5) continue;
    const perp = Math.abs(dx * -s.u[1] + dz * s.u[0]);
    if (perp < s.roadHalf - 0.04) return true;
  }
  return false;
}

function buildSpokes(arms: readonly JunctionArm[]): Spoke[] {
  const groups: { sumUx: number; sumUz: number; roadHalf: number; indices: number[] }[] = [];
  for (let i = 0; i < arms.length; i++) {
    const arm = arms[i]!;
    let matched = false;
    for (const g of groups) {
      const gl = Math.hypot(g.sumUx, g.sumUz) || 1;
      const dot = (g.sumUx / gl) * arm.u[0] + (g.sumUz / gl) * arm.u[1];
      if (dot > 0.96) {
        g.sumUx += arm.u[0]; g.sumUz += arm.u[1];
        if (arm.roadHalf > g.roadHalf) g.roadHalf = arm.roadHalf;
        g.indices.push(i);
        matched = true;
        break;
      }
    }
    if (!matched) groups.push({ sumUx: arm.u[0], sumUz: arm.u[1], roadHalf: arm.roadHalf, indices: [i] });
  }
  const spokes: Spoke[] = groups.map((g) => {
    const gl = Math.hypot(g.sumUx, g.sumUz) || 1;
    const u: Point2 = [g.sumUx / gl, g.sumUz / gl];
    const plusArms: number[] = [], minusArms: number[] = [], centerArms: number[] = [];
    for (const idx of g.indices) {
      const v = arms[idx]!.v;
      if (Math.hypot(v[0], v[1]) < 1e-4) centerArms.push(idx);
      else if (u[0] * v[1] - u[1] * v[0] >= 0) plusArms.push(idx);
      else minusArms.push(idx);
    }
    return { u, angle: Math.atan2(u[1], u[0]), roadHalf: g.roadHalf, plusArms, minusArms, centerArms };
  });
  spokes.sort((a, b) => a.angle - b.angle);
  return spokes;
}

/** Resolves all incident sidewalk and footpath arms at one centreline junction vertex. */
export function resolveJunction(
  at: Point2,
  arms: readonly JunctionArm[],
  obstacles: SidewalkObstacles,
  mappedJunction = false,
): { endpoints: Point2[]; crossings: [Point2, Point2][] } {
  if (arms.length === 1) {
    const a = arms[0]!;
    return { endpoints: [[at[0] + a.v[0], at[1] + a.v[1]]], crossings: [] };
  }
  if (arms.every((a) => Math.hypot(a.v[0], a.v[1]) < 1e-4)) {
    return { endpoints: arms.map(() => [at[0], at[1]]), crossings: [] };
  }

  const spokes = buildSpokes(arms);
  const M = spokes.length;

  // Dead-end of a kept run (1 spoke, 1 or 2 sidewalks): terminate cleanly with no mid-block crossing.
  if (M === 1) {
    const endpoints = arms.map((a): Point2 => [at[0] + a.v[0], at[1] + a.v[1]]);
    const [a, b] = [spokes[0]!.plusArms[0], spokes[0]!.minusArms[0]];
    const crossings: [Point2, Point2][] = mappedJunction && a !== undefined && b !== undefined
      ? [[endpoints[a]!, endpoints[b]!]] : [];
    return { endpoints, crossings };
  }

  // Degree-2 collinear continuation (e.g. OSM way split, width change, bridgehead, or street -> pedestrian).
  if (M === 2 && spokes[0]!.u[0] * spokes[1]!.u[0] + spokes[0]!.u[1] * spokes[1]!.u[1] < -0.5) {
    const s0 = spokes[0]!, s1 = spokes[1]!;
    const endpoints: Point2[] = new Array(arms.length);
    const sideA = [...s0.plusArms, ...s1.minusArms];
    const sideB = [...s0.minusArms, ...s1.plusArms];
    const centers = [...s0.centerArms, ...s1.centerArms];
    let pA: Point2 | undefined, pB: Point2 | undefined;
    if (sideA.length) {
      const v = maxOffsetVector(arms, sideA);
      pA = [at[0] + v[0], at[1] + v[1]];
      for (const idx of sideA) endpoints[idx] = pA;
    }
    if (sideB.length) {
      const v = maxOffsetVector(arms, sideB);
      pB = [at[0] + v[0], at[1] + v[1]];
      for (const idx of sideB) endpoints[idx] = pB;
    }
    const crossings: [Point2, Point2][] = [];
    if (centers.length) {
      const pC: Point2 = [at[0], at[1]];
      for (const idx of centers) endpoints[idx] = pC;
      if (pA) crossings.push([pC, pA]);
      if (pB) crossings.push([pC, pB]);
    } else if (pA && pB && mappedJunction) {
      // A side street can be pruned while its junction stays available for crossing.
      crossings.push([pA, pB]);
    }
    return { endpoints, crossings };
  }

  // General multi-spoke junction (L, T, Y, 4-way, road + footpath).
  const endpoints: (Point2 | undefined)[] = new Array(arms.length);

  // 1. Resolve consecutive wedges (S_i.plus meets S_j.minus).
  for (let i = 0; i < M; i++) {
    const si = spokes[i]!, sj = spokes[(i + 1) % M]!;
    if (!si.plusArms.length || !sj.minusArms.length) continue;
    let gap = sj.angle - si.angle;
    if (gap <= 0) gap += 2 * Math.PI;
    const vA = maxOffsetVector(arms, si.plusArms);
    const vB = maxOffsetVector(arms, sj.minusArms);

    if (Math.abs(gap - Math.PI) < 0.35 && vA[0] * vB[0] + vA[1] * vB[1] > 0) {
      const pick = Math.hypot(vA[0], vA[1]) >= Math.hypot(vB[0], vB[1]) ? vA : vB;
      const p: Point2 = [at[0] + pick[0], at[1] + pick[1]];
      for (const idx of si.plusArms) endpoints[idx] = p;
      for (const idx of sj.minusArms) endpoints[idx] = p;
      continue;
    }

    const pA: Point2 = [at[0] + vA[0], at[1] + vA[1]];
    const pB: Point2 = [at[0] + vB[0], at[1] + vB[1]];
    const corner = intersectLines(pA, si.u, pB, sj.u);
    if (!corner) continue;
    const maxV = Math.max(Math.hypot(vA[0], vA[1]), Math.hypot(vB[0], vB[1]));
    if (dist2(corner, at) > maxV * 2.5 + 1.5) continue;
    const projA = (corner[0] - at[0]) * si.u[0] + (corner[1] - at[1]) * si.u[1];
    const projB = (corner[0] - at[0]) * sj.u[0] + (corner[1] - at[1]) * sj.u[1];
    const lenA = minSegLen(arms, si.plusArms), lenB = minSegLen(arms, sj.minusArms);

    let valid = false;
    if (gap < Math.PI) {
      // Inner corner: must stay forward along both arms (never behind `at` across a carriageway).
      valid = projA >= -0.05 && projA <= lenA * 0.72 && projB >= -0.05 && projB <= lenB * 0.72;
    } else {
      // Outer bend corner (e.g. L-turn): must stay outside every spoke's carriageway.
      valid = projA <= 0.05 && projB <= 0.05 && !inSpokeCarriageway(corner, at, spokes);
    }
    if (valid) {
      let chosen: Point2 | undefined;
      if (!obstacles.inBuilding(corner[0], corner[1]) && !obstacles.inWater(corner[0], corner[1])) {
        chosen = corner;
      } else if (gap < Math.PI) {
        const mid: Point2 = [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2];
        for (const t of [0.35, 0.65, 1.0]) {
          const cand: Point2 = [corner[0] + (mid[0] - corner[0]) * t, corner[1] + (mid[1] - corner[1]) * t];
          if (!obstacles.inBuilding(cand[0], cand[1]) && !obstacles.inWater(cand[0], cand[1]) &&
            !inSpokeCarriageway(cand, at, spokes) && !obstacles.roadHit(cand[0], cand[1], -1, 0.18)) {
            chosen = cand;
            break;
          }
        }
      }
      if (chosen) {
        for (const idx of si.plusArms) endpoints[idx] = chosen;
        for (const idx of sj.minusArms) endpoints[idx] = chosen;
      }
    }
  }

  // 2. Resolve centred arms (footpaths, pedestrian streets, shared streets) without dragging across carriageways.
  for (let i = 0; i < M; i++) {
    const si = spokes[i]!;
    if (!si.centerArms.length) continue;
    let otherRoadHalf = 0;
    for (let k = 0; k < M; k++) if (k !== i && spokes[k]!.roadHalf > otherRoadHalf) otherRoadHalf = spokes[k]!.roadHalf;
    if (otherRoadHalf <= 0) {
      for (const idx of si.centerArms) endpoints[idx] = [at[0], at[1]];
      continue;
    }

    const sPrev = spokes[(i - 1 + M) % M]!;
    const sNext = spokes[(i + 1) % M]!;
    const cLen = minSegLen(arms, si.centerArms);
    let snapped = false;

    // If flanked by a collinear through-road whose sidewalk lies on this centred arm's OWN side, meet that sidewalk.
    if (sPrev !== sNext && sPrev.u[0] * sNext.u[0] + sPrev.u[1] * sNext.u[1] < -0.5) {
      const nearSide = [...sPrev.plusArms, ...sNext.minusArms];
      if (nearSide.length) {
        const vNear = maxOffsetVector(arms, nearSide);
        if (vNear[0] * si.u[0] + vNear[1] * si.u[1] > 0) {
          const hit = intersectLines(at, si.u, [at[0] + vNear[0], at[1] + vNear[1]], sPrev.u);
          if (hit) {
            const proj = (hit[0] - at[0]) * si.u[0] + (hit[1] - at[1]) * si.u[1];
            if (proj >= otherRoadHalf - 0.05 && proj <= cLen * 0.72 &&
              !obstacles.inBuilding(hit[0], hit[1]) && !obstacles.inWater(hit[0], hit[1])) {
              for (const idx of si.centerArms) endpoints[idx] = hit;
              for (const idx of nearSide) if (!endpoints[idx]) endpoints[idx] = hit;
              snapped = true;
            }
          }
        }
      }
    }

    if (!snapped) {
      // Pull centred arm forward onto its own side clear of the crossing carriageway.
      let chosen: Point2 = [at[0], at[1]];
      for (const extra of [0.28, 0.16, 0.04]) {
        const pull = Math.min(cLen * 0.72, otherRoadHalf + extra);
        if (pull <= 0) continue;
        const cand: Point2 = [at[0] + si.u[0] * pull, at[1] + si.u[1] * pull];
        if (!obstacles.inBuilding(cand[0], cand[1]) && !obstacles.inWater(cand[0], cand[1])) {
          chosen = cand;
          break;
        }
      }
      for (const idx of si.centerArms) endpoints[idx] = chosen;
    }
  }

  // 3. Fallback for any unresolved sidewalk arm: keep it on its own sidewalk, pushed clear of crossing carriageways.
  for (let i = 0; i < M; i++) {
    const si = spokes[i]!;
    for (const idx of [...si.plusArms, ...si.minusArms]) {
      if (endpoints[idx]) continue;
      const arm = arms[idx]!;
      let p: Point2 = [at[0] + arm.v[0], at[1] + arm.v[1]];
      if (inSpokeCarriageway(p, at, spokes, i)) {
        const maxOther = Math.max(0, ...spokes.filter((_, k) => k !== i).map((s) => s.roadHalf));
        const push = Math.min(arm.segLen * 0.65, maxOther + 0.3);
        const cand: Point2 = [p[0] + si.u[0] * push, p[1] + si.u[1] * push];
        if (!obstacles.inBuilding(cand[0], cand[1]) && !obstacles.inWater(cand[0], cand[1])) p = cand;
      }
      endpoints[idx] = p;
    }
  }

  // 3b. Merge unresolved same-wedge neighbours that sit close together well clear of roads and buildings.
  for (let i = 0; i < M; i++) {
    const si = spokes[i]!, sj = spokes[(i + 1) % M]!;
    if (!si.plusArms.length || !sj.minusArms.length) continue;
    const pA = endpoints[si.plusArms[0]!]!, pB = endpoints[sj.minusArms[0]!]!;
    const d = dist2(pA, pB);
    if (d <= 0.25 || d > 0.65) continue;
    const mid: Point2 = [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2];
    if (!inSpokeCarriageway(mid, at, spokes) && !obstacles.roadHit(mid[0], mid[1], -1, 0.18) &&
      !obstacles.inBuilding(mid[0], mid[1]) && !obstacles.inWater(mid[0], mid[1])) {
      for (const idx of si.plusArms) endpoints[idx] = mid;
      for (const idx of sj.minusArms) endpoints[idx] = mid;
    }
  }

  // 4. Cluster nearly identical endpoints (< 0.25 units, always same-side) into canonical junction nodes
  // so microscopic hairpin crossings (< foot_spacing) never form between meeting sidewalks and footpaths.
  const nodes: Point2[] = [];
  const armNode: number[] = new Array(arms.length);
  for (let i = 0; i < arms.length; i++) {
    const p = endpoints[i]!;
    let found = -1;
    for (let ni = 0; ni < nodes.length; ni++) {
      const d = dist2(nodes[ni]!, p);
      if (d < 0.25) {
        found = ni;
        break;
      }
    }
    if (found < 0) { found = nodes.length; nodes.push(p); }
    armNode[i] = found;
  }
  const resolvedEndpoints = armNode.map((ni) => nodes[ni]!);

  // 5. Emit perpendicular per-spoke crossings at true multi-way junctions and connect remaining components via MST.
  const crossings: [Point2, Point2][] = [];
  const edgeKeys = new Set<string>();
  const parent = Array.from({ length: nodes.length }, (_, i) => i);
  const find = (x: number): number => { while (parent[x] !== x) x = parent[x] = parent[parent[x]!]!; return x; };
  const addCrossing = (u: number, v: number): void => {
    if (u === v || dist2(nodes[u]!, nodes[v]!) < 0.25) return;
    const k = u < v ? `${u}|${v}` : `${v}|${u}`;
    if (edgeKeys.has(k)) return;
    edgeKeys.add(k);
    crossings.push([nodes[u]!, nodes[v]!]);
    const ru = find(u), rv = find(v);
    if (ru !== rv) parent[ru] = rv;
  };

  if (M >= 4) {
    for (const s of spokes) {
      if (s.plusArms.length && s.minusArms.length) {
        addCrossing(armNode[s.plusArms[0]!]!, armNode[s.minusArms[0]!]!);
      }
    }
  } else if (M === 3) {
    // At a T-junction, cross the minor stem (side street) first, then let MST add one clean main-road crossing.
    let stemIdx = -1;
    for (let i = 0; i < 3; i++) {
      const a = spokes[(i + 1) % 3]!, b = spokes[(i + 2) % 3]!;
      if (a.u[0] * b.u[0] + a.u[1] * b.u[1] < -0.5) { stemIdx = i; break; }
    }
    if (stemIdx >= 0) {
      const stem = spokes[stemIdx]!;
      if (stem.plusArms.length && stem.minusArms.length) {
        addCrossing(armNode[stem.plusArms[0]!]!, armNode[stem.minusArms[0]!]!);
      }
    }
  }

  const pureTwoSpokeBend = M === 2 && spokes.every((s) => !s.centerArms.length && s.plusArms.length > 0 && s.minusArms.length > 0);
  if ((!pureTwoSpokeBend || mappedJunction) && nodes.length > 1) {
    for (;;) {
      let bestU = -1, bestV = -1, bestD = Infinity;
      for (let u = 0; u < nodes.length; u++) {
        for (let v = u + 1; v < nodes.length; v++) {
          if (find(u) === find(v)) continue;
          const d = dist2(nodes[u]!, nodes[v]!);
          if (d < bestD) { bestD = d; bestU = u; bestV = v; }
        }
      }
      if (bestU < 0) break;
      addCrossing(bestU, bestV);
    }
  }

  return { endpoints: resolvedEndpoints, crossings };
}
