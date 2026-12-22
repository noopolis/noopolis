// A building's real roof, baked from a 3D building model (the 3D BAG's LoD2.2 roofs, scripts/city-map-bake-roofs.ts)
// as a few pieces: each piece is a set of roof planes whose lowest over a point is the roof there (a gable is two
// planes, a hip four, a mansard four steep ones and its flat top), standing over the whole footprint or over a convex
// region of it (a dormer, a raised wing, a penthouse set back). The roof over a point is the highest piece there, or
// the flat `base` where the pieces leave the footprint uncovered. Heights are in units above the building's ground.
import { CITY_UNIT } from "./city-map-format.ts";
import { farPatchwork } from "./city-map-roof-patchwork.ts";
import type { Point2 } from "./street-path-types.ts";

/** A city's baked roofs, packages/registry/cities/<id>/roofs.json beside its map (scripts/city-map-bake-roofs.ts): the
 *  credit the model's licence asks for, the buildings with a real roof (delta-coded indices into the map's buildings)
 *  and each one's roof in their order, as `readRoofModel` reads it. */
export interface CityRoofsFile { attribution: string; buildings: number[]; data: number[] }

/** A roof plane: its height `h` over (x, z), rising `gx` and `gz` a unit along x and z. */
export interface RoofPlane { h: number; x: number; z: number; gx: number; gz: number }
/** Planes whose lowest is the roof, over the whole footprint or within a convex region (counter-clockwise). */
export interface RoofPiece { planes: RoofPlane[]; region?: Point2[]; paint?: RoofPaint }
/** What a piece is laid with where the roof was surveyed: a cover (shared/three/roof-cover-chunks.ts) and its colour. */
export interface RoofPaint { cover: number; color: readonly [number, number, number] }
export interface RoofModel {
  pieces: RoofPiece[];
  // A raw fit tolerates small sample offsets. After closing rounding seams, the
  // wall must change height at the same edge that clips the rendered roof.
  edgeSlack?: number;
  // A flat roof under the pieces where they leave the footprint uncovered, or 0 when they cover it all.
  base: number;
}

// The file's heights are in decimetres.
const DM = 10 * CITY_UNIT;
// A point this near a region's edge (units) counts as inside it.
const EDGE = 1e-3;
export const FITTED_EDGE = 1e-6;

export const planeAt = (p: RoofPlane, x: number, z: number): number => p.h + p.gx * (x - p.x) + p.gz * (z - p.z);

/** The lowest of some planes over (x, z): a piece's roof there, whether or not its region holds the point. */
export const lowest = (planes: readonly RoofPlane[], x: number, z: number): number => {
  let h = Infinity;
  for (const p of planes) h = Math.min(h, planeAt(p, x, z));
  return h;
};

// Each region's edges as start point and unit direction, worked out once.
const edgesOf = new WeakMap<readonly Point2[], Float64Array>();
export function regionEdges(region: readonly Point2[]): Float64Array {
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
export const pieceAt = (piece: RoofPiece, x: number, z: number, slack = EDGE): number =>
  piece.region && !inRegion(piece.region, x, z, slack) ? -Infinity : lowest(piece.planes, x, z);

// Each piece's region box (left, right, near, far; all space for a whole piece), worked out once per model, so a read
// skips the pieces nowhere near it.
const boxesOf = new WeakMap<RoofModel, Float64Array>();
function pieceBoxes(model: RoofModel): Float64Array {
  let boxes = boxesOf.get(model);
  if (boxes) return boxes;
  boxes = new Float64Array(model.pieces.length * 4);
  model.pieces.forEach(({ region }, i) => {
    const xs = region?.map((p) => p[0]) ?? [], zs = region?.map((p) => p[1]) ?? [];
    boxes!.set(region ? [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] : [-Infinity, Infinity, -Infinity, Infinity], i * 4);
  });
  boxesOf.set(model, boxes);
  return boxes;
}
const meets = (boxes: Float64Array, i: number, l: number, r: number, n: number, f: number): boolean =>
  boxes[i * 4]! <= r && boxes[i * 4 + 1]! >= l && boxes[i * 4 + 2]! <= f && boxes[i * 4 + 3]! >= n;

// The pieces whose boxes reach each cell of a grid CELL units square, and the whole pieces, worked out once per model
// of more than GRIDDED pieces, so a read over a large roof looks at the few pieces near it.
const CELL = 2, GRIDDED = 12;
interface PieceGrid { cells: Map<number, number[]>; whole: number[] }
const gridsOf = new WeakMap<RoofModel, PieceGrid>();
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
function pieceGrid(model: RoofModel): PieceGrid {
  let grid = gridsOf.get(model);
  if (grid) return grid;
  const boxes = pieceBoxes(model), cells = new Map<number, number[]>(), whole: number[] = [];
  model.pieces.forEach(({ region }, i) => {
    if (!region) return void whole.push(i);
    const cell = (v: number): number => Math.floor(v / CELL);
    for (let cx = cell(boxes[i * 4]! - EDGE); cx <= cell(boxes[i * 4 + 1]! + EDGE); cx++)
      for (let cz = cell(boxes[i * 4 + 2]! - EDGE); cz <= cell(boxes[i * 4 + 3]! + EDGE); cz++) {
        const key = cellKey(cx, cz), list = cells.get(key);
        if (list) list.push(i);
        else cells.set(key, [i]);
      }
  });
  gridsOf.set(model, grid = { cells, whole });
  return grid;
}
const NONE: readonly number[] = [];
// Each piece that may stand over (x, z), as an index into the model's pieces.
function forPiecesAt(model: RoofModel, x: number, z: number, each: (i: number) => void, slack = EDGE): void {
  if (model.pieces.length <= GRIDDED) {
    const boxes = pieceBoxes(model);
    for (let i = 0; i < model.pieces.length; i++) if (meets(boxes, i, x - slack, x + slack, z - slack, z + slack)) each(i);
    return;
  }
  const { cells, whole } = pieceGrid(model);
  whole.forEach(each);
  for (const i of cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE) each(i);
}

/** The pieces whose boxes meet the box from l to r and n to f, in order: on a large roof, only those in its grid's cells. */
export const piecesIn = (model: RoofModel, l: number, r: number, n: number, f: number): RoofPiece[] =>
  indicesIn(model, l, r, n, f).map((i) => model.pieces[i]!);
function indicesIn(model: RoofModel, l: number, r: number, n: number, f: number): number[] {
  const boxes = pieceBoxes(model), count = model.pieces.length, out: number[] = [];
  if (count <= GRIDDED || (r - l) * (f - n) > CELL * CELL * count) {
    for (let i = 0; i < count; i++) if (meets(boxes, i, l, r, n, f)) out.push(i);
    return out;
  }
  const { cells, whole } = pieceGrid(model), found = new Set(whole);
  for (let cx = Math.floor(l / CELL); cx <= Math.floor(r / CELL); cx++) for (let cz = Math.floor(n / CELL); cz <= Math.floor(f / CELL); cz++)
    for (const i of cells.get(cellKey(cx, cz)) ?? NONE) found.add(i);
  return [...found].sort((i, j) => i - j).filter((i) => meets(boxes, i, l, r, n, f));
}

/** The roof over (x, z), in units above the building's ground. */
export function roofHeight(model: RoofModel, x: number, z: number): number {
  let h = model.base > 0 ? model.base : -Infinity;
  const slack = model.edgeSlack ?? EDGE;
  forPiecesAt(model, x, z, (i) => { h = Math.max(h, pieceAt(model.pieces[i]!, x, z, slack)); }, slack);
  // A slope fitted over part of a footprint may carry on below the ground at a far corner: the roof stops there.
  return Number.isFinite(h) ? Math.max(h, 0) : model.base;
}

/** The roof beside `skip` along a run from s to t: the pieces whose regions hold the run's middle `m`, read at both
 *  ends, so a piece that meets the run only at an end does not lift it. The base where none holds it. */
export function roofAlong(model: RoofModel, skip: RoofPiece, m: Point2, s: Point2, t: Point2): [number, number] {
  let hs = model.base > 0 ? model.base : -Infinity, ht = hs;
  forPiecesAt(model, m[0], m[1], (i) => {
    const other = model.pieces[i]!;
    if (other === skip || (other.region && !inRegion(other.region, m[0], m[1], 0))) return;
    hs = Math.max(hs, lowest(other.planes, s[0], s[1]));
    ht = Math.max(ht, lowest(other.planes, t[0], t[1]));
  });
  return [hs, ht];
}

/** The piece whose roof stands highest over (x, z), or -1 where only the flat base does. */
export function pieceOver(model: RoofModel, x: number, z: number): number {
  let best = -1, h = model.base > 0 ? model.base : -Infinity;
  forPiecesAt(model, x, z, (i) => {
    const here = pieceAt(model.pieces[i]!, x, z);
    if (here > h + 1e-3) [best, h] = [i, here];
  });
  return best;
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
  if (model.pieces.some((piece) => piece.paint)) far = farPatchwork(model, sizes, area, outer);
  else if (most >= main * area) far = { base: 0, pieces: [{ planes: model.pieces[sizes.indexOf(most)]!.planes }] };
  else {
    const pieces = model.pieces.filter((_, i) => sizes[i]! >= share * area);
    if (pieces.length < model.pieces.length) far = { ...model, pieces };
  }
  const low = roofRange(model, rings)[0];
  if (far !== model && !far.pieces.some((piece) => piece.paint) && far.base < low && roofRange(far, rings)[0] < Math.max(low - FLOOR, 0)) far = { ...far, base: Math.max(low, 0.1) };
  simpler.set(model, far);
  return far;
}
const simpler = new WeakMap<RoofModel, RoofModel>();
// How far (units) a roof carried on may fall below the real one's lowest before a base stops it.
const FLOOR = 0.15;

export function shoelace(ring: readonly Point2[]): number {
  let sum = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]!; sum += p[0] * q[1] - q[0] * p[1]; });
  return sum / 2;
}

/** The segment from a to b split wherever the roof over it may fold or step: where two planes cross over it or one
 *  crosses the base, and where it crosses a region's edge. Each piece between two neighbours is one straight run of the roof (or a step's side). */
export function roofBreaks(model: RoofModel, a: Point2, b: Point2, side = false): Point2[] {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, cuts: number[] = [];
  // Only the pieces near the segment can fold or step the roof over it.
  const boxes = pieceBoxes(model), l = Math.min(a[0], b[0]) - EDGE, r = Math.max(a[0], b[0]) + EDGE;
  const n = Math.min(a[1], b[1]) - EDGE, f = Math.max(a[1], b[1]) + EDGE;
  const nearby = indicesIn(model, l, r, n, f), near = nearby.map((i) => model.pieces[i]!);
  const planes = near.flatMap((piece) => piece.planes.map((plane) => [plane, piece] as const));
  // Where two planes cross over it, if both stand there: each in its own piece's region.
  const holds = (piece: RoofPiece, t: number): boolean => !piece.region || inRegion(piece.region, a[0] + dx * t, a[1] + dz * t, 0.02);
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
    const [p, pp] = planes[i]!, [q, qp] = planes[j]!;
    const d0 = planeAt(p, a[0], a[1]) - planeAt(q, a[0], a[1]), d1 = planeAt(p, b[0], b[1]) - planeAt(q, b[0], b[1]);
    if (d0 * d1 >= 0) continue;
    const t = d0 / (d0 - d1);
    if (holds(pp, t) && holds(qp, t)) cuts.push(t);
  }
  // And where a plane rises out of the flat base, or out of the ground where it has none (roofHeight stops it there).
  const floor = Math.max(model.base, 0);
  for (const [p] of planes) {
    const d0 = planeAt(p, a[0], a[1]) - floor, d1 = planeAt(p, b[0], b[1]) - floor;
    if (d0 * d1 < 0) cuts.push(d0 / (d0 - d1));
  }
  // Clip to the same box and half-planes as roofHeight. At a sharp corner the slack
  // on a grazing edge can reach well beyond the box and start a run on the wrong roof.
  const margin = side ? 0 : model.edgeSlack ?? EDGE;
  for (const k of nearby) {
    const { region } = model.pieces[k]!;
    if (!region) continue;
    let from = 0, to = 1;
    const clip = (d: number, change: number): void => {
      if (change > 0) from = Math.max(from, -d / change);
      else if (change < 0) to = Math.min(to, -d / change);
      else if (d < 0) to = -1;
    };
    clip(a[0] - boxes[k * 4]! + margin, dx);
    clip(boxes[k * 4 + 1]! - a[0] + margin, -dx);
    clip(a[1] - boxes[k * 4 + 2]! + margin, dz);
    clip(boxes[k * 4 + 3]! - a[1] + margin, -dz);
    const edges = regionEdges(region);
    for (let i = 0; from < to && i < edges.length; i += 4) {
      const ex = edges[i + 2]!, ez = edges[i + 3]!;
      clip(ex * (a[1] - edges[i + 1]!) - ez * (a[0] - edges[i]!) + margin, ex * dz - ez * dx);
    }
    if (from < to) cuts.push(from, to);
  }
  cuts.sort((p, q) => p - q);
  const ts = [0];
  for (const t of cuts) if (t > 1e-4 && t < 1 - 1e-4 && t - ts[ts.length - 1]! >= 1e-4) ts.push(t);
  ts.push(1);
  // A lone piece of one or two planes over the whole footprint folds at every crossing.
  const [only] = model.pieces;
  // An upright side needs the folds of the lower roof too, even where the upper roof stays straight.
  if (side || (model.pieces.length === 1 && !only!.region && only!.planes.length <= 2 && model.base <= 0)) return ts.map((t) => [a[0] + dx * t, a[1] + dz * t]);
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
 *  written in it, their regions' corners from the box's corner, so they take few and small numbers. */
export interface RoofFrame { u: Point2; v: Point2; lo: Point2; hi: Point2 }

// Region corners snap to this many units, slopes to this rise over run.
export const REGION_STEP = 0.1, SLOPE_STEP = 0.05;

/** A frame point (along u, across v) in the world. */
export const fromFrame = (f: RoofFrame, a: number, b: number): Point2 => [a * f.u[0] + b * f.v[0], a * f.u[1] + b * f.v[1]];

// The middle of a region's box (in the frame), where its planes' heights are written.
const middle = (corners: readonly Point2[]): Point2 => {
  const us = corners.map((p) => p[0]), vs = corners.map((p) => p[1]);
  return [(Math.min(...us) + Math.max(...us)) / 2, (Math.min(...vs) + Math.max(...vs)) / 2];
};

/** Reads one building's roof from the file's numbers at `at` in its footprint's frame; returns the roof (in the world)
 *  and where the next starts. Per building: the base in decimetres (0: none) and the piece count; per piece: its
 *  plane count, its region's corner count (0: the whole footprint) and its corners counter-clockwise in REGION_STEPs,
 *  the first from the box's corner and each next from the one before, then per plane its height in decimetres over
 *  the middle of the region's box and its slopes along u and v in SLOPE_STEPs. */
export function readRoofModel(data: readonly number[], at: number, frame: RoofFrame, slope = SLOPE_STEP): [RoofModel, number] {
  let i = at;
  const next = (): number => data[i++] ?? 0;
  const base = next() / DM, pieces: RoofPiece[] = [];
  for (let k = next(); k > 0; k--) {
    const count = next(), corners: Point2[] = [];
    let u = frame.lo[0], v = frame.lo[1];
    for (let n = next(); n > 0; n--) corners.push([u += next() * REGION_STEP, v += next() * REGION_STEP]);
    const [mu, mv] = corners.length ? middle(corners) : middle([frame.lo, frame.hi]), [mx, mz] = fromFrame(frame, mu, mv), planes: RoofPlane[] = [];
    for (let n = count; n > 0; n--) {
      const h = next() / DM, gu = next() * slope, gv = next() * slope;
      planes.push({ h, x: mx, z: mz, gx: gu * frame.u[0] + gv * frame.v[0], gz: gu * frame.u[1] + gv * frame.v[1] });
    }
    pieces.push(corners.length ? { planes, region: corners.map(([a, b]) => fromFrame(frame, a, b)) } : { planes });
  }
  return [{ pieces, base }, i];
}

/** Writes a roof given in its frame (x along u, z across v; region corners on whole REGION_STEPs from the box's corner,
 *  slopes in whole SLOPE_STEPs) the way `readRoofModel` reads it. */
export function writeRoofModel(model: RoofModel, frame: RoofFrame, out: number[], slope = SLOPE_STEP): void {
  const step = (value: number, size: number): number => Math.round(value / size);
  out.push(Math.round(model.base * DM), model.pieces.length);
  for (const piece of model.pieces) {
    const corners = piece.region ?? [];
    out.push(piece.planes.length, corners.length);
    let u = 0, v = 0;
    for (const [a, b] of corners) {
      const su = step(a - frame.lo[0], REGION_STEP), sv = step(b - frame.lo[1], REGION_STEP);
      out.push(su - u, sv - v);
      [u, v] = [su, sv];
    }
    const [mu, mv] = corners.length ? middle(corners) : middle([frame.lo, frame.hi]);
    for (const p of piece.planes) out.push(Math.round(planeAt(p, mu, mv) * DM), step(p.gx, slope), step(p.gz, slope));
  }
}
