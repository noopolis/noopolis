// A building's real roof, baked from a 3D building model (the 3D BAG's LoD2.2 roofs, scripts/city-map-bake-roofs.ts)
// as a few pieces: each piece is a set of roof planes whose lowest over a point is the roof there (a gable is two
// planes, a hip four, a mansard four steep ones and its flat top), standing over the whole footprint or over a convex
// region of it (a dormer, a raised wing, a penthouse set back). The roof over a point is the highest piece there, or
// the flat `base` where the pieces leave the footprint uncovered. Heights are in units above the building's ground.
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

/** A city's baked roofs, packages/registry/cities/<id>/roofs.json beside its map (scripts/city-map-bake-roofs.ts): the
 *  credit the model's licence asks for, the buildings with a real roof (delta-coded indices into the map's buildings)
 *  and each one's roof in their order, as `readRoofModel` reads it. */
export interface CityRoofsFile { attribution: string; buildings: number[]; data: number[] }

/** A roof plane: its height `h` over (x, z), rising `gx` and `gz` a unit along x and z. */
export interface RoofPlane { h: number; x: number; z: number; gx: number; gz: number }
/** Planes whose lowest is the roof, over the whole footprint or within a convex region (counter-clockwise). */
export interface RoofPiece { planes: RoofPlane[]; region?: Point2[] }
export interface RoofModel {
  pieces: RoofPiece[];
  // A flat roof under the pieces where they leave the footprint uncovered, or 0 when they cover it all.
  base: number;
}

// The file's heights are in decimetres.
const DM = 10 * CITY_UNIT;
// A point this near a region's edge (units) counts as inside it.
const EDGE = 1e-3;

export const planeAt = (p: RoofPlane, x: number, z: number): number => p.h + p.gx * (x - p.x) + p.gz * (z - p.z);

const lowest = (planes: readonly RoofPlane[], x: number, z: number): number => {
  let h = Infinity;
  for (const p of planes) h = Math.min(h, planeAt(p, x, z));
  return h;
};

// Each region's edges as start point and unit direction, worked out once.
const edgesOf = new WeakMap<readonly Point2[], Float64Array>();
function regionEdges(region: readonly Point2[]): Float64Array {
  let edges = edgesOf.get(region);
  if (edges) return edges;
  edges = new Float64Array(region.length * 4);
  region.forEach((a, i) => {
    const b = region[(i + 1) % region.length]!, ex = b[0] - a[0], ez = b[1] - a[1], length = Math.hypot(ex, ez) || 1;
    edges!.set([a[0], a[1], ex / length, ez / length], i * 4);
  });
  edgesOf.set(region, edges);
  return edges;
}

/** Whether (x, z) lies in a convex region counter-clockwise in x/z (a positive shoelace, the inside left of each edge). */
export function inRegion(region: readonly Point2[], x: number, z: number, slack = EDGE): boolean {
  const edges = regionEdges(region);
  for (let i = 0; i < edges.length; i += 4) if (edges[i + 2]! * (z - edges[i + 1]!) - edges[i + 3]! * (x - edges[i]!) < -slack) return false;
  return true;
}

/** A piece's roof over (x, z), or -Infinity outside its region. */
export const pieceAt = (piece: RoofPiece, x: number, z: number): number =>
  piece.region && !inRegion(piece.region, x, z) ? -Infinity : lowest(piece.planes, x, z);

/** The roof over (x, z), in units above the building's ground. */
export function roofHeight(model: RoofModel, x: number, z: number): number {
  let h = model.base > 0 ? model.base : -Infinity;
  for (const piece of model.pieces) h = Math.max(h, pieceAt(piece, x, z));
  return Number.isFinite(h) ? h : model.base;
}

/** The highest and lowest the roof stands over a footprint's corners and folds. */
export function roofRange(model: RoofModel, rings: readonly (readonly Point2[])[]): [low: number, high: number] {
  const kept = rangeOf.get(model);
  if (kept?.rings === rings) return kept.range;
  const range = rangeOver(model, rings);
  rangeOf.set(model, { rings, range });
  return range;
}
const rangeOf = new WeakMap<RoofModel, { rings: readonly (readonly Point2[])[]; range: [number, number] }>();

function rangeOver(model: RoofModel, rings: readonly (readonly Point2[])[]): [low: number, high: number] {
  let low = Infinity, high = -Infinity;
  // Each run of the walls' roof line read as the walls read it, so both sides of a step count.
  for (const ring of rings) ring.forEach((a, i) => {
    const points = roofBreaks(model, a, ring[(i + 1) % ring.length]!);
    for (let k = 0; k + 1 < points.length; k++) for (const h of runHeights(model, points[k]!, points[k + 1]!)) [low, high] = [Math.min(low, h), Math.max(high, h)];
  });
  // Ridges and peaks inside the footprint: where three planes of a piece meet, or a plane's highest corner of a region.
  for (const piece of model.pieces) for (const p of piece.region ?? []) {
    const h = roofHeight(model, p[0], p[1]);
    if (Number.isFinite(h)) high = Math.max(high, h);
  }
  for (const piece of model.pieces) {
    const n = piece.planes.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
      const p = meet(piece.planes[i]!, piece.planes[j]!, piece.planes[k]!);
      if (p && rings.length && inside(rings, p)) high = Math.max(high, roofHeight(model, p[0], p[1]));
    }
  }
  return [Number.isFinite(low) ? low : model.base, Number.isFinite(high) ? high : model.base];
}

// Where three planes meet, if they do.
function meet(a: RoofPlane, b: RoofPlane, c: RoofPlane): Point2 | undefined {
  // h_a(x, z) = h_b(x, z) = h_c(x, z): two linear equations in x and z.
  const row = (p: RoofPlane, q: RoofPlane): [number, number, number] =>
    [p.gx - q.gx, p.gz - q.gz, (q.h - q.gx * q.x - q.gz * q.z) - (p.h - p.gx * p.x - p.gz * p.z)];
  const [a1, b1, c1] = row(a, b), [a2, b2, c2] = row(a, c), det = a1 * b2 - a2 * b1;
  return Math.abs(det) < 1e-9 ? undefined : [(c1 * b2 - c2 * b1) / det, (a1 * c2 - a2 * c1) / det];
}

function inside(rings: readonly (readonly Point2[])[], [x, z]: Point2): boolean {
  let hit = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** The roof over `rings` as seen from afar: its largest piece over the whole footprint when that piece covers at least
 *  `main` of it, else only the pieces over at least `share` of it, so dormers and small set-backs drop out. What a
 *  piece carried over the whole footprint or one left bare falls to stops on a base at the real roof's lowest. */
export function simplerRoof(model: RoofModel, rings: readonly (readonly Point2[])[], main: number, share: number): RoofModel {
  const kept = simpler.get(model);
  if (kept) return kept;
  const outer = rings[0] ?? [], area = Math.abs(shoelace(outer));
  const size = (piece: RoofPiece): number => piece.region ? Math.abs(shoelace(piece.region)) : area;
  const sizes = model.pieces.map(size), most = Math.max(...sizes);
  let far = model;
  if (most >= main * area) far = { base: 0, pieces: [{ planes: model.pieces[sizes.indexOf(most)]!.planes }] };
  else {
    const pieces = model.pieces.filter((_, i) => sizes[i]! >= share * area);
    if (pieces.length < model.pieces.length) far = { ...model, pieces };
  }
  const low = roofRange(model, rings)[0];
  if (far !== model && far.base < low && roofRange(far, rings)[0] < Math.max(low - FLOOR, 0)) far = { ...far, base: Math.max(low, 0.1) };
  simpler.set(model, far);
  return far;
}
const simpler = new WeakMap<RoofModel, RoofModel>();
// How far (units) a roof carried on may fall below the real one's lowest before a base stops it.
const FLOOR = 0.15;

function shoelace(ring: readonly Point2[]): number {
  let sum = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]!; sum += p[0] * q[1] - q[0] * p[1]; });
  return sum / 2;
}

/** The segment from a to b split wherever the roof over it may fold or step: where two planes cross over it or one
 *  crosses the base, and where it crosses a region's edge. Each piece between two neighbours is one straight run of the roof (or a step's side). */
export function roofBreaks(model: RoofModel, a: Point2, b: Point2): Point2[] {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, cuts: number[] = [];
  const planes = planesOf(model);
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
    const p = planes[i]!, q = planes[j]!;
    const d0 = planeAt(p, a[0], a[1]) - planeAt(q, a[0], a[1]), d1 = planeAt(p, b[0], b[1]) - planeAt(q, b[0], b[1]);
    if (d0 * d1 < 0) cuts.push(d0 / (d0 - d1));
  }
  // And where a plane rises out of the flat base.
  if (model.base > 0) for (const p of planes) {
    const d0 = planeAt(p, a[0], a[1]) - model.base, d1 = planeAt(p, b[0], b[1]) - model.base;
    if (d0 * d1 < 0) cuts.push(d0 / (d0 - d1));
  }
  for (const { region } of model.pieces) region?.forEach((r, i) => {
    const s = region[(i + 1) % region.length]!, ex = s[0] - r[0], ez = s[1] - r[1], det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) return;
    const t = ((r[0] - a[0]) * ez - (r[1] - a[1]) * ex) / det, u = ((r[0] - a[0]) * dz - (r[1] - a[1]) * dx) / det;
    if (u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((p, q) => p - q);
  const ts = [0];
  for (const t of cuts) if (t > 1e-4 && t < 1 - 1e-4 && t - ts[ts.length - 1]! >= 1e-4) ts.push(t);
  ts.push(1);
  // A lone piece of one or two planes over the whole footprint folds at every crossing.
  const [only] = model.pieces;
  if (model.pieces.length === 1 && !only!.region && only!.planes.length <= 2 && model.base <= 0) return ts.map((t) => [a[0] + dx * t, a[1] + dz * t]);
  // Keep only the breaks where the roof line really folds or steps: most crossings are of planes hidden there. Each
  // run is read a hair inside its ends, as runHeights reads it, and the run before is carried on to compare.
  const height = (t: number): number => roofHeight(model, a[0] + dx * t, a[1] + dz * t), nudge = 3 * EDGE / length;
  const out: Point2[] = [a];
  let slope = NaN, end = NaN, inset = 0;
  for (let k = 0; k + 1 < ts.length; k++) {
    const t0 = ts[k]!, t1 = ts[k + 1]!, s = Math.min(nudge, (t1 - t0) / 2), run = (t1 - t0 - 2 * s) * length;
    const h0 = height(t0 + s), h1 = height(t1 - s), next = run > 1e-6 ? (h1 - h0) / run : NaN;
    const straight = k > 0 && Math.abs(next - slope) <= STRAIGHT && Math.abs(end + slope * (inset + s) * length - h0) <= STRAIGHT;
    if (k > 0 && !straight) out.push([a[0] + dx * t0, a[1] + dz * t0]);
    if (!straight) slope = next;
    end = h1;
    inset = s;
  }
  out.push(b);
  return out;
}

// Every plane of a model, gathered once.
const planesOfModel = new WeakMap<RoofModel, RoofPlane[]>();
function planesOf(model: RoofModel): RoofPlane[] {
  let planes = planesOfModel.get(model);
  if (!planes) planesOfModel.set(model, planes = model.pieces.flatMap((piece) => piece.planes));
  return planes;
}

// How far (units, or rise over run) a roof line may bend at a break and still run straight on.
const STRAIGHT = 1e-3;

/** The roof over a run from p to r (one piece of `roofBreaks`): its height at either end, read a hair inside the run
 *  so a step at an end belongs to the run it bounds. */
export function runHeights(model: RoofModel, p: Point2, r: Point2): [number, number] {
  // Past a region edge's slack, and never past the run's middle.
  const t = Math.min(0.5, 3 * EDGE / (Math.hypot(r[0] - p[0], r[1] - p[1]) || 1));
  const at = (q: Point2, toward: Point2): number => roofHeight(model, q[0] + (toward[0] - q[0]) * t, q[1] + (toward[1] - q[1]) * t);
  return [at(p, r), at(r, p)];
}

/** A footprint's own frame: its long axis `u`, `v` across it, and where its box starts and ends along them. Roofs are
 *  written in it, their regions as rectangles of the box, so they take few and small numbers. */
export interface RoofFrame { u: Point2; v: Point2; lo: Point2; hi: Point2 }

// Rectangles snap to this many units, slopes to this rise over run.
export const RECT_STEP = 0.2, SLOPE_STEP = 0.05;

/** A frame point (along u, across v) in the world. */
export const fromFrame = (f: RoofFrame, a: number, b: number): Point2 => [a * f.u[0] + b * f.v[0], a * f.u[1] + b * f.v[1]];

/** Reads one building's roof from the file's numbers at `at` in its footprint's frame; returns the roof (in the world)
 *  and where the next starts. Per building: the base in decimetres (0: none) and the piece count; per piece: its
 *  plane count, its rectangle's length along u in RECT_STEPs (0: the whole footprint, else its start along u, start
 *  across v and width across follow, from the box's corner), then per plane its height in decimetres over the
 *  rectangle's middle and its slopes along u and v in SLOPE_STEPs. */
export function readRoofModel(data: readonly number[], at: number, frame: RoofFrame): [RoofModel, number] {
  let i = at;
  const next = (): number => data[i++] ?? 0;
  const base = next() / DM, pieces: RoofPiece[] = [];
  for (let k = next(); k > 0; k--) {
    const count = next(), length = next() * RECT_STEP;
    let rect = [frame.lo[0], frame.hi[0], frame.lo[1], frame.hi[1]] as const;
    if (length > 0) {
      const u0 = frame.lo[0] + next() * RECT_STEP, v0 = frame.lo[1] + next() * RECT_STEP;
      rect = [u0, u0 + length, v0, v0 + next() * RECT_STEP];
    }
    const [mx, mz] = fromFrame(frame, (rect[0] + rect[1]) / 2, (rect[2] + rect[3]) / 2), planes: RoofPlane[] = [];
    for (let n = count; n > 0; n--) {
      const h = next() / DM, gu = next() * SLOPE_STEP, gv = next() * SLOPE_STEP;
      planes.push({ h, x: mx, z: mz, gx: gu * frame.u[0] + gv * frame.v[0], gz: gu * frame.u[1] + gv * frame.v[1] });
    }
    const region = length > 0 ? [fromFrame(frame, rect[0], rect[2]), fromFrame(frame, rect[1], rect[2]), fromFrame(frame, rect[1], rect[3]),
      fromFrame(frame, rect[0], rect[3])] : undefined;
    pieces.push(region ? { planes, region } : { planes });
  }
  return [{ pieces, base }, i];
}

/** Writes a roof given in its frame (x along u, z across v; regions as rectangles of whole RECT_STEPs from the box's
 *  corner, slopes in whole SLOPE_STEPs) the way `readRoofModel` reads it. */
export function writeRoofModel(model: RoofModel, frame: RoofFrame, out: number[]): void {
  const step = (value: number, size: number): number => Math.round(value / size);
  out.push(Math.round(model.base * DM), model.pieces.length);
  for (const piece of model.pieces) {
    out.push(piece.planes.length);
    const r = piece.region, us = r?.map((p) => p[0]) ?? [frame.lo[0], frame.hi[0]], vs = r?.map((p) => p[1]) ?? [frame.lo[1], frame.hi[1]];
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    if (r) out.push(step(u1 - u0, RECT_STEP), step(u0 - frame.lo[0], RECT_STEP), step(v0 - frame.lo[1], RECT_STEP), step(v1 - v0, RECT_STEP));
    else out.push(0);
    for (const p of piece.planes)
      out.push(Math.round(planeAt(p, (u0 + u1) / 2, (v0 + v1) / 2) * DM), step(p.gx, SLOPE_STEP), step(p.gz, SLOPE_STEP));
  }
}
