// Surveyed Pompeii AD 79 city gate specs, footprint/wall-gap helpers and general gate-axis road exit alignment.
import { CITY_UNIT } from "@noopolis/model";
import { marinaDepth, marinaWidth } from "../src/worlds/engines/street/layout/pompeii-forum-frame.ts";
import { ensureCCW, type BakedWay, type P } from "./city-map-bake-pompeii-data.ts";

export interface GateSpec {
  id: string;
  name: string;
  lat: number;
  lon: number;
  angleDeg: number;
  /** Surveyed P-LOD gate centre in scene units (omitted for Porta Marina, which stays unchanged). */
  centre?: readonly [number, number];
  /** Outward passage bearing in scene degrees (0 = +X, 90 = +Z). */
  outDeg: number;
  widthM: number;
  depthM: number;
  clearSpanM: number;
  /** Outer projecting bastion lengths [leftM, rightM] beyond core vault depthM/2. */
  outerBastionM: readonly [number, number];
  /** Local gate (u, v) metre box where fortification wall curtains break for the gate passage/bastions. */
  wallSkipBox?: readonly [number, number, number, number];
  /** Minimum outward distance v (metres) to hold the gate axis clear of bastions/immediate tombs. */
  corridorV?: number;
  /** Target lateral offset u (metres) along the outer necropolis corridor (defaults to 0). */
  corridorU?: number;
  /** Radius (metres) around gate centre where generic synthetic tomb boxes are suppressed. */
  tombClearM?: number;
}

export interface GateLocalFrame {
  at(uM: number, vM: number): P;
  toUV(p: readonly [number, number]): P;
}

// Local metre frame matching ancientFrame / pompeii-gates-data: +v points outward along outDeg, +u points left.
export function gateLocalFrame(centre: readonly [number, number], outDeg: number): GateLocalFrame {
  const yaw = (outDeg * Math.PI) / 180 - Math.PI / 2;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    at: (uM, vM) => [centre[0] + (c * uM - s * vM) / CITY_UNIT, centre[1] + (s * uM + c * vM) / CITY_UNIT],
    toUV: ([x, z]) => {
      const dx = (x - centre[0]) * CITY_UNIT, dz = (z - centre[1]) * CITY_UNIT;
      return [dx * c + dz * s, -dx * s + dz * c];
    },
  };
}

// All 7 attested AD 79 gates (Porta di Capua is disproven by 1993-2002 Torre IX excavations and omitted).
export const POMPEII_GATE_SPECS: readonly GateSpec[] = [
  {
    id: "porta-marina", name: "Porta Marina", lat: 40.74851, lon: 14.48308, angleDeg: -16.5,
    outDeg: 163.5, widthM: 10.3, depthM: 34.3, clearSpanM: 3.3, outerBastionM: [0, 0],
  },
  {
    id: "porta-ercolano", name: "Porta di Ercolano", lat: 40.75183, lon: 14.48111, angleDeg: -38,
    centre: [-260.0, -37.68], outDeg: -156.2, widthM: 12.8, depthM: 18.3, clearSpanM: 4.45,
    outerBastionM: [0, 0], wallSkipBox: [-10, 10, -10, 30], corridorV: 44, corridorU: 1.0, tombClearM: 54,
  },
  {
    id: "porta-vesuvio", name: "Porta Vesuvio", lat: 40.75338, lon: 14.48410, angleDeg: 16,
    centre: [-158.33, -110.77], outDeg: -123.2, widthM: 14.0, depthM: 10.2, clearSpanM: 4.65,
    outerBastionM: [6.4, 5.2], wallSkipBox: [-9.5, 9.5, -8, 12],
  },
  {
    id: "porta-nola", name: "Porta Nola", lat: 40.75372, lon: 14.49080, angleDeg: -10,
    centre: [76.55, -125.70], outDeg: -32.4, widthM: 9.6, depthM: 5.4, clearSpanM: 3.5,
    outerBastionM: [16.5, 31.0], wallSkipBox: [-3.2, 3.2, -5, 38],
  },
  {
    id: "porta-sarno", name: "Porta Sarno", lat: 40.75281, lon: 14.49442, angleDeg: -50,
    centre: [204.3, -83.71], outDeg: -29.0, widthM: 9.6, depthM: 5.8, clearSpanM: 3.6,
    outerBastionM: [17.8, 19.2], wallSkipBox: [-4.5, 4.5, -5, 25],
  },
  {
    id: "porta-nocera", name: "Porta Nocera", lat: 40.74951, lon: 14.49344, angleDeg: 32,
    centre: [169.75, 68.60], outDeg: 58.5, widthM: 9.6, depthM: 5.9, clearSpanM: 3.7,
    outerBastionM: [12.4, 12.4], wallSkipBox: [-4.8, 4.8, -5, 18], corridorV: 47.2, corridorU: 1.0, tombClearM: 70,
  },
  {
    id: "porta-stabia", name: "Porta di Stabia", lat: 40.74833, lon: 14.48996, angleDeg: 22,
    centre: [47.46, 123.23], outDeg: 57.0, widthM: 9.6, depthM: 6.0, clearSpanM: 3.7,
    outerBastionM: [16.5, 14.0], wallSkipBox: [-5.0, 5.0, -5, 22],
  },
];

/** Builds a city gate footprint ring (C-shaped vault for Porta Marina; surveyed oriented rectangle for other 6 gates). */
export function buildGateRing(spec: GateSpec, [gx, gz]: P): P[] {
  if (spec.id === "porta-marina") {
    const a = spec.angleDeg * (Math.PI / 180), ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
    const hw = marinaDepth / (2 * CITY_UNIT), hd = marinaWidth / (2 * CITY_UNIT);
    const advance = 9 / CITY_UNIT;
    const cx = gx + ux * advance, cz = gz + uz * advance;
    const wallT = 1.2 / CITY_UNIT, endT = 0.6 / CITY_UNIT;
    return ensureCCW([
      [cx - ux * hw - vx * hd, cz - uz * hw - vz * hd],
      [cx + ux * hw - vx * hd, cz + uz * hw - vz * hd],
      [cx + ux * hw - vx * (hd - wallT), cz + uz * hw - vz * (hd - wallT)],
      [cx - ux * (hw - endT) - vx * (hd - wallT), cz - uz * (hw - endT) - vz * (hd - wallT)],
      [cx - ux * (hw - endT) + vx * (hd - wallT), cz - uz * (hw - endT) + vz * (hd - wallT)],
      [cx + ux * hw + vx * (hd - wallT), cz + uz * hw + vz * (hd - wallT)],
      [cx + ux * hw + vx * hd, cz + uz * hw + vz * hd],
      [cx - ux * hw + vx * hd, cz - uz * hw + vz * hd],
    ]);
  }
  const f = gateLocalFrame(spec.centre ?? [gx, gz], spec.outDeg);
  const hu = spec.widthM * 0.5, hv = spec.depthM * 0.5;
  return ensureCCW([f.at(-hu, -hv), f.at(hu, -hv), f.at(hu, hv), f.at(-hu, hv)]);
}

/** True when a fortification wall segment overlaps any city gate's surveyed passage/bastion wallSkipBox. */
export function wallBlockedByGates(ring: readonly P[], specs: readonly GateSpec[] = POMPEII_GATE_SPECS): boolean {
  if (ring.length < 3) return false;
  let cx = 0, cz = 0;
  for (const [x, z] of ring) { cx += x; cz += z; }
  const ctr: P = [cx / ring.length, cz / ring.length];
  for (const spec of specs) {
    if (!spec.wallSkipBox || !spec.centre) continue;
    const f = gateLocalFrame(spec.centre, spec.outDeg);
    const [u0, u1, v0, v1] = spec.wallSkipBox;
    const hit = (p: readonly [number, number]): boolean => {
      const [u, v] = f.toUV(p);
      return u >= u0 && u <= u1 && v >= v0 && v <= v1;
    };
    if (hit(ctr) || ring.some(hit)) return true;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      if (hit([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5])) return true;
    }
  }
  return false;
}

const DRIVE_KINDS = new Set(["main", "street", "pedestrian"]);
const qKey = (p: readonly [number, number]): string => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;

/**
 * Finds the exact outermost existing street vertex passing through `spec`'s gate passage so the suburban
 * continuation attaches with strict zero-snap connectivity instead of starting back inside the vault or bastions.
 */
export function findOutermostGateStreetVertex(spec: GateSpec, ways: readonly BakedWay[]): { pt: P; uv: P } | null {
  if (!spec.centre) return null;
  const f = gateLocalFrame(spec.centre, spec.outDeg);
  const passHalfU = Math.max(spec.clearSpanM, 6.0);

  // Build vertex adjacency over existing main/street/pedestrian ways (matching 0.1-unit map quantization).
  const adj = new Map<string, Set<string>>();
  const ptByKey = new Map<string, P>();
  const seeds = new Set<string>();
  const link = (a: string, b: string): void => {
    if (a === b) return;
    let sa = adj.get(a); if (!sa) adj.set(a, (sa = new Set())); sa.add(b);
    let sb = adj.get(b); if (!sb) adj.set(b, (sb = new Set())); sb.add(a);
  };
  for (const w of ways) {
    if (!DRIVE_KINDS.has(w.kind) || w.points.length < 2) continue;
    for (let i = 0; i < w.points.length; i++) {
      const p = w.points[i]!, k = qKey(p);
      if (!ptByKey.has(k)) ptByKey.set(k, p);
      const [u, v] = f.toUV(p);
      if (Math.abs(u) <= passHalfU && v >= -10 && v <= 25) seeds.add(k);
      if (i > 0) link(qKey(w.points[i - 1]!), k);
    }
  }
  if (seeds.size === 0) return null;

  // BFS outward from passage seeds (never retreating deeper than v = -10 m) to find the outermost street terminal.
  const seen = new Set<string>(seeds);
  const queue = [...seeds];
  let best: { pt: P; uv: P } | null = null;
  while (queue.length) {
    const cur = queue.pop()!;
    const p = ptByKey.get(cur)!, uv = f.toUV(p);
    if (!best || uv[1] > best.uv[1] + 0.05 || (Math.abs(uv[1] - best.uv[1]) <= 0.05 && Math.abs(uv[0]) < Math.abs(best.uv[0]))) {
      best = { pt: p, uv };
    }
    for (const nb of adj.get(cur) ?? []) {
      if (seen.has(nb)) continue;
      const np = ptByKey.get(nb)!;
      const [, nv] = f.toUV(np);
      if (nv >= -8 && nv <= 90) { seen.add(nb); queue.push(nb); }
    }
  }
  return best;
}

/**
 * Builds the gate-aligned suburban continuation points starting at the exact existing street terminal,
 * holding the gate passage axis straight past the full clear span and outer bastion corridor before bending
 * toward distant `farWaypoints`.
 */
export function buildGateAlignedWayPoints(spec: GateSpec, startPt: P, farWaypoints: readonly P[]): P[] {
  if (!spec.centre) return [[startPt[0], startPt[1]], ...farWaypoints];
  const f = gateLocalFrame(spec.centre, spec.outDeg);
  const [startU, startV] = f.toUV(startPt);
  const clearV = Math.max(
    spec.depthM * 0.5 + Math.max(spec.outerBastionM[0], spec.outerBastionM[1]) + 8.0,
    spec.corridorV ?? 0,
  );
  const targetU = spec.corridorU ?? 0;
  const pts: P[] = [[startPt[0], startPt[1]]];
  let lastV = startV;

  // Hold the gate passage centerline straight through the vault and full outer bastion corridor.
  if (lastV < spec.depthM * 0.5 - 0.5 && clearV > spec.depthM * 0.5 + 1.0) {
    const archOutV = spec.depthM * 0.5 + 1.0;
    const midU = Math.max(-spec.clearSpanM * 0.25, Math.min(spec.clearSpanM * 0.25, startU * 0.3));
    pts.push(f.at(midU, archOutV));
    lastV = archOutV;
  }
  if (lastV < clearV - 1.0) {
    pts.push(f.at(targetU, clearV));
    lastV = clearV;
  }

  // At Porta Nocera, route east along the surveyed necropolis street between the north and south tomb rows.
  if (spec.id === "porta-nocera") {
    pts.push(f.at(16.0, 50.8), f.at(32.0, 52.0));
    lastV = 52.0;
  }

  for (const wp of farWaypoints) {
    const [, wv] = f.toUV(wp);
    if (wv > lastV + 4.0) { pts.push(wp); lastV = wv; }
  }
  return pts;
}

/** Optional short necropolis cross-street branches anchored directly to a gate exit road. */
export function buildGateNecropolisBranches(spec: GateSpec): BakedWay[] {
  if (spec.id !== "porta-nocera" || !spec.centre) return [];
  const f = gateLocalFrame(spec.centre, spec.outDeg);
  const junction = f.at(spec.corridorU ?? 1.0, spec.corridorV ?? 47.2);
  return [{
    kind: "street",
    flags: 0,
    layer: 0,
    widthDm: 36,
    lanes: 1,
    points: [junction, f.at(-14.0, 46.2)],
  }];
}

/** True when a synthetic generic tomb centre falls inside any gate's surveyed necropolis exclusion radius. */
export function inSurveyedTombZone(pt: readonly [number, number], specs: readonly GateSpec[] = POMPEII_GATE_SPECS): boolean {
  for (const spec of specs) {
    if (!spec.centre || !spec.tombClearM) continue;
    if (Math.hypot(pt[0] - spec.centre[0], pt[1] - spec.centre[1]) * CITY_UNIT <= spec.tombClearM) return true;
  }
  return false;
}
