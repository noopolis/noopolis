// Fits a building's real roof (city-map-roof-model.ts) to the 3D BAG's LoD2.2 roof faces over it. Faces that lie in
// one plane join; then the smallest roof that stays within a hand's breadth of the faces wins: one piece whose lowest
// plane is the roof (gable, hip, mansard, pyramid, flat), its planes taken greedily while they help, else a piece per
// plane, each over the convex hull of its faces, merged where that costs nothing, over a flat base where they leave the
// footprint uncovered. All in the footprint's frame (x along its long axis, z across, city-map-roof-model.ts RoofFrame),
// regions as rectangles of its box and slopes snapped as the file writes them, so what is judged is what ships.
// Units throughout (2.4 m each), heights above the ground.
import { pieceAt, planeAt, RECT_STEP, roofHeight, roofRange, SLOPE_STEP, type RoofModel, type RoofPiece, type RoofPlane } from "../src/worlds/engines/street/layout/city-map-roof-model.ts";

type P = readonly [number, number];
/** A roof face: its outer ring with each corner's height. */
export type Face = readonly (readonly [x: number, z: number, h: number])[];
interface Sample { x: number; z: number; h: number }
interface Cluster { plane: RoofPlane; faces: Face[]; area: number }
export interface Fit { model: RoofModel; bad: number; kind: "single" | "pieces" }

// A sample this far off the faces (units, 0.36 m) is wrong; a roof with no more than ACCEPT of its samples wrong fits.
const OFF = 0.15, ACCEPT = 0.06;

const shoelace = (ring: readonly P[]): number => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i]!, q = ring[(i + 1) % ring.length]!; s += p[0] * q[1] - q[0] * p[1]; }
  return s / 2;
};

function inRing(ring: readonly P[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

// A face's plane by Newell's normal through its centroid, or undefined when it stands upright.
function planeOf(face: Face): RoofPlane | undefined {
  let nx = 0, ny = 0, nz = 0, cx = 0, cz = 0, ch = 0;
  face.forEach(([x, z, h], i) => {
    const [x2, z2, h2] = face[(i + 1) % face.length]!;
    // Normal of (x, h, z) points: y is height.
    nx += (h - h2) * (z + z2);
    ny += (z - z2) * (x + x2);
    nz += (x - x2) * (h + h2);
    [cx, cz, ch] = [cx + x / face.length, cz + z / face.length, ch + h / face.length];
  });
  const n = Math.hypot(nx, ny, nz);
  if (!(n > 0) || Math.abs(ny) / n < 0.17) return undefined;
  const snap = (g: number): number => Math.round(g / SLOPE_STEP) * SLOPE_STEP;
  return { h: ch, x: cx, z: cz, gx: snap(-nx / ny), gz: snap(-nz / ny) };
}

// Points on a grid over the faces with the faces' heights there.
function samplesOf(faces: readonly { face: Face; plane: RoofPlane }[]): Sample[] {
  const total = faces.reduce((s, f) => s + Math.abs(shoelace(f.face.map(([x, z]) => [x, z] as const))), 0);
  const step = Math.max(0.2, Math.sqrt(total / 1500)), out: Sample[] = [];
  for (const { face, plane } of faces) {
    const ring = face.map(([x, z]) => [x, z] as const), before = out.length;
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    for (let x = Math.ceil(Math.min(...xs) / step) * step; x < Math.max(...xs); x += step)
      for (let z = Math.ceil(Math.min(...zs) / step) * step; z < Math.max(...zs); z += step)
        if (inRing(ring, x, z)) out.push({ x, z, h: planeAt(plane, x, z) });
    if (out.length === before) out.push({ x: plane.x, z: plane.z, h: plane.h });
  }
  return out;
}

const badShare = (model: RoofModel, samples: readonly Sample[]): number =>
  samples.reduce((n, s) => n + (Math.abs(roofHeight(model, s.x, s.z) - s.h) > OFF ? 1 : 0), 0) / Math.max(1, samples.length);

// Faces in one plane beside one another join, the largest face's plane theirs.
function clusters(faces: readonly { face: Face; plane: RoofPlane; area: number }[]): Cluster[] {
  const out: Cluster[] = [];
  for (const f of [...faces].sort((a, b) => b.area - a.area)) {
    const near = (c: Cluster): boolean => c.faces.some((g) => g.some(([x, z]) => f.face.some(([u, w]) => Math.hypot(x - u, z - w) < 0.15)));
    const same = out.find((c) => Math.abs(c.plane.gx - f.plane.gx) + Math.abs(c.plane.gz - f.plane.gz) < 0.12 &&
      f.face.every(([x, z, h]) => Math.abs(planeAt(c.plane, x, z) - h) < 0.1) && near(c));
    if (same) { same.faces.push(f.face); same.area += f.area; } else out.push({ plane: f.plane, faces: [f.face], area: f.area });
  }
  return out;
}

// What a number in the file must earn: a roof keeps a number only while it puts this share of its samples right.
const WORTH = 0.003;
const numbers = (m: RoofModel): number => 2 + m.pieces.reduce((n, p) => n + 2 + (p.region ? 3 : 0) + 3 * p.planes.length, 0);
const costOf = (m: RoofModel, samples: readonly Sample[]): number => badShare(m, samples) + WORTH * numbers(m);

// One piece: planes taken greedily, largest first, while each pays for itself.
function single(cs: readonly Cluster[], samples: readonly Sample[]): Fit {
  const pool = cs.slice(0, 16), chosen: RoofPlane[] = [pool[0]!.plane];
  const model = (planes: RoofPlane[]): RoofModel => ({ pieces: [{ planes }], base: 0 });
  let cost = costOf(model(chosen), samples);
  for (;;) {
    let best: RoofPlane | undefined, bestCost = cost;
    for (const c of pool) {
      if (chosen.includes(c.plane)) continue;
      const next = costOf(model([...chosen, c.plane]), samples);
      if (next < bestCost) [best, bestCost] = [c.plane, next];
    }
    if (!best) break;
    chosen.push(best);
    cost = bestCost;
  }
  return { model: model(chosen), bad: badShare(model(chosen), samples), kind: "single" };
}

// The rectangle round some points, grown a little and snapped outward to whole RECT_STEPs from the box's corner `lo`.
function rectOf(points: readonly P[], lo: P): [number, number][] {
  const out = (v: number, o: number, dir: number): number => o + (dir < 0 ? Math.floor : Math.ceil)((v - o + dir * 0.08) / RECT_STEP - dir * 1e-6) * RECT_STEP;
  const u0 = out(Math.min(...points.map((p) => p[0])), lo[0], -1), u1 = out(Math.max(...points.map((p) => p[0])), lo[0], 1);
  const v0 = out(Math.min(...points.map((p) => p[1])), lo[1], -1), v1 = out(Math.max(...points.map((p) => p[1])), lo[1], 1);
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
}
const regionOf = (faces: readonly Face[], lo: P): [number, number][] => rectOf(faces.flatMap((f) => f.map(([x, z]) => [x, z] as const)), lo);
const rectArea = (r: readonly P[]): number => (r[1]![0] - r[0]![0]) * (r[2]![1] - r[1]![1]);

// A piece per plane over its faces' rectangle, merged where the merged piece fits as well, the smallest dropped
// while that costs little, over a flat base where they leave the footprint bare.
function regional(cs: readonly Cluster[], samples: readonly Sample[], footprint: readonly (readonly P[])[], lo: P): Fit {
  let pieces: RoofPiece[] = [];
  for (const c of cs) {
    const whole: RoofPiece = { planes: [c.plane], region: regionOf(c.faces, lo) };
    const over = samples.filter((s) => pieceAt(whole, s.x, s.z) > s.h + OFF).length;
    const within = samples.filter((s) => pieceAt(whole, s.x, s.z) > -Infinity).length;
    if (c.faces.length > 1 && over > 0.1 * within) for (const f of c.faces) pieces.push({ planes: [c.plane], region: regionOf([f], lo) });
    else pieces.push(whole);
  }
  const heights = samples.map((s) => s.h).sort((a, b) => a - b);
  const low = Math.max(0.1, heights[Math.floor(heights.length * 0.05)] ?? 0.1), points = footprintPoints(footprint);
  const model = (list: RoofPiece[]): RoofModel =>
    ({ pieces: list, base: points.some(([x, z]) => list.every((p) => pieceAt(p, x, z) === -Infinity)) ? low : 0 });
  let cost = costOf(model(pieces), samples);
  const accept = (next: RoofPiece[]): boolean => {
    const nextCost = costOf(model(next), samples);
    if (nextCost > cost) return false;
    [pieces, cost] = [next, nextCost];
    return true;
  };
  for (let merged = true; merged && pieces.length > 1;) {
    merged = false;
    for (let i = 0; i < pieces.length && !merged; i++) for (let j = i + 1; j < pieces.length && !merged; j++) {
      const a = pieces[i]!, b = pieces[j]!;
      const joined: RoofPiece = { planes: [...a.planes, ...b.planes], region: rectOf([...a.region!, ...b.region!], lo) };
      merged = accept(pieces.filter((p) => p !== a && p !== b).concat(joined));
    }
  }
  // Then whatever does not pay for itself goes: a piece, a plane of one, a region (the piece then covers all).
  for (let pruned = true; pruned;) {
    pruned = false;
    for (const piece of [...pieces].sort((a, b) => area(a) - area(b))) {
      if (pruned) break;
      const others = pieces.filter((p) => p !== piece), at = pieces.indexOf(piece);
      const swap = (next: RoofPiece): RoofPiece[] => pieces.map((p, i) => i === at ? next : p);
      pruned = (pieces.length > 1 && accept(others)) ||
        (!!piece.region && accept(swap({ planes: piece.planes }))) ||
        piece.planes.some((plane) => piece.planes.length > 1 && accept(swap({ ...piece, planes: piece.planes.filter((q) => q !== plane) })));
    }
  }
  return { model: model(pieces), bad: badShare(model(pieces), samples), kind: "pieces" };
}

const area = (p: RoofPiece): number => p.region ? rectArea(p.region) : Infinity;

function footprintPoints(rings: readonly (readonly P[])[]): P[] {
  const outer = rings[0] ?? [], xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]), out: P[] = [];
  const step = Math.max(0.25, Math.sqrt(Math.abs(shoelace(outer)) / 400));
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step)
    for (let z = Math.min(...zs) + step / 2; z < Math.max(...zs); z += step)
      if (rings.filter((r) => inRing(r, x, z)).length % 2 === 1) out.push([x, z]);
  return out;
}

/** The roof that fits `faces` over the footprint `rings`, both in the footprint's frame whose box starts at `lo`, or
 *  undefined when no face is a roof. */
export function fitRoof(faces: readonly Face[], rings: readonly (readonly P[])[], lo: P): Fit | undefined {
  const planed = faces.flatMap((face) => {
    const plane = planeOf(face), area = Math.abs(shoelace(face.map(([x, z]) => [x, z] as const)));
    return plane && area > 0.05 ? [{ face, plane, area }] : [];
  });
  if (!planed.length) return undefined;
  const samples = samplesOf(planed), cs = clusters(planed);
  const one = single(cs, samples);
  if (one.bad <= ACCEPT || cs.length > 40) return floored(one, planed, rings);
  const many = regional(cs, samples, rings, lo);
  return floored(costOf(many.model, samples) < costOf(one.model, samples) ? many : one, planed, rings);
}

// Planes fitted to faces over part of a footprint run on over the rest and may fall below every real roof point, even
// below the ground, along its walls or within: the roof stops on a flat base at its lowest face corner there.
function floored(fit: Fit, planed: readonly { face: Face }[], rings: readonly (readonly P[])[]): Fit {
  if (fit.model.base > 0) return fit;
  const floor = Math.max(0.1, Math.min(...planed.flatMap(({ face }) => face.map((p) => p[2]))));
  const walls = rings.map((ring) => ring.map(([x, z]): [number, number] => [x, z]));
  const low = Math.min(roofRange(fit.model, walls)[0], ...footprintPoints(rings).map(([x, z]) => roofHeight(fit.model, x, z)));
  return low < Math.max(floor - OFF, 0) ? { ...fit, model: { ...fit.model, base: floor } } : fit;
}
