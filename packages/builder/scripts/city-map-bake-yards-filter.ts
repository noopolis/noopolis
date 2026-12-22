// Sanitizes baked city yards against the decoded settled CityMap so zero yard objects collide with
// buildings, water, or public ways, no private yard blocks any public way, and geometry stays compact.
import { readFile, writeFile } from "node:fs/promises";
import { inFootprint, pointInRing, ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { boxOf } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { decodeCityMap, type CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT, type WayKind } from "../src/worlds/engines/street/layout/city-map-format.ts";
import {
  decodeYards, encodeYards, packRgb,
  type CityYardsFile, type YardDividerKind, type YardPropKind, type YardRgb, type YardShedRoof, type YardSurface,
} from "../src/worlds/engines/street/layout/city-map-yards.ts";
import type { TreeKind } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { files as amsterdamFiles } from "../src/worlds/engines/street/layout/city-map-files-amsterdam.ts";

const CELL = 24;
const BROADLEAF_FALLBACK = ["linden", "maple", "elm", "blossom"] as const;

const DEFAULT_WAY_WIDTH: Readonly<Record<WayKind, number>> = {
  main: 5.5 / CITY_UNIT,
  street: 4.0 / CITY_UNIT,
  busway: 4.5 / CITY_UNIT,
  pedestrian: 3.0 / CITY_UNIT,
  service: 2.6 / CITY_UNIT,
  cycleway: 2.0 / CITY_UNIT,
  footway: 1.8 / CITY_UNIT,
  steps: 1.8 / CITY_UNIT,
};

interface WaySeg { ax: number; az: number; bx: number; bz: number; hw: number; main: boolean }

function ptToSegDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function simplifyLine(pts: readonly Point2[], tol: number): Point2[] {
  if (pts.length <= 2) return pts.map((p) => [p[0], p[1]]);
  let maxD = 0, idx = 0;
  const a = pts[0]!, b = pts[pts.length - 1]!;
  for (let i = 1; i + 1 < pts.length; i++) {
    const d = ptToSegDist(pts[i]![0], pts[i]![1], a[0], a[1], b[0], b[1]);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD <= tol) return [[a[0], a[1]], [b[0], b[1]]];
  const left = simplifyLine(pts.slice(0, idx + 1), tol);
  const right = simplifyLine(pts.slice(idx), tol);
  return [...left.slice(0, -1), ...right];
}

function simplifyRing(ring: readonly Point2[], tol: number): Point2[] {
  if (ring.length <= 4) return ring.map((p) => [p[0], p[1]]);
  const closed = [...ring, ring[0]!];
  const out = simplifyLine(closed, tol);
  if (out.length > 1) out.pop();
  return out.length >= 3 ? out : ring.map((p) => [p[0], p[1]]);
}

function buildWayGrid(map: CityMap): { near: (x: number, z: number, extra: number) => boolean; waySamples: Point2[] } {
  const grid = new Map<string, WaySeg[]>();
  const waySamples: Point2[] = [];
  for (const w of map.ways) {
    const hw = Math.max((w.width ?? DEFAULT_WAY_WIDTH[w.kind] ?? 0.8) * 0.5, 0.55);
    const main = w.kind === "main" || w.kind === "street" || w.kind === "busway";
    for (let i = 0; i < w.points.length; i++) {
      const a = w.points[i]!;
      waySamples.push([a[0], a[1]]);
      if (i + 1 >= w.points.length) continue;
      const b = w.points[i + 1]!;
      waySamples.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(2, Math.ceil(len / 0.75));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        waySamples.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      const pad = hw + 0.8;
      const l = Math.min(a[0], b[0]) - pad, r = Math.max(a[0], b[0]) + pad;
      const n = Math.min(a[1], b[1]) - pad, f = Math.max(a[1], b[1]) + pad;
      const seg: WaySeg = { ax: a[0], az: a[1], bx: b[0], bz: b[1], hw, main };
      for (let cx = Math.floor(l / CELL); cx <= Math.floor(r / CELL); cx++) {
        for (let cz = Math.floor(n / CELL); cz <= Math.floor(f / CELL); cz++) {
          const k = `${cx},${cz}`;
          const list = grid.get(k);
          if (list) list.push(seg);
          else grid.set(k, [seg]);
        }
      }
    }
  }
  const near = (x: number, z: number, extra: number): boolean => {
    const segs = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!segs) return false;
    for (const s of segs) {
      if (ptToSegDist(x, z, s.ax, s.az, s.bx, s.bz) < s.hw + extra) return true;
    }
    return false;
  };
  return { near, waySamples };
}

function buildPointGrid(pts: readonly Point2[]): (x: number, z: number, r: number) => boolean {
  const grid = new Map<string, Point2[]>();
  for (const p of pts) {
    const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
    const list = grid.get(k);
    if (list) list.push(p);
    else grid.set(k, [p]);
  }
  return (x: number, z: number, r: number): boolean => {
    const r2 = r * r;
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        for (const p of grid.get(`${cx},${cz}`) ?? []) {
          const dx = p[0] - x, dz = p[1] - z;
          if (dx * dx + dz * dz < r2) return true;
        }
      }
    }
    return false;
  };
}

function rgbToPacked(c: YardRgb): number {
  return packRgb(c[0] * 255, c[1] * 255, c[2] * 255);
}

/** Filters overlaps with buildings, water and public ways, demotes way-overlapping private yards, and trims bloat. */
export function sanitizeYardsFile(raw: CityYardsFile, map: CityMap): CityYardsFile {
  const yards = decodeYards(raw);
  const { near: nearWay, waySamples } = buildWayGrid(map);
  const waySampleGrid = new Map<string, Point2[]>();
  for (const p of waySamples) {
    const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
    const list = waySampleGrid.get(k);
    if (list) list.push(p);
    else waySampleGrid.set(k, [p]);
  }

  // Check all non-hidden buildings (including outlines/parts) with optional clearance ring.
  const inBuilding = (x: number, z: number, pad = 0): boolean => {
    const near = map.buildingsNear(x, z, pad + 0.3);
    const probes: Point2[] = pad > 0
      ? [[x, z], [x + pad, z], [x - pad, z], [x, z + pad], [x, z - pad]]
      : [[x, z]];
    for (const b of near) {
      if (b.hidden) continue;
      for (const p of probes) if (inFootprint(p, b.rings)) return true;
    }
    return false;
  };

  const inWaterPad = (x: number, z: number, pad = 0): boolean => {
    if (onWater(map, x, z)) return true;
    if (pad <= 0) return false;
    return onWater(map, x + pad, z) || onWater(map, x - pad, z) || onWater(map, x, z + pad) || onWater(map, x, z - pad);
  };

  const hasWayInRings = (rings: readonly (readonly Point2[])[], box: readonly [number, number, number, number]): boolean => {
    const [l, r, n, f] = box;
    for (let cx = Math.floor(l / CELL); cx <= Math.floor(r / CELL); cx++) {
      for (let cz = Math.floor(n / CELL); cz <= Math.floor(f / CELL); cz++) {
        for (const p of waySampleGrid.get(`${cx},${cz}`) ?? []) {
          if (p[0] < l || p[0] > r || p[1] < n || p[1] > f) continue;
          if (inFootprint(p, rings)) return true;
        }
      }
    }
    return false;
  };

  // 1. Patches: simplify rings, drop micro-patches and water-overlapping patches, demote any private yard crossing a way.
  const patches: { surface: YardSurface; color: number; angleDeg: number; role: 0 | 1 | 2; rings: Point2[][] }[] = [];
  for (const p of yards.patches) {
    const outer = simplifyRing(p.rings[0] ?? [], 0.32);
    const area = Math.abs(ringArea(outer));
    if (outer.length < 3 || area < (p.role === 2 ? 4.5 : 2.2)) continue;
    const cx = outer.reduce((s, q) => s + q[0], 0) / outer.length;
    const cz = outer.reduce((s, q) => s + q[1], 0) / outer.length;
    if (inWaterPad(cx, cz, 0.2)) continue;
    const rings: Point2[][] = [outer];
    for (let i = 1; i < p.rings.length; i++) {
      const hole = simplifyRing(p.rings[i]!, 0.32);
      if (hole.length >= 3 && Math.abs(ringArea(hole)) >= 1.2) rings.push(hole);
    }
    const cleanBox = boxOf(outer);
    let role: 0 | 1 | 2 = p.role;
    if (role === 1 && hasWayInRings(rings, cleanBox)) role = 0;
    patches.push({
      surface: p.surface,
      color: rgbToPacked(p.color),
      angleDeg: (p.angle * 180) / Math.PI,
      role,
      rings,
    });
  }

  // 2. Sheds: drop any shed whose centroid, vertex, or midpoint touches water, a building, or a public way.
  const sheds: { heightDm: number; roof: YardShedRoof; roofColor: number; wallColor: number; ring: Point2[] }[] = [];
  for (const s of yards.sheds) {
    const ring = simplifyRing(s.ring, 0.12);
    if (ring.length < 3 || Math.abs(ringArea(ring)) < 0.35) continue;
    const pts: Point2[] = [s.centre];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      pts.push(a, [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
    }
    if (pts.some(([x, z]) => inWaterPad(x, z, 0.3) || nearWay(x, z, 0.15))) continue;
    if (inBuilding(s.centre[0], s.centre[1], 0.15)) continue;
    sheds.push({
      heightDm: Math.round(s.height * CITY_UNIT * 10),
      roof: s.roof,
      roofColor: rgbToPacked(s.roofColor),
      wallColor: rgbToPacked(s.wallColor),
      ring,
    });
  }

  // 3. Dividers: simplify, drop short fragments and any divider touching buildings, water, or public ways.
  const dividers: { kind: YardDividerKind; heightDm: number; color: number; points: Point2[] }[] = [];
  for (const d of yards.dividers) {
    const pts = simplifyLine(d.points, 0.18);
    if (pts.length < 2) continue;
    let totalLen = 0, blocked = false;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      totalLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
      if (inWaterPad(mx, mz, 0.25) || nearWay(mx, mz, 0.25) || inBuilding(mx, mz, 0.1)) { blocked = true; break; }
    }
    if (blocked || totalLen < 1.35) continue;
    dividers.push({
      kind: d.kind,
      heightDm: Math.round(d.height * CITY_UNIT * 10),
      color: rgbToPacked(d.color),
      points: pts,
    });
  }

  // 4. Trees: strictly zero in buildings, water, or on any public way; reclassify broad conifers; space crowns cleanly.
  const nearMapTree = buildPointGrid(map.trees);
  const sortedTrees = [...yards.trees].sort((a, b) => b.heightM - a.heightM);
  const keptTreeGrid = new Map<string, Point2[]>();
  const trees: { at: Point2; kind: Exclude<TreeKind, "unknown">; heightM: number; widthTenths: number }[] = [];
  for (const t of sortedTrees) {
    const [x, z] = t.at;
    if (t.heightM < 4.5) continue;
    if (inBuilding(x, z, 0.3) || inWaterPad(x, z, 0.4) || nearWay(x, z, 0.35)) continue;
    if (nearMapTree(x, z, 1.75)) continue;
    if (sheds.some((s) => pointInRing([x, z], s.ring))) continue;
    let crowded = false;
    const minSep = 1.9;
    for (let cx = Math.floor((x - minSep) / CELL); cx <= Math.floor((x + minSep) / CELL) && !crowded; cx++) {
      for (let cz = Math.floor((z - minSep) / CELL); cz <= Math.floor((z + minSep) / CELL); cz++) {
        for (const p of keptTreeGrid.get(`${cx},${cz}`) ?? []) {
          if (Math.hypot(p[0] - x, p[1] - z) < minSep) { crowded = true; break; }
        }
      }
    }
    if (crowded) continue;
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const bucket = keptTreeGrid.get(key);
    if (bucket) bucket.push([x, z]);
    else keptTreeGrid.set(key, [[x, z]]);
    const kind: Exclude<TreeKind, "unknown"> = t.kind === "conifer" && t.widthRatio > 0.65
      ? BROADLEAF_FALLBACK[Math.abs(Math.round(x * 13 + z * 29)) % BROADLEAF_FALLBACK.length]!
      : t.kind;
    trees.push({
      at: [x, z],
      kind,
      heightM: t.heightM,
      widthTenths: Math.round(t.widthRatio * 10),
    });
  }

  // 5. Shrubs & props: zero in buildings, water, sheds, or public ways; trim dense noise.
  const shrubs: { at: Point2; radiusDm: number; heightDm: number; evergreen: boolean; color: number }[] = [];
  const shrubCells = new Set<string>();
  for (const sh of yards.shrubs) {
    const [x, z] = sh.at;
    if (sh.radius * CITY_UNIT < 0.72) continue;
    if (inBuilding(x, z, 0.25) || inWaterPad(x, z, 0.35) || nearWay(x, z, 0.3)) continue;
    const ck = `${Math.round(x * 0.45)},${Math.round(z * 0.45)}`;
    if (shrubCells.has(ck)) continue;
    shrubCells.add(ck);
    shrubs.push({
      at: [x, z],
      radiusDm: Math.round(sh.radius * CITY_UNIT * 10),
      heightDm: Math.round(sh.height * CITY_UNIT * 10),
      evergreen: sh.evergreen,
      color: rgbToPacked(sh.color),
    });
  }

  const props: { kind: YardPropKind; at: Point2; yawDeg: number }[] = [];
  const propCells = new Set<string>();
  for (const pr of yards.props) {
    const [x, z] = pr.at;
    if (inBuilding(x, z, 0.25) || inWaterPad(x, z, 0.35) || nearWay(x, z, 0.3)) continue;
    const ck = `${Math.round(x * 0.25)},${Math.round(z * 0.25)}`;
    if (propCells.has(ck)) continue;
    propCells.add(ck);
    props.push({ kind: pr.kind, at: [x, z], yawDeg: (pr.yaw * 180) / Math.PI });
  }

  return encodeYards({ attribution: yards.attribution, patches, dividers, sheds, trees, shrubs, props });
}

if (process.argv[1]?.endsWith("city-map-bake-yards-filter.ts")) {
  const cityId = process.argv[2] ?? "amsterdam";
  if (cityId !== "amsterdam") throw Error("Filter CLI currently supports amsterdam");
  const target = new URL(`../../registry/cities/${cityId}/yards.json`, import.meta.url);
  const raw = JSON.parse(await readFile(target, "utf8")) as CityYardsFile;
  const map = decodeCityMap(cityId, amsterdamFiles, "kept");
  const clean = sanitizeYardsFile(raw, map);
  const json = JSON.stringify(clean) + "\n";
  await writeFile(target, json);
  const d = decodeYards(clean);
  console.log(`Sanitized ${cityId}/yards.json: ${(json.length / 1024).toFixed(1)} KB (${d.patches.length} patches, ${d.dividers.length} dividers, ${d.sheds.length} sheds, ${d.trees.length} trees, ${d.shrubs.length} shrubs, ${d.props.length} props)`);
}
