// Fits a building's real roof (city-map-roof-model.ts) to the 3D BAG's LoD2.2 roof faces over it. Faces that lie in
// one plane join; then the smallest roof that stays within a hand's breadth of the faces wins: one piece whose lowest
// plane is the roof (gable, hip, mansard, pyramid, flat), its planes taken greedily while they help, else a piece per
// plane over the convex hull of its faces (or one per convex part of each face where the hull would reach over other
// faces), merged where that costs nothing, over a flat base where they leave the footprint uncovered. A region reaches
// only over roof, and never over roof below its plane, so a flat piece never stands over a slope beside it. A number in
// the file must put right a share of the samples that shrinks as the footprint grows past a house's, so a hotel's
// stepped roof keeps its steps rather than flattening to its most common height. All in the footprint's
// frame (x along its long axis, z across, city-map-roof-model.ts RoofFrame), corners and slopes snapped as the file
// writes them, so what is judged is what ships.
// Units throughout (2.4 m each), heights above the ground.
import { inRegion, lowest, pieceAt, planeAt, REGION_STEP, roofHeight, roofRange, SLOPE_STEP, type RoofModel, type RoofPiece, type RoofPlane } from "../src/worlds/engines/street/layout/city-map-roof-model.ts";
import { convexParts } from "../src/worlds/engines/street/layout/city-map-roof-draw.ts";
import { earClip } from "../src/worlds/shared/layout/index.ts";

type P = readonly [number, number];
/** A roof face: its outer ring with each corner's height. */
export type Face = readonly (readonly [x: number, z: number, h: number])[];
interface Sample { x: number; z: number; h: number }
interface Cluster { plane: RoofPlane; faces: Face[]; area: number }
// What a roof is judged against: samples of the faces, every face's ring and what each number in the file must earn.
interface Judge { samples: Sample[]; rings: P[][]; worth: number }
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

const wrong = (model: RoofModel, s: Sample): boolean => Math.abs(roofHeight(model, s.x, s.z) - s.h) > OFF;
const badShare = (model: RoofModel, samples: readonly Sample[]): number =>
  samples.reduce((n, s) => n + (wrong(model, s) ? 1 : 0), 0) / Math.max(1, samples.length);
// How many samples a roof stands over: a slab over a slope shows from every side, so no join or prune may add one.
const overCount = (model: RoofModel, samples: readonly Sample[]): number =>
  samples.reduce((n, s) => n + (roofHeight(model, s.x, s.z) - s.h > OFF ? 1 : 0), 0);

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
const WORTH = 0.0015;
const numbers = (m: RoofModel): number => 2 + m.pieces.reduce((n, p) => n + 2 + 2 * (p.region?.length ?? 0) + 3 * p.planes.length, 0);
const costOf = (m: RoofModel, judge: Judge): number => badShare(m, judge.samples) + judge.worth * numbers(m);
// Past this footprint (square units, a canal house's), a number need put right only as much roof as it does there.
const HOUSE_AREA = 20;

// One piece: planes taken greedily, largest first, while each pays for itself.
function single(cs: readonly Cluster[], judge: Judge): Fit {
  const pool = cs.slice(0, 16), chosen: RoofPlane[] = [pool[0]!.plane];
  const model = (planes: RoofPlane[]): RoofModel => ({ pieces: [{ planes }], base: 0 });
  let cost = costOf(model(chosen), judge);
  for (;;) {
    let best: RoofPlane | undefined, bestCost = cost;
    for (const c of pool) {
      if (chosen.includes(c.plane)) continue;
      const next = costOf(model([...chosen, c.plane]), judge);
      if (next < bestCost) [best, bestCost] = [c.plane, next];
    }
    if (!best) break;
    chosen.push(best);
    cost = bestCost;
  }
  return { model: model(chosen), bad: badShare(model(chosen), judge.samples), kind: "single" };
}

// The convex hull of some points (Andrew's monotone chain), counter-clockwise, its corners snapped to whole REGION_STEPs
// from the box's corner `lo` (the hull of the snapped points, so it stays convex).
function hullOf(points: readonly P[], lo: P): [number, number][] {
  const snap = (v: number, o: number): number => o + Math.round((v - o) / REGION_STEP) * REGION_STEP;
  const keyed = new Map(points.map(([x, z]) => { const q: P = [snap(x, lo[0]), snap(z, lo[1])]; return [q.join(), q] as const; }));
  const sorted = [...keyed.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return [];
  const cross = (o: P, a: P, b: P): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: readonly P[]): P[] => {
    const out: P[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 1e-9) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())].map(([x, z]) => [x, z]);
}
const ringOf = (face: Face): P[] => face.map(([x, z]) => [x, z] as const);
// The convex parts of a face's ring: itself when convex, else its triangles merged while they stay convex.
function convexPartsOf(face: Face): P[][] {
  const ring = ringOf(face), turn = Math.sign(shoelace(ring));
  const convex = ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length]!, c = ring[(i + 2) % ring.length]!;
    return turn * ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) >= -1e-9;
  });
  return convex ? [ring] : convexParts(earClip(ring.map(([x, z]) => [x, z])));
}

// The area of a ring clipped to a convex region (Sutherland and Hodgman): what of the ring lies in the region.
function areaWithin(ring: readonly P[], region: readonly P[]): number {
  let out: P[] = [...ring];
  region.forEach((a, i) => {
    const b = region[(i + 1) % region.length]!, side = (p: P): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const kept: P[] = [];
    out.forEach((p, k) => {
      const q = out[(k + 1) % out.length]!, sp = side(p), sq = side(q);
      if (sp >= 0) kept.push(p);
      if (sp * sq < 0) { const t = sp / (sp - sq); kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    });
    out = kept;
  });
  return out.length >= 3 ? Math.abs(shoelace(out)) : 0;
}

// Whether a plane may stand over a region: roof lies under all of it, none of that roof below the plane.
function holds(plane: RoofPlane, region: readonly [number, number][], judge: Judge): boolean {
  if (region.length < 3) return false;
  for (const s of judge.samples) if (planeAt(plane, s.x, s.z) - s.h > OFF && inRegion(region, s.x, s.z)) return false;
  const roof = judge.rings.reduce((sum, ring) => sum + areaWithin(ring, region), 0);
  return Math.abs(shoelace(region)) <= roof * (1 + LOOSE) + REGION_STEP;
}

// A cluster's pieces: one over the hull of its faces where that plane holds there, else one per convex part of each
// face, joined while the plane holds over the joined hull.
function clusterPieces(c: Cluster, judge: Judge, lo: P): RoofPiece[] {
  const whole = hullOf(c.faces.flatMap(ringOf), lo);
  if (holds(c.plane, whole, judge)) return [{ planes: [c.plane], region: whole }];
  const parts = c.faces.flatMap(convexPartsOf).map((part) => ({ points: part, region: hullOf(part, lo) })).filter((p) => p.region.length >= 3);
  for (let joined = true; joined;) {
    joined = false;
    for (let i = 0; i < parts.length && !joined; i++) for (let j = i + 1; j < parts.length && !joined; j++) {
      const points = [...parts[i]!.points, ...parts[j]!.points], region = hullOf(points, lo);
      if (!holds(c.plane, region, judge)) continue;
      parts.splice(j, 1);
      parts[i] = { points, region };
      joined = true;
    }
  }
  return parts.map(({ region }) => ({ planes: [c.plane], region }));
}

// A piece per face cluster (clusterPieces), so no piece's region reaches over roof below it. Then pieces join where the
// joined piece, over the hull of both, fits as well, and a hull covering the footprint becomes the whole of it.
function regional(cs: readonly Cluster[], judge: Judge, footprint: readonly (readonly P[])[], lo: P): Fit {
  const samples = judge.samples;
  let pieces: RoofPiece[] = cs.flatMap((c) => clusterPieces(c, judge, lo));
  const heights = samples.map((s) => s.h).sort((a, b) => a - b), points = footprintPoints(footprint);
  const low = Math.max(0.1, heights[Math.floor(heights.length * 0.05)] ?? 0.1);
  const whole = (piece: RoofPiece): RoofPiece => piece.region && points.every(([x, z]) => inRegion(piece.region!, x, z, 0.02)) ? { planes: piece.planes } : piece;
  const model = (list: RoofPiece[]): RoofModel =>
    ({ pieces: list, base: points.some(([x, z]) => list.every((p) => pieceAt(p, x, z) === -Infinity)) ? low : 0 });
  let cost = costOf(model(pieces), judge), over = overCount(model(pieces), samples);
  const accept = (next: RoofPiece[]): boolean => {
    const nextCost = costOf(model(next), judge), nextOver = overCount(model(next), samples);
    if (nextCost > cost || nextOver > over) return false;
    [pieces, cost, over] = [next, nextCost, nextOver];
    return true;
  };
  const few = pieces.length <= MERGE_UP_TO;
  for (let merged = true; few && merged && pieces.length > 1;) {
    merged = false;
    for (let i = 0; i < pieces.length && !merged; i++) for (let j = i + 1; j < pieces.length && !merged; j++) {
      const a = pieces[i]!, b = pieces[j]!, planes = [...a.planes, ...b.planes.filter((q) => !a.planes.includes(q))];
      const joined = whole({ planes, region: hullOf([...a.region ?? footprint[0]!, ...b.region ?? footprint[0]!], lo) });
      merged = accept(pieces.filter((p) => p !== a && p !== b).concat(joined));
    }
  }
  // Then whatever does not pay for itself goes: a piece, or a plane of one.
  for (let pruned = few; pruned;) {
    pruned = false;
    for (const piece of [...pieces].sort((a, b) => area(a) - area(b))) {
      if (pruned) break;
      const others = pieces.filter((p) => p !== piece), at = pieces.indexOf(piece);
      const swap = (next: RoofPiece): RoofPiece[] => pieces.map((p, i) => i === at ? next : p);
      pruned = (pieces.length > 1 && accept(others)) ||
        piece.planes.some((plane) => piece.planes.length > 1 && accept(swap({ ...piece, planes: piece.planes.filter((q) => q !== plane) })));
    }
  }
  // And whatever corner of a region does not pay for itself: the region without it is smaller, so it reaches over no
  // more than before.
  for (let cut = few; cut;) {
    cut = false;
    for (let i = 0; i < pieces.length && !cut; i++) {
      const piece = pieces[i]!, region = piece.region;
      if (!region || region.length <= 3) continue;
      for (let k = 0; k < region.length && !cut; k++)
        cut = accept(pieces.map((p, j) => j === i ? { ...piece, region: region.filter((_, c) => c !== k) } : p));
    }
  }
  pieces = pieces.map((piece) => toWalls(piece, footprint, samples, lo));
  return { model: model(pieces), bad: badShare(model(pieces), samples), kind: "pieces" };
}

// The survey's faces stop short of the map's walls by its registration error, and nothing marks the strip between:
// a region that comes this near a wall (units, 0.72 m) reaches on to it, unless that would stand it over lower roof.
const WALL_REACH = 0.3;
function toWalls(piece: RoofPiece, footprint: readonly (readonly P[])[], samples: readonly Sample[], lo: P): RoofPiece {
  const region = piece.region;
  if (!region) return piece;
  const points: P[] = [...region];
  for (const ring of footprint) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, ex = b[0] - a[0], ez = b[1] - a[1], square = ex * ex + ez * ez || 1;
    if (inRegion(region, a[0], a[1], WALL_REACH)) points.push(a);
    for (const [x, z] of region) {
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / square)), q: P = [a[0] + ex * t, a[1] + ez * t];
      if (Math.hypot(q[0] - x, q[1] - z) <= WALL_REACH) points.push(q);
    }
  });
  const next = hullOf(points, lo);
  if (next.length < 3 || samples.some((s) => inRegion(next, s.x, s.z) && !inRegion(region, s.x, s.z) && pieceAt({ planes: piece.planes }, s.x, s.z) - s.h > OFF))
    return piece;
  return { ...piece, region: next };
}

const area = (p: RoofPiece): number => p.region ? Math.abs(shoelace(p.region)) : Infinity;
// A cluster's hull may be this much bigger than its faces and still stand for them.
const LOOSE = 0.04;
// Past this many pieces, joining them costs more time than the file saves.
const MERGE_UP_TO = 48;

function footprintPoints(rings: readonly (readonly P[])[]): P[] {
  const outer = rings[0] ?? [], xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]), out: P[] = [];
  const step = Math.max(0.25, Math.sqrt(Math.abs(shoelace(outer)) / 400));
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step)
    for (let z = Math.min(...zs) + step / 2; z < Math.max(...zs); z += step)
      if (rings.filter((r) => inRing(r, x, z)).length % 2 === 1) out.push([x, z]);
  return out;
}

/** The roof that fits `faces` over the footprint `rings`, both in the footprint's frame whose box starts at `lo`, or
 *  undefined when no face is a roof. A unique BAG reference ties the full height distribution to one footprint. */
export function fitRoof(faces: readonly Face[], rings: readonly (readonly P[])[], lo: P, uniqueMatch = false): Fit | undefined {
  const planed = faces.flatMap((face) => {
    const plane = planeOf(face), area = Math.abs(shoelace(face.map(([x, z]) => [x, z] as const)));
    return plane && area > 0.05 ? [{ face, plane, area }] : [];
  });
  if (!planed.length) return undefined;
  const footprint = Math.abs(shoelace(rings[0] ?? [])) - rings.slice(1).reduce((s, ring) => s + Math.abs(shoelace(ring)), 0);
  const judge: Judge = { samples: samplesOf(planed), rings: planed.map(({ face }) => ringOf(face)), worth: WORTH * Math.min(1, HOUSE_AREA / Math.max(footprint, 1e-6)) };
  const cs = clusters(planed), one = single(cs, judge), done = (fit: Fit): Fit => floored(topped(fit, cs, rings), planed, rings);
  if (one.bad <= ACCEPT) return done(one);
  const many = regional(cs, judge, rings, lo);
  if (costOf(many.model, judge) < costOf(one.model, judge)) return done(many);
  // A low annex can be the largest individual face on a complex building. When the
  // file budget leaves one flat plane, the median minimizes absolute vertical error.
  // Never pool heights across uncertain registrations or neighbouring BAG buildings.
  const planes = one.model.pieces[0]!.planes, p = planes[0]!;
  if (uniqueMatch && planes.length === 1 && !p.gx && !p.gz) {
    const { samples } = judge;
    const heights = samples.filter(({ x, z }) => rings.filter(ring => inRing(ring, x, z)).length % 2).map(s => s.h).sort((a, b) => a - b);
    const h = heights[Math.floor(heights.length / 2)];
    if (h !== undefined && h > 0 && Math.abs(h - p.h) > OFF) {
      const model = { base: 0, pieces: [{ planes: [{ ...p, h }] }] };
      return { kind: "single", model, bad: badShare(model, samples) };
    }
  }
  return done(one);
}

// How far (units, 2.4 m) a piece may stand over the highest corner of the faces it was fitted to.
const RISE = 1;
// A steep face a hand wide sets a plane that climbs metres past it where the piece's region reaches on along the wall:
// a flat plane at the highest corner measured on the piece's own faces stops it there.
function topped(fit: Fit, cs: readonly Cluster[], rings: readonly (readonly P[])[]): Fit {
  const tops = new Map(cs.map((c) => [c.plane, Math.max(...c.faces.flat().map((p) => p[2]))]));
  const pieces = fit.model.pieces.map((piece): RoofPiece => {
    const top = Math.max(...piece.planes.map((plane) => tops.get(plane) ?? Infinity));
    const high = Math.max(...(piece.region ?? rings[0] ?? []).map(([x, z]) => lowest(piece.planes, x, z)));
    return high > top + RISE ? { ...piece, planes: [...piece.planes, { ...piece.planes[0]!, h: top, gx: 0, gz: 0 }] } : piece;
  });
  return { ...fit, model: { ...fit.model, pieces } };
}

// Planes fitted to faces over part of a footprint run on over the rest and may fall below every real roof point, even
// below the ground, along its walls or within: the roof stops on a flat base at its lowest face corner there.
function floored(fit: Fit, planed: readonly { face: Face }[], rings: readonly (readonly P[])[]): Fit {
  if (fit.model.base > 0) return fit;
  const floor = Math.max(0.1, Math.min(...planed.flatMap(({ face }) => face.map((p) => p[2]))));
  const walls = rings.map((ring) => ring.map(([x, z]): [number, number] => [x, z]));
  // Read the pieces themselves: roofHeight stops at the ground, so a plane sunk below it, or a spot no piece covers,
  // would read as a roof at the ground and keep no base.
  const raw = ([x, z]: P): number => fit.model.pieces.reduce((h, piece) => Math.max(h, pieceAt(piece, x, z)), -Infinity);
  const low = Math.min(roofRange(fit.model, walls)[0], ...footprintPoints(rings).map(raw), ...rings.flat().map(raw));
  return low < Math.max(floor - OFF, 0) ? { ...fit, model: { ...fit.model, base: floor } } : fit;
}
