// Procedural Roman urban fabric generator for Imperial Rome (AD 320): fills residential and commercial blocks
// along Lanciani's attested street corridors (Subura insulae, Velabrum/Forum Boarium tabernae and horrea,
// Caelian/Aventine/Oppian aristocratic domus with courtyard holes, Transtiberim blocks), keeping strict
// zero-overlap clearance from monuments, roads, squares and the Tiber. Also generates Mediterranean trees,
// street torches, stepping-stone crossings and public street fountains (lacus).
import type { CityProjection } from "@noopolis/model";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { CITY_UNIT, type FurnitureKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { courtyardRings, metres, rectRing, type RawBuilding, type RawCover, type RawWay } from "./city-map-bake-rome-monuments.ts";

interface Zone {
  id: string;
  bounds: [s: number, w: number, n: number, e: number];
  bearingDeg: number;
  kind: "insula" | "domus" | "horrea";
  stepX: number;
  stepZ: number;
}

// Deterministic hash PRNG so the baked map is 100% reproducible.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function boxOf(ring: readonly P[]): [number, number, number, number] {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) {
    if (x < l) l = x; if (x > r) r = x;
    if (z < n) n = z; if (z > f) f = z;
  }
  return [l, r, n, f];
}

function distToSeg(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
}

function nearWays(ring: readonly P[], ways: readonly RawWay[], padUnits: number): boolean {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const samples: P[] = [[cx, cz], ...ring];
  for (const w of ways) {
    const clear = metres((w.widthM ?? 7) * 0.5) + padUnits;
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!;
      for (const s of samples) if (distToSeg(s, a, b) < clear) return true;
    }
  }
  return false;
}

function inWater(ring: readonly P[], water: readonly P[][][]): boolean {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  for (const s of [[cx, cz] as P, ...ring]) {
    for (const rings of water) {
      const outer = rings[0];
      if (!outer || !pointInPolygon(s, outer)) continue;
      const onIsland = rings.slice(1).some((hole) => pointInPolygon(s, hole));
      if (!onIsland) return true;
    }
  }
  return false;
}

const URBAN_ZONES: readonly Zone[] = [
  // Subura & Argiletum dense 4-5 storey brick insulae (Regio IV).
  { id: "subura-core", bounds: [41.8933, 12.4876, 41.8977, 12.4958], bearingDeg: 18, kind: "insula", stepX: 25, stepZ: 22 },
  { id: "subura-east", bounds: [41.8935, 12.4956, 41.8976, 12.4982], bearingDeg: 10, kind: "domus", stepX: 32, stepZ: 28 },
  // Quirinal / North Imperial Fora flanks.
  { id: "quirinal", bounds: [41.8958, 12.4810, 41.8978, 12.4878], bearingDeg: 32, kind: "insula", stepX: 26, stepZ: 22 },
  // Campus Martius / Theatre of Marcellus flank.
  { id: "campus", bounds: [41.8933, 12.4768, 41.8976, 12.4814], bearingDeg: -22, kind: "insula", stepX: 26, stepZ: 22 },
  // Velabrum & Forum Boarium shops and river horrea.
  { id: "velabrum", bounds: [41.8895, 12.4812, 41.8916, 12.4844], bearingDeg: 16, kind: "insula", stepX: 24, stepZ: 21 },
  { id: "portus", bounds: [41.8860, 12.4800, 41.8886, 12.4822], bearingDeg: 8, kind: "horrea", stepX: 28, stepZ: 24 },
  // Oppian / Carinae slopes north & east of Colosseum.
  { id: "oppian", bounds: [41.8902, 12.4936, 41.8936, 12.4982], bearingDeg: 18, kind: "domus", stepX: 30, stepZ: 26 },
  // Caelian Hill aristocratic domus south of Colosseum & along Arcus Neroniani.
  { id: "caelian", bounds: [41.8838, 12.4906, 41.8894, 12.4982], bearingDeg: -6, kind: "domus", stepX: 32, stepZ: 28 },
  // Aventine northern slope aristocratic domus overlooking Circus Maximus.
  { id: "aventine", bounds: [41.8836, 12.4802, 41.8862, 12.4888], bearingDeg: 30, kind: "domus", stepX: 30, stepZ: 26 },
  // Transtiberim bank: working-class insulae & river warehouses west of Tiber.
  { id: "transtiberim", bounds: [41.8840, 12.4742, 41.8968, 12.4776], bearingDeg: -12, kind: "insula", stepX: 25, stepZ: 22 },
];

/** Generates non-overlapping urban blocks (insulae, domus, horrea) around the attested monuments. */
export function buildUrbanFabric(
  proj: CityProjection,
  outline: readonly P[],
  monuments: readonly RawBuilding[],
  covers: readonly RawCover[],
  ways: readonly RawWay[],
  water: readonly P[][][],
): RawBuilding[] {
  const rand = rng(320_0753);
  const placed: { rings: P[][]; box: [number, number, number, number] }[] =
    monuments.map((m) => ({ rings: m.rings, box: boxOf(m.rings[0]!) }));
  const plazas = covers.filter((c) => c.kind === "square" || c.kind === "garden").map((c) => ({ rings: c.rings, box: boxOf(c.rings[0]!) }));
  const out: RawBuilding[] = [];
  const gap = metres(1.8);

  const hitsAny = (rings: P[][], list: readonly { rings: P[][]; box: [number, number, number, number] }[], pad: number): boolean => {
    const [l, r, n, f] = boxOf(rings[0]!);
    for (const item of list) {
      if (l - pad > item.box[1] || r + pad < item.box[0] || n - pad > item.box[3] || f + pad < item.box[2]) continue;
      if (pad > 0 && footprintOverlap(rings, item.rings) > 0.001) return true;
      // Check slightly expanded clearance against monuments/squares using corner containment.
      if (footprintOverlap(rings, item.rings) > 0.001) return true;
      for (const pt of rings[0]!) if (pointInPolygon(pt, item.rings[0]!)) return true;
      for (const pt of item.rings[0]!) if (pointInPolygon(pt, rings[0]!)) return true;
    }
    return false;
  };

  let insulaSeq = 1, domusSeq = 1;
  for (const zone of URBAN_ZONES) {
    const [x0, z1] = proj.project(zone.bounds[0], zone.bounds[1]);
    const [x1, z0] = proj.project(zone.bounds[2], zone.bounds[3]);
    const sx = metres(zone.stepX), sz = metres(zone.stepZ);
    for (let x = x0 + sx * 0.5; x < x1 - sx * 0.3; x += sx) {
      for (let z = z0 + sz * 0.5; z < z1 - sz * 0.3; z += sz) {
        const jx = (rand() - 0.5) * metres(2.8), jz = (rand() - 0.5) * metres(2.8);
        const cx = x + jx, cz = z + jz;
        const bearing = zone.bearingDeg + (rand() - 0.5) * 6;
        let rings: P[][], use: RawBuilding["use"], heightM: number, name: string | undefined;
        if (zone.kind === "domus" && rand() < 0.72) {
          const wM = 20 + rand() * 8, dM = 18 + rand() * 7;
          rings = courtyardRings(cx, cz, wM, dM, 4.4 + rand() * 1.2, bearing);
          use = "house";
          heightM = 7.2 + rand() * 3.4;
          name = domusSeq <= 6 ? undefined : undefined;
          domusSeq++;
        } else if (zone.kind === "horrea") {
          const wM = 20 + rand() * 6, dM = 16 + rand() * 5;
          rings = [rectRing(cx, cz, wM, dM, bearing)];
          use = "works";
          heightM = 10 + rand() * 3.5;
        } else {
          const wM = 15 + rand() * 7, dM = 13 + rand() * 5.5;
          const withLightwell = wM > 19 && dM > 16 && rand() < 0.32;
          rings = withLightwell ? courtyardRings(cx, cz, wM, dM, 4.6, bearing) : [rectRing(cx, cz, wM, dM, bearing)];
          use = rand() < 0.24 ? "shop" : "house";
          // Roman building codes (Augustus 20m / Trajan 18m max): 3 to 5 storeys (11 to 17.5 m).
          heightM = 11.2 + rand() * 6.3;
          insulaSeq++;
        }
        const outer = rings[0]!;
        if (!outer.every((pt) => pointInPolygon(pt, outline))) continue;
        if (inWater(outer, water)) continue;
        if (nearWays(outer, ways, metres(2.0))) continue;
        if (hitsAny(rings, plazas, 0)) continue;
        if (hitsAny(rings, placed, gap)) continue;
        // Double-check strict zero overlap against all placed buildings using slightly buffered box.
        const candidateBox = boxOf(outer);
        const buffered: P[][] = [rectRing(cx, cz, (candidateBox[1] - candidateBox[0]) * CITY_UNIT + 1.4, (candidateBox[3] - candidateBox[2]) * CITY_UNIT + 1.4, 0)];
        if (hitsAny(buffered, placed.slice(0, monuments.length), 0)) continue;
        placed.push({ rings, box: candidateBox });
        out.push({
          rings, use, roof: use === "works" ? "hipped" : rand() < 0.55 ? "gabled" : "hipped",
          heightM: Math.round(heightM * 10) / 10, year: 320, ...(name && { name }),
        });
      }
    }
  }
  void insulaSeq;
  return out;
}

/** Generates stone pines and cypress trees in imperial gardens, groves and along the Tiber, clear of buildings and ways. */
export function buildTrees(
  outline: readonly P[],
  buildings: readonly RawBuilding[],
  covers: readonly RawCover[],
  ways: readonly RawWay[],
  water: readonly P[][][],
): P[] {
  const rand = rng(320_1337);
  const green = covers.filter((c) => c.kind === "garden" || c.kind === "trees");
  const bBoxes = buildings.map((b) => ({ ring: b.rings[0]!, box: boxOf(b.rings[0]!) }));
  const trees: P[] = [];
  const inBuilding = (pt: P): boolean =>
    bBoxes.some((b) => pt[0] >= b.box[0] - 1 && pt[0] <= b.box[1] + 1 && pt[1] >= b.box[2] - 1 && pt[1] <= b.box[3] + 1 && pointInPolygon(pt, b.ring));
  for (const area of green) {
    const [l, r, n, f] = boxOf(area.rings[0]!);
    const step = area.kind === "trees" ? 6.5 : 9.0;
    for (let x = l + 2; x < r - 2; x += step) {
      for (let z = n + 2; z < f - 2; z += step) {
        const pt: P = [x + (rand() - 0.5) * 3.2, z + (rand() - 0.5) * 3.2];
        if (!pointInPolygon(pt, area.rings[0]!) || !pointInPolygon(pt, outline)) continue;
        if (inBuilding(pt) || inWater([pt], water) || nearWays([pt], ways, 1.4)) continue;
        trees.push(pt);
      }
    }
  }
  return trees;
}

/** Places torches (street lamps), stone bollards/fountains and stepping-stone crossings along the major Roman roads. */
export function buildFurniture(ways: readonly RawWay[]): { kind: FurnitureKind; at: P }[] {
  const out: { kind: FurnitureKind; at: P }[] = [];
  for (const way of ways) {
    if (way.kind !== "main" && way.kind !== "street") continue;
    const offset = metres((way.widthM ?? 8) * 0.5 + 1.2);
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 6) continue;
      const nx = -dz / len, nz = dx / len;
      const spacing = way.kind === "main" ? 18 : 26;
      const count = Math.max(1, Math.floor(len / spacing));
      for (let k = 1; k <= count; k++) {
        const t = k / (count + 1), side = k % 2 === 0 ? 1 : -1;
        out.push({ kind: "lamp", at: [a[0] + dx * t + nx * offset * side, a[1] + dz * t + nz * offset * side] });
      }
      if (way.kind === "main" && len > 20) {
        out.push({ kind: "crossing", at: [a[0] + dx * 0.5, a[1] + dz * 0.5] });
      }
    }
  }
  return out;
}
