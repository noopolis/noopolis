// A real roof (city-map-roof-model.ts) over a footprint as faces: each footprint triangle cut where the planes of a
// piece take over from one another and to the piece's region, lifted onto its plane, and the upright sides where a
// piece stands above the roof beside it (a dormer's cheeks, a raised wing's wall, a penthouse's walls). The walls
// along the footprint are the caller's, up to `roofBreaks` and `runHeights`. Plain geometry over footprint points.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { earClip, keyhole } from "../../../shared/layout/index.ts";
import { inRegion, lowest, piecesIn, planeAt, roofAlong, roofBreaks, type RoofModel, type RoofPiece, type RoofPlane } from "./city-map-roof-model.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface RoofFaces {
  /** A roof triangle on `plane` of `piece` (none: the flat base), wound as the footprint's triangles are. */
  slope(a: Point3, b: Point3, c: Point3, plane: RoofPlane, piece?: RoofPiece): void;
  /** An upright side from p to r, from `lo` up to `hi` at each end, along the region of the piece that stands there. */
  side(p: Point2, r: Point2, lo: readonly [number, number], hi: readonly [number, number], piece: RoofPiece): void;
}

// A flat plane at the roof's base.
const flat = (h: number): RoofPlane => ({ h, x: 0, z: 0, gx: 0, gz: 0 });
// Under this (units) one piece is not hidden by another.
const HIDDEN = 0.02;
// Surveyed faces meet a few centimetres apart: within this (units) their corners take the higher one's height, so the
// roof is one skin without a sliver of wall along every ridge.
const WELD = 0.06;
// Only suppress coincident walls. The bake snaps regions to 0.1 units, so a real step often
// falls less than one grid cell inside the footprint. Its cheek must still close the roof.
export const ROOF_WALL_BAND = 0.001;
// A side narrower than this (units, 5 mm) lies between two breaks a hair apart, where two regions' corners nearly meet:
// it shows nothing, and two such slivers back to back would fold the mesh.
const SLIVER = 0.002;

/** How much light a roof plane catches: flat roofs full, slopes by which way they face. */
export function planeLight(p: RoofPlane): number {
  const n = Math.hypot(p.gx, 1, p.gz), nx = -p.gx / n, ny = 1 / n, nz = -p.gz / n;
  return Math.min(1.04, 0.74 + 0.26 * ny + 0.1 * nx + 0.08 * nz);
}

// The part of a convex polygon where a x + b z + c >= 0.
function keep(points: readonly Point2[], a: number, b: number, c: number): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!, q = points[(i + 1) % points.length]!, sp = a * p[0] + b * p[1] + c, sq = a * q[0] + b * q[1] + c;
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

const area = (points: readonly Point2[]): number => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!, q = points[(i + 1) % points.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum / 2;
};

// A convex polygon cut to a convex region counter-clockwise in x/z (the inside left of each edge).
function toRegion(points: readonly Point2[], region: readonly Point2[]): Point2[] {
  let out: Point2[] = [...points];
  for (let i = 0; i < region.length && out.length >= 3; i++) {
    const a = region[i]!, b = region[(i + 1) % region.length]!, ex = b[0] - a[0], ez = b[1] - a[1];
    out = keep(out, -ez, ex, ez * a[0] - ex * a[1]);
  }
  return out;
}

// Triangles merged across their shared edges while the union stays convex (Hertel and Mehlhorn), counter-clockwise.
export function convexParts(triangles: readonly (readonly Point2[])[]): Point2[][] {
  const parts: (Point2[] | undefined)[] = triangles.map((t) => [...t]), owner = new Map<Point2, Map<Point2, number>>();
  const own = (part: readonly Point2[], k: number): void => part.forEach((a, i) => {
    let to = owner.get(a);
    if (!to) owner.set(a, to = new Map());
    to.set(part[(i + 1) % part.length]!, k);
  });
  parts.forEach((part, k) => own(part!, k));
  for (let k = 0; k < parts.length; k++) {
    for (let i = 0, part = parts[k]; part && i < part.length; i++) {
      const a = part[i]!, b = part[(i + 1) % part.length]!, j = owner.get(b)?.get(a), other = j === undefined || j === k ? undefined : parts[j];
      if (!other) continue;
      // The other part runs b, a, then its own points back to b.
      const at = other.indexOf(b), joined = [...part.slice(i + 1), ...part.slice(0, i + 1)];
      for (let t = 2; t < other.length; t++) joined.push(other[(at + t) % other.length]!);
      if (!convex(joined)) continue;
      parts[j!] = undefined;
      parts[k] = part = joined;
      own(joined, k);
      i = -1;
    }
  }
  return parts.filter((part): part is Point2[] => !!part);
}

function convex(ring: readonly Point2[]): boolean {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, c = ring[(i + 2) % ring.length]!;
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) return false;
  }
  return true;
}

// How near (units) two pieces' roofs stand over a face's corners to count as one plane there.
const COPLANAR = 1e-4;

// The parts of a convex polygon outside a convex region (counter-clockwise), each convex.
function outside(polygon: readonly Point2[], region: readonly Point2[]): Point2[][] {
  const out: Point2[][] = [];
  let rest: Point2[] = [...polygon];
  for (let i = 0; i < region.length && rest.length >= 3; i++) {
    const [ax, az] = region[i]!, [bx, bz] = region[(i + 1) % region.length]!, ex = bx - ax, ez = bz - az, c = ez * ax - ex * az;
    // Inside is left of the edge: -ez x + ex z + c >= 0.
    const part = keep(rest, ez, -ex, -c);
    if (part.length >= 3 && Math.abs(area(part)) >= 1e-6) out.push(part);
    rest = keep(rest, -ez, ex, c);
  }
  return out;
}

// Which plane of a piece is lowest over a point (the first of equals): the plane the roof follows there.
function lowestPlane(piece: RoofPiece, [x, z]: Point2): number {
  let best = 0, low = Infinity;
  piece.planes.forEach((plane, i) => {
    const h = planeAt(plane, x, z);
    if (h < low - 1e-9) [best, low] = [i, h];
  });
  return best;
}

/** The roof's faces over `rings` (outer first, then courtyards), `y` units above the heights the model gives. */
export const drawRoofModel = (model: RoofModel, rings: readonly (readonly Point2[])[], y: number, faces: RoofFaces,
  triangulateCourtyard?: (rings: readonly (readonly Point2[])[]) => [Point2, Point2, Point2][]): void =>
  finishSteps(drawRoofModelInSteps(model, rings, y, faces, triangulateCourtyard));

/** The same, in steps of about STEP_WORK pieces cut or region edges stood up, so a large roof never holds a frame long. */
export function* drawRoofModelInSteps(model: RoofModel, rings: readonly (readonly Point2[])[], y: number, faces: RoofFaces,
  triangulateCourtyard?: (rings: readonly (readonly Point2[])[]) => [Point2, Point2, Point2][]): WorkSteps<void> {
  // One reading of the faces for the whole draw: the upright sides look for a piece among them by itself.
  const { pieces } = model;
  // The footprint in as few convex parts as its triangles merge into, so each is cut once.
  const facesInFootprint = triangulateCourtyard && rings.length > 1 ? triangulateCourtyard(rings) : earClip(keyhole(rings));
  const triangles = convexParts(facesInFootprint), alone = pieces.length === 1 && !pieces[0]!.region && model.base <= 0;
  const order = new Map(pieces.map((piece, i) => [piece, i]));
  const emit = (cell: readonly Point2[], plane: RoofPlane, piece: RoofPiece | undefined): void => {
    // A slope ends where it sinks into the base or the ground: what lies under them is hidden (a lone piece is the roof,
    // down to the ground).
    const ground = piece && !alone ? Math.max(model.base, 0) : 0, sinks = cell.some((p) => planeAt(plane, p[0], p[1]) < ground);
    const polygon = sinks ? keep(cell, plane.gx, plane.gz, plane.h - plane.gx * plane.x - plane.gz * plane.z - ground) : cell;
    if (polygon.length < 3 || Math.abs(area(polygon)) < 1e-4) return;
    // A single higher convex piece must cover every vertex to hide the whole face.
    // Different pieces can hide all corners while leaving the middle exposed.
    const lift = polygon.map((p) => planeAt(plane, p[0], p[1]));
    let parts = [polygon], beside: RoofPiece[] = [];
    if (!alone) {
      const xs = polygon.map((p) => p[0]), zs = polygon.map((p) => p[1]);
      const near = piecesIn(model, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs));
      if (piece?.paint) beside = near.filter((other) => other !== piece);
      if (near.some((other) => other !== piece && polygon.every(([x, z], i) =>
        (!other.region || inRegion(other.region, x, z, 0)) && lift[i]! < lowest(other.planes, x, z) - HIDDEN))) return;
      // Where an earlier piece (or the base) lies in the same plane, it has drawn the roof already: two pieces a seam's
      // closing made overlap would draw it twice, folding the mesh along their shared edges.
      if (piece) {
        if (model.base > 0 && lift.every((h) => Math.abs(h - model.base) < COPLANAR)) return;
        const index = order.get(piece)!;
        for (const other of near) if (order.get(other)! < index && polygon.every(([x, z], i) => Math.abs(lowest(other.planes, x, z) - lift[i]!) < COPLANAR)) {
          if (!other.region) return;
          parts = parts.flatMap((part) => outside(part, other.region!));
        }
      }
    }
    for (const part of parts) {
      const at = (i: number): Point3 => [part[i]![0], y + welded(beside, part[i]!, planeAt(plane, ...part[i]!)), part[i]![1]];
      // Clipping and merging can leave three collinear corners in the fan. A zero-area
      // triangle can flip when its coordinates round to Float32 in the backdrop.
      const a = at(0);
      for (let i = 1; i + 1 < part.length; i++) {
        const b = at(i), c = at(i + 1);
        const cross = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (Math.abs(cross) > 1e-9) faces.slope(a, b, c, plane, piece);
      }
    }
  };
  let work = 0;
  for (const triangle of triangles) {
    if (model.base > 0) emit(triangle, flat(model.base), undefined);
    // Only the pieces whose boxes meet the triangle's can cover any of it.
    const xs = triangle.map((p) => p[0]), zs = triangle.map((p) => p[1]);
    for (const piece of piecesIn(model, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs))) {
      if (++work >= STEP_WORK) { work = 0; yield; }
      const region = piece.region, whole = !region || triangle.every((p) => inRegion(region, p[0], p[1], 0));
      const cut = whole ? triangle : toRegion(triangle, region);
      if (cut.length < 3) continue;
      // Most triangles lie under one plane of the piece: no cutting then.
      const under = lowestPlane(piece, cut[0]!);
      if (cut.every((p) => lowestPlane(piece, p) === under)) {
        emit(cut, piece.planes[under]!, piece);
        continue;
      }
      piece.planes.forEach((plane, i) => {
        // Where this plane is the lowest of its piece (ties go to the first).
        let cell: Point2[] = cut;
        piece.planes.forEach((other, j) => {
          if (j === i || cell.length < 3) return;
          // other - plane >= 0, written as a x + b z + c.
          const a = other.gx - plane.gx, b = other.gz - plane.gz;
          const c = (other.h - other.gx * other.x - other.gz * other.z) - (plane.h - plane.gx * plane.x - plane.gz * plane.z);
          cell = keep(cell, a, b, j < i ? c - 1e-6 : c);
        });
        emit(cell, plane, piece);
      });
    }
  }
  for (const piece of pieces) if (piece.region) {
    work = yield* sides(model, piece, piece.region, rings, y, faces, work);
  }
}
// About a third of a millisecond of a large roof's work: pieces cut to the footprint's parts, or region edges stood up.
const STEP_WORK = 64;
// A run of an upright side, read against the roof beside it, costs as much as this many of them.
const SIDE_WORK = 4;

const welded = (beside: readonly RoofPiece[], [x, z]: Point2, own: number): number => beside.reduce((high, { region, planes }) => {
  const h = lowest(planes, x, z);
  return h > high && h - own < WELD && (!region || inRegion(region, x, z)) ? h : high;
}, own);

// The upright sides along a piece's region edges inside the footprint, where it stands above the roof beside it.
// Pauses whenever `work` reaches STEP_WORK, and hands on the rest.
function* sides(model: RoofModel, piece: RoofPiece, region: readonly Point2[], rings: readonly (readonly Point2[])[], y: number,
  faces: RoofFaces, work: number): Generator<void, number, void> {
  const least = piece.paint ? WELD : HIDDEN;
  for (const [i, a] of region.entries()) {
    const b = region[(i + 1) % region.length]!, ex = b[0] - a[0], ez = b[1] - a[1], length = Math.hypot(ex, ez);
    if (++work >= STEP_WORK) { work = 0; yield; }
    if (length < 1e-3) continue;
    // Outward is to the right of a counter-clockwise edge.
    const nx = ez / length, nz = -ex / length;
    for (const [p, r] of withinFootprint(a, b, rings, [nx, nz])) {
      // The piece's own height along its region's edge: read off its planes, as a corner may fall just past the region.
      const inner = (q: Point2): number => lowest(piece.planes, q[0], q[1]);
      const points = sideBreaks(model, piece, p, r, nx * 2e-3, nz * 2e-3);
      if ((work += points.length * SIDE_WORK) >= STEP_WORK) { work = 0; yield; }
      // Runs that carry straight on (both their foot and their top) draw as one side.
      let run: { s: Point2; t: Point2; lo: [number, number]; hi: [number, number] } | undefined;
      const flush = (): void => {
        if (run && Math.hypot(run.t[0] - run.s[0], run.t[1] - run.s[1]) >= SLIVER) faces.side(run.s, run.t, run.lo, run.hi, piece);
        run = undefined;
      };
      for (let k = 0; k + 1 < points.length; k++) {
        const s = points[k]!, t = points[k + 1]!;
        // A plane sunk below the base or the ground there ends on it, as its slope does.
        const sunk = Math.max(model.base, 0), hi = [Math.max(inner(s), sunk), Math.max(inner(t), sunk)] as const;
        // The roof beside: the pieces across the run's middle, read at both ends (meetWalls closes the seams a fit
        // leaves, so where none stands there the side reaches down to the base).
        const [lowS, lowT] = roofAlong(model, piece, [(s[0] + t[0]) / 2 + nx * 2e-3, (s[1] + t[1]) / 2 + nz * 2e-3], s, t);
        // A side stands on the roof beside it, never below the base or the ground, and shows only where it rises.
        const floor = (h: number, top: number): number => Math.min(Math.max(Number.isFinite(h) ? h : top, model.base, 0), top);
        const foot: [number, number] = [y + floor(lowS, hi[0]), y + floor(lowT, hi[1])], top: [number, number] = [y + hi[0], y + hi[1]];
        if (!(top[0] > foot[0] + least || top[1] > foot[1] + least)) { flush(); continue; }
        if (run && straightOn(run.s, s, t, run.lo, foot) && straightOn(run.s, s, t, run.hi, top)) [run.t, run.lo[1], run.hi[1]] = [t, foot[1], top[1]];
        else { flush(); run = { s, t, lo: foot, hi: top }; }
      }
      flush();
    }
  }
  return work;
}

// The breaks along a piece's side from p to r, in order from p: where the piece's own planes cross (or cross the
// base it ends on) and where the roof beside it (read `ox`, `oz` across) folds or steps, so the side's top follows the
// piece and its foot steps where that roof steps rather than slanting from one end's height to the other's.
function sideBreaks(model: RoofModel, piece: RoofPiece, p: Point2, r: Point2, ox: number, oz: number): Point2[] {
  const dx = r[0] - p[0], dz = r[1] - p[1], length2 = dx * dx + dz * dz || 1;
  const along = (q: Point2): number => ((q[0] - p[0]) * dx + (q[1] - p[1]) * dz) / length2;
  const levels = [...piece.planes.map((plane) => (q: Point2): number => planeAt(plane, q[0], q[1])), () => Math.max(model.base, 0)], own: number[] = [];
  levels.forEach((f, i) => levels.slice(i + 1).forEach((g) => {
    const d0 = f(p) - g(p), d1 = f(r) - g(r);
    if (d0 * d1 < 0) own.push(d0 / (d0 - d1));
  }));
  const ts = [0, 1, ...own, ...roofBreaks(model, [p[0] + ox, p[1] + oz], [r[0] + ox, r[1] + oz], true).map((q) => Math.min(1, Math.max(0, along(q))))]
    .sort((a, b) => a - b);
  return ts.filter((t, i) => i === 0 || t - ts[i - 1]! > 1e-6).map((t) => [p[0] + dx * t, p[1] + dz * t]);
}

// Whether heights `next` over s to t carry on the line of heights `was` over a to s.
function straightOn(a: Point2, s: Point2, t: Point2, was: readonly [number, number], next: readonly [number, number]): boolean {
  const before = Math.hypot(s[0] - a[0], s[1] - a[1]), after = Math.hypot(t[0] - s[0], t[1] - s[1]);
  return before > 1e-6 && Math.abs(was[1] - next[0]) < 1e-3 && Math.abs(was[1] + (was[1] - was[0]) * after / before - next[1]) < 1e-3;
}

// The stretches of the segment from a to b that lie inside the footprint, clear of its walls on both sides (across
// `normal`): a side along a wall would only double it, and one just past a wall, across a notch, would stand outside.
function withinFootprint(a: Point2, b: Point2, rings: readonly (readonly Point2[])[], [nx, nz]: Point2): [Point2, Point2][] {
  const dx = b[0] - a[0], dz = b[1] - a[1], cuts = [0, 1];
  const l = Math.min(a[0], b[0]), r = Math.max(a[0], b[0]), n = Math.min(a[1], b[1]), f = Math.max(a[1], b[1]);
  for (const ring of rings) ring.forEach((p, i) => {
    const s = ring[(i + 1) % ring.length]!;
    // A wall whose box misses the segment's cannot cross it.
    if (Math.max(p[0], s[0]) < l || Math.min(p[0], s[0]) > r || Math.max(p[1], s[1]) < n || Math.min(p[1], s[1]) > f) return;
    const ex = s[0] - p[0], ez = s[1] - p[1], det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-12) return;
    const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / det, u = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / det;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((p, q) => p - q);
  const at = (t: number): Point2 => [a[0] + dx * t, a[1] + dz * t], out: [Point2, Point2][] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    if (cuts[k + 1]! - cuts[k]! < 1e-4) continue;
    const [x, z] = at((cuts[k]! + cuts[k + 1]!) / 2);
    if (insideRings(rings, [x, z], nx * ROOF_WALL_BAND, nz * ROOF_WALL_BAND)) out.push([at(cuts[k]!), at(cuts[k + 1]!)]);
  }
  return out;
}

// Whether (x, z) lies inside the footprint, and with an offset (ox, oz) given, the points that far to either side too.
function insideRings(rings: readonly (readonly Point2[])[], [x, z]: Point2, ox = 0, oz = 0): boolean {
  let hit = false, plus = false, minus = false;
  const xp = x + ox, zp = z + oz, xm = x - ox, zm = z - oz;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
    if ((zi > zp) !== (zj > zp) && xp < (xj - xi) * (zp - zi) / (zj - zi) + xi) plus = !plus;
    if ((zi > zm) !== (zj > zm) && xm < (xj - xi) * (zm - zi) / (zj - zi) + xi) minus = !minus;
  }
  return hit && plus && minus;
}
