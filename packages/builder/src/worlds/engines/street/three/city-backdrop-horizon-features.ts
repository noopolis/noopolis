// Builds six-float flat-shaded countryside structures (roads, villas, peristyles, tombs, river ports, barges,
// vineyard trellis rows, olive orchards and cypresses) for cities whose MapHorizon carries regional features.
// Built once on map load into one static VBO so distant agricultural landscapes cost a single draw call.
import type { CityHorizonFeaturesFile } from "../layout/city-map-format.ts";
import type { MapWay } from "../layout/city-map-data.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { GROUND_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { BackdropSink, rgb, wallLight, type Rgb } from "./city-backdrop-sink.ts";

const ROAD_DARK: Rgb = rgb("#64605c");
const ROAD_KERB: Rgb = rgb("#beb49e");
const WALL_WARM: Rgb = rgb("#d5c7ab");
const WALL_OCHRE: Rgb = rgb("#c9ae82");
const WALL_STONE: Rgb = rgb("#c5bba6");
const ROOF_TERRA: Rgb = rgb("#a4593c");
const ROOF_DARK: Rgb = rgb("#8f4b33");
const COURT_GREEN: Rgb = rgb("#56723e");
const TOMB_STONE: Rgb = rgb("#cfc4ad");
const TOMB_CAP: Rgb = rgb("#b6aa92");
const QUAY_STONE: Rgb = rgb("#9d917c");
const TIMBER: Rgb = rgb("#6e4e34");
const BARGE_HULL: Rgb = rgb("#5e422b");
const BARGE_CANOPY: Rgb = rgb("#ddd2bc");
const VINE_GREEN: Rgb = rgb("#486932");
const VINE_LIGHT: Rgb = rgb("#5a7b3d");
const OLIVE_GREEN: Rgb = rgb("#617846");
const CYPRESS_GREEN: Rgb = rgb("#2b452f");

type HeightFn = (x: number, z: number) => number;
type Bounds4 = readonly [number, number, number, number];

export interface RoadJoinContext {
  readonly bounds: Bounds4;
  readonly ways: readonly MapWay[];
  readonly groundOffset?: (x: number, z: number) => number;
}

export interface BoundaryExit { x: number; z: number; ux: number; uz: number; halfW: number }

const MAX_ROAD_SEG = 8;
const EXIT_SNAP_DIST = 18;
const EXIT_TUCK = 2;
const EXIT_SEAM_BLEND = 36;
const EXIT_WIDTH_TAPER = 24;

export function collectBoundaryExits(join: RoadJoinContext): BoundaryExit[] {
  const [ml, mr, mn, mf] = join.bounds;
  const exits: BoundaryExit[] = [];
  for (const way of join.ways) {
    if (way.points.length < 2) continue;
    for (const [endIdx, prevIdx] of [[0, 1], [way.points.length - 1, way.points.length - 2]] as const) {
      const end = way.points[endIdx]!, prev = way.points[prevIdx]!;
      const [x, z] = end;
      if (Math.abs(x - ml) >= 1 && Math.abs(x - mr) >= 1 && Math.abs(z - mn) >= 1 && Math.abs(z - mf) >= 1) continue;
      const dx = x - prev[0]!, dz = z - prev[1]!, len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      exits.push({ x, z, ux: dx / len, uz: dz / len, halfW: (way.width ?? 3) * 0.5 });
    }
  }
  return exits;
}

function boundsExitCross(a: readonly [number, number], b: readonly [number, number], bounds: Bounds4): [number, number] | null {
  const [ml, mr, mn, mf] = bounds;
  const [ax, az] = a, [bx, bz] = b;
  let best = 2;
  for (const t of [
    ax !== bx ? (ml - ax) / (bx - ax) : -1,
    ax !== bx ? (mr - ax) / (bx - ax) : -1,
    az !== bz ? (mn - az) / (bz - az) : -1,
    az !== bz ? (mf - az) / (bz - az) : -1,
  ]) {
    if (t < 0 || t > 1 || t >= best) continue;
    const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
    if (cx >= ml - 1e-4 && cx <= mr + 1e-4 && cz >= mn - 1e-4 && cz <= mf + 1e-4) best = t;
  }
  return best <= 1 ? [ax + (bx - ax) * best, az + (bz - az) * best] : null;
}

function alignRoadPoints(
  road: readonly number[],
  exits: readonly BoundaryExit[],
  bounds?: Bounds4,
): { pts: [number, number][]; exit: BoundaryExit | null } {
  const pts: [number, number][] = [];
  for (let i = 1; i + 1 < road.length; i += 2) pts.push([road[i]!, road[i + 1]!]);
  if (!bounds || exits.length === 0 || pts.length < 2) return { pts, exit: null };
  const [ml, mr, mn, mf] = bounds;
  const inside = (p: readonly [number, number]): boolean => p[0] > ml && p[0] < mr && p[1] > mn && p[1] < mf;
  if (!inside(pts[0]!)) return { pts, exit: null };
  for (let j = 0; j + 1 < pts.length; j++) {
    if (!inside(pts[j]!) || inside(pts[j + 1]!)) continue;
    const cross = boundsExitCross(pts[j]!, pts[j + 1]!, bounds);
    if (!cross) break;
    let best: BoundaryExit | null = null, bestD = EXIT_SNAP_DIST;
    for (const exit of exits) {
      const d = Math.hypot(exit.x - cross[0], exit.z - cross[1]);
      if (d < bestD) { bestD = d; best = exit; }
    }
    if (!best) break;
    const rest = pts.slice(j + 1);
    // Drop a tiny near-boundary jog if the next outside waypoint sits right beside the snapped gate exit.
    if (rest.length >= 2 && Math.hypot(rest[0]![0] - best.x, rest[0]![1] - best.z) < 12) rest.shift();
    return { pts: [[best.x - best.ux * EXIT_TUCK, best.z - best.uz * EXIT_TUCK], [best.x, best.z], ...rest], exit: best };
  }
  return { pts, exit: null };
}

function roadElevation(x: number, z: number, nx: number, nz: number, outer: number, sampleH: HeightFn, join?: RoadJoinContext): number {
  const hTri = Math.max(sampleH(x, z), sampleH(x - nx * outer, z - nz * outer), sampleH(x + nx * outer, z + nz * outer));
  const base = GROUND_Y + hTri + 0.28;
  if (!join?.groundOffset) return base;
  const [ml, mr, mn, mf] = join.bounds;
  const cx = Math.max(ml, Math.min(mr, x)), cz = Math.max(mn, Math.min(mf, z));
  const dist = Math.hypot(x - cx, z - cz);
  if (dist >= EXIT_SEAM_BLEND) return base;
  const t = dist / EXIT_SEAM_BLEND, blend = t * t * (3 - 2 * t);
  const seamY = WAY_Y + join.groundOffset(cx, cz) + 0.08;
  const target = seamY + (base - seamY) * blend;
  return Math.max(target, GROUND_Y + hTri + 0.22);
}

const shade = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k];

function wallQuad(sink: BackdropSink, a: [number, number], b: [number, number], y0: number, y1: number, color: Rgb): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  const col = shade(color, wallLight(dz / len, -dx / len));
  sink.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col);
}

export function rotBox(
  sink: BackdropSink,
  cx: number,
  cz: number,
  baseY: number,
  w: number,
  d: number,
  h: number,
  yaw: number,
  wall: Rgb,
  top: Rgb,
): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const hw = w * 0.5, hd = d * 0.5;
  const pt = (lx: number, lz: number): [number, number] => [cx + lx * c - lz * s, cz + lx * s + lz * c];
  const ring: [number, number][] = [pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)];
  wallQuad(sink, ring[0]!, ring[1]!, baseY, baseY + h, wall);
  wallQuad(sink, ring[1]!, ring[2]!, baseY, baseY + h, wall);
  wallQuad(sink, ring[2]!, ring[3]!, baseY, baseY + h, wall);
  wallQuad(sink, ring[3]!, ring[0]!, baseY, baseY + h, wall);
  sink.quad(
    [ring[0]![0], baseY + h, ring[0]![1]],
    [ring[3]![0], baseY + h, ring[3]![1]],
    [ring[2]![0], baseY + h, ring[2]![1]],
    [ring[1]![0], baseY + h, ring[1]![1]],
    top,
  );
}

export function pitchedRoof(
  sink: BackdropSink,
  cx: number,
  cz: number,
  eaveY: number,
  w: number,
  d: number,
  rise: number,
  yaw: number,
  roof: Rgb,
  gable: Rgb,
): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const hw = w * 0.52, hd = d * 0.52;
  const pt = (lx: number, lz: number, y: number): [number, number, number] => [
    cx + lx * c - lz * s, y, cz + lx * s + lz * c,
  ];
  const alongX = w >= d;
  if (alongX) {
    const a = pt(-hw, -hd, eaveY), b = pt(hw, -hd, eaveY), cc = pt(hw, hd, eaveY), dd = pt(-hw, hd, eaveY);
    const r0 = pt(-hw, 0, eaveY + rise), r1 = pt(hw, 0, eaveY + rise);
    sink.quad(a, b, r1, r0, roof);
    sink.quad(cc, dd, r0, r1, roof);
    sink.triangle(dd, a, r0, gable);
    sink.triangle(b, cc, r1, gable);
  } else {
    const a = pt(-hw, -hd, eaveY), b = pt(hw, -hd, eaveY), cc = pt(hw, hd, eaveY), dd = pt(-hw, hd, eaveY);
    const r0 = pt(0, -hd, eaveY + rise), r1 = pt(0, hd, eaveY + rise);
    sink.quad(dd, a, r0, r1, roof);
    sink.quad(b, cc, r1, r0, roof);
    sink.triangle(a, b, r0, gable);
    sink.triangle(cc, dd, r1, gable);
  }
}

export function drawRoad(sink: BackdropSink, road: readonly number[], sampleH: HeightFn, exits: readonly BoundaryExit[], join?: RoadJoinContext): void {
  if (road.length < 5) return;
  const halfW = (road[0] ?? 18) * 0.05;
  const { pts: aligned, exit: joinExit } = alignRoadPoints(road, exits, join?.bounds);
  if (aligned.length < 2) return;
  // Subdivide finely so road chords hug triangulated horizon hills without dipping underground.
  const samples: [number, number][] = [aligned[0]!];
  for (let i = 0; i + 1 < aligned.length; i++) {
    const [x0, z0] = aligned[i]!, [x1, z1] = aligned[i + 1]!;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-3) continue;
    const cuts = Math.max(1, Math.ceil(len / MAX_ROAD_SEG));
    for (let k = 1; k <= cuts; k++) samples.push([x0 + (x1 - x0) * (k / cuts), z0 + (z1 - z0) * (k / cuts)]);
  }
  const n = samples.length;
  if (n < 2) return;
  // The carriageway takes the gate way width at the snapped exit and eases to its own width over EXIT_WIDTH_TAPER.
  const hw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!joinExit) { hw[i] = halfW; continue; }
    const d = i === 0 ? 0 : Math.hypot(samples[i]![0] - joinExit.x, samples[i]![1] - joinExit.z);
    const t = Math.min(1, d / EXIT_WIDTH_TAPER);
    hw[i] = joinExit.halfW + (halfW - joinExit.halfW) * t * t * (3 - 2 * t);
  }
  const kerbOf = (w: number): number => Math.min(0.45, w * 0.25);
  const segNx = new Float64Array(n - 1), segNz = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = samples[i + 1]![0] - samples[i]![0], dz = samples[i + 1]![1] - samples[i]![1];
    const len = Math.hypot(dx, dz) || 1;
    segNx[i] = -dz / len;
    segNz[i] = dx / len;
  }
  const mx = new Float64Array(n), mz = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let nx = i === 0 ? segNx[0]! : i === n - 1 ? segNx[n - 2]! : segNx[i - 1]! + segNx[i]!;
    let nz = i === 0 ? segNz[0]! : i === n - 1 ? segNz[n - 2]! : segNz[i - 1]! + segNz[i]!;
    const len = Math.hypot(nx, nz);
    if (len < 1e-4) { nx = segNx[Math.min(i, n - 2)]!; nz = segNz[Math.min(i, n - 2)]!; }
    else {
      nx /= len; nz /= len;
      if (i > 0 && i < n - 1) {
        const miter = Math.min(1.6, 1 / Math.max(0.5, nx * segNx[i]! + nz * segNz[i]!));
        nx *= miter; nz *= miter;
      }
    }
    mx[i] = nx; mz[i] = nz;
    ys[i] = roadElevation(samples[i]![0], samples[i]![1], nx, nz, hw[i]! + kerbOf(hw[i]!), sampleH, join);
  }
  // Lift any segment whose chord midpoint would skim a convex terrain ridge between samples.
  for (let i = 0; i < n - 1; i++) {
    const cx = (samples[i]![0] + samples[i + 1]![0]) * 0.5, cz = (samples[i]![1] + samples[i + 1]![1]) * 0.5;
    const midY = roadElevation(cx, cz, segNx[i]!, segNz[i]!, (hw[i]! + hw[i + 1]!) * 0.5 + kerbOf((hw[i]! + hw[i + 1]!) * 0.5), sampleH, join);
    const chordY = (ys[i]! + ys[i + 1]!) * 0.5;
    if (midY > chordY) { const lift = midY - chordY; ys[i]! += lift; ys[i + 1]! += lift; }
  }
  for (let i = 0; i < n - 1; i++) {
    const [ax, az] = samples[i]!, [bx, bz] = samples[i + 1]!;
    const anx = mx[i]!, anz = mz[i]!, bnx = mx[i + 1]!, bnz = mz[i + 1]!;
    const ya = ys[i]!, yb = ys[i + 1]!;
    const wa = hw[i]!, wb = hw[i + 1]!, oa = wa + kerbOf(wa), ob = wb + kerbOf(wb);
    const aL: [number, number, number] = [ax - anx * wa, ya, az - anz * wa];
    const bL: [number, number, number] = [bx - bnx * wb, yb, bz - bnz * wb];
    const bR: [number, number, number] = [bx + bnx * wb, yb, bz + bnz * wb];
    const aR: [number, number, number] = [ax + anx * wa, ya, az + anz * wa];
    sink.quad(aL, bL, bR, aR, ROAD_DARK);
    // Grounded stone kerb embankments flanking the carriageway down into the horizon terrain.
    const aLo = [ax - anx * oa, Math.min(ya - 0.14, GROUND_Y + sampleH(ax - anx * oa, az - anz * oa) - 0.2), az - anz * oa] as const;
    const bLo = [bx - bnx * ob, Math.min(yb - 0.14, GROUND_Y + sampleH(bx - bnx * ob, bz - bnz * ob) - 0.2), bz - bnz * ob] as const;
    const aRo = [ax + anx * oa, Math.min(ya - 0.14, GROUND_Y + sampleH(ax + anx * oa, az + anz * oa) - 0.2), az + anz * oa] as const;
    const bRo = [bx + bnx * ob, Math.min(yb - 0.14, GROUND_Y + sampleH(bx + bnx * ob, bz + bnz * ob) - 0.2), bz + bnz * ob] as const;
    sink.quad(aLo, bLo, [bL[0], yb - 0.02, bL[2]], [aL[0], ya - 0.02, aL[2]], ROAD_KERB);
    sink.quad([aR[0], ya - 0.02, aR[2]], [bR[0], yb - 0.02, bR[2]], bRo, aRo, ROAD_KERB);
  }
}

function drawPeristyleVilla(
  sink: BackdropSink,
  x: number,
  z: number,
  baseY: number,
  w: number,
  d: number,
  h: number,
  yaw: number,
): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const skirt = 1.6;
  const wall = WALL_WARM, roof = ROOF_TERRA;
  // Terrace plinth + green courtyard floor.
  rotBox(sink, x, z, baseY - skirt, w, d, skirt + 0.35, yaw, WALL_STONE, COURT_GREEN);
  const wing = Math.max(2.2, Math.min(w, d) * 0.26);
  const roofH = Math.max(0.7, h * 0.35);
  const offset = (lx: number, lz: number): [number, number] => [x + lx * c - lz * s, z + lx * s + lz * c];
  // North and south wings.
  for (const sign of [-1, 1]) {
    const [wx, wz] = offset(0, sign * (d * 0.5 - wing * 0.5));
    rotBox(sink, wx, wz, baseY + 0.25, w, wing, h, yaw, wall, roof);
    pitchedRoof(sink, wx, wz, baseY + 0.25 + h, w, wing, roofH, yaw, roof, wall);
  }
  // East and west wings spanning between north and south.
  const innerD = Math.max(1.5, d - wing * 2);
  for (const sign of [-1, 1]) {
    const [wx, wz] = offset(sign * (w * 0.5 - wing * 0.5), 0);
    rotBox(sink, wx, wz, baseY + 0.25, wing, innerD, h * 0.88, yaw, WALL_OCHRE, ROOF_DARK);
    pitchedRoof(sink, wx, wz, baseY + 0.25 + h * 0.88, wing, innerD, roofH * 0.85, yaw, ROOF_DARK, WALL_OCHRE);
  }
}

export function drawItem(
  sink: BackdropSink,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  yaw: number,
  kind: number,
  sampleH: HeightFn,
): void {
  const groundY = GROUND_Y + sampleH(x, z);
  const skirt = 1.4;
  if (kind === 0) {
    // Villa rustica / farmstead block with terracotta pitched roof.
    const wall = ((Math.round(x + z) & 1) === 0) ? WALL_WARM : WALL_OCHRE;
    const roof = ((Math.round(x) & 1) === 0) ? ROOF_TERRA : ROOF_DARK;
    rotBox(sink, x, z, groundY - skirt, w, d, h + skirt, yaw, wall, roof);
    pitchedRoof(sink, x, z, groundY + h, w, d, Math.max(0.65, h * 0.38), yaw, roof, wall);
  } else if (kind === 1) {
    drawPeristyleVilla(sink, x, z, groundY, w, d, h, yaw);
  } else if (kind === 2) {
    // Funerary tomb monument / exedra: stepped travertine plinth + chamber + cap.
    rotBox(sink, x, z, groundY - skirt, w * 1.15, d * 1.15, h * 0.32 + skirt, yaw, TOMB_CAP, TOMB_CAP);
    rotBox(sink, x, z, groundY + h * 0.3, w * 0.85, d * 0.85, h * 0.52, yaw, TOMB_STONE, TOMB_STONE);
    rotBox(sink, x, z, groundY + h * 0.82, w * 0.55, d * 0.55, h * 0.24, yaw, TOMB_CAP, TOMB_STONE);
  } else if (kind === 3) {
    // Port quay / horrea warehouse / timber pier.
    if (h < 1.2) {
      rotBox(sink, x, z, groundY - skirt, w, d, h + skirt, yaw, d < w * 0.35 ? TIMBER : QUAY_STONE, d < w * 0.35 ? TIMBER : QUAY_STONE);
    } else {
      rotBox(sink, x, z, groundY - skirt, w, d, h + skirt, yaw, WALL_STONE, ROOF_TERRA);
      pitchedRoof(sink, x, z, groundY + h, w, d, Math.max(0.7, h * 0.32), yaw, ROOF_TERRA, WALL_STONE);
    }
  } else if (kind === 4) {
    // Moored Roman river barge / merchant boat sitting on the water surface.
    const wy = GROUND_Y + Math.max(0.2, sampleH(x, z)) + 0.08;
    rotBox(sink, x, z, wy, w, d, h * 0.55, yaw, BARGE_HULL, TIMBER);
    rotBox(sink, x, z, wy + h * 0.52, w * 0.56, d * 0.72, h * 0.55, yaw, BARGE_CANOPY, BARGE_CANOPY);
  } else if (kind === 5) {
    // Vineyard trellis row (continuous low vine hedge over timber stakes).
    const green = ((Math.round(x * 0.2 + z * 0.2) & 1) === 0) ? VINE_GREEN : VINE_LIGHT;
    rotBox(sink, x, z, groundY - 0.3, w, d, h + 0.3, yaw, green, green);
  } else if (kind === 6) {
    // Olive / orchard tree: short trunk + broad Mediterranean olive canopy.
    rotBox(sink, x, z, groundY - 0.4, w * 0.24, d * 0.24, h * 0.42 + 0.4, yaw, TIMBER, TIMBER);
    rotBox(sink, x, z, groundY + h * 0.38, w, d, h * 0.62, yaw, OLIVE_GREEN, OLIVE_GREEN);
  } else if (kind === 7) {
    // Tall columnar Mediterranean cypress (two tapered tiers for silhouette clarity).
    rotBox(sink, x, z, groundY - 0.4, w, d, h * 0.62 + 0.4, yaw, CYPRESS_GREEN, CYPRESS_GREEN);
    rotBox(sink, x, z, groundY + h * 0.58, w * 0.62, d * 0.62, h * 0.44, yaw, CYPRESS_GREEN, CYPRESS_GREEN);
  }
}

const ITEMS_PER_STEP = 150;

/** Builds a single static 6-float vertex buffer for all distant countryside roads, villas, tombs, ports and rows. */
export function buildHorizonStructures(features: CityHorizonFeaturesFile, sampleH: HeightFn, join?: RoadJoinContext): Float32Array {
  return finishSteps(buildHorizonStructuresInSteps(features, sampleH, join));
}

/** Builds distant countryside structures across yielded steps so no single frame stalls. */
export function* buildHorizonStructuresInSteps(features: CityHorizonFeaturesFile, sampleH: HeightFn, join?: RoadJoinContext): WorkSteps<Float32Array> {
  const sink = new BackdropSink(1 << 16);
  const exits = join ? collectBoundaryExits(join) : [];
  for (let i = 0; i < features.roads.length; i++) {
    drawRoad(sink, features.roads[i]!, sampleH, exits, join);
    if (i % 12 === 11) yield;
  }
  const items = features.items;
  let count = 0;
  for (let i = 0; i + 6 < items.length; i += 7) {
    const x = items[i]!, z = items[i + 1]!;
    const w = items[i + 2]! * 0.1, d = items[i + 3]! * 0.1, h = items[i + 4]! * 0.1;
    const yaw = items[i + 5]! * 0.01, kind = items[i + 6]!;
    drawItem(sink, x, z, w, d, h, yaw, kind, sampleH);
    if (++count % ITEMS_PER_STEP === 0) yield;
  }
  return sink.result();
}
