// Where an opened landmark's cut floor leaves its outline with no wall: points along the footprint's walls, on the
// sides facing away from the camera, at heights between the sill and the cut's cap, that no wall of the open floor
// stands at. A wall a cut drops there shows the street through the building. Test support for the cutaway's walls.
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { frameBox, fromOrigin, inFootprint, toWorld, wallEdges, type MeshFace, type Point2 } from "../../../shared/layout/index.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { mapVisits, type MapVisit } from "../layout/city-map-visit.ts";

/** A spot on the outline with no wall, the heading (radians) the camera looked from, whether the uncut building has a
 *  wall standing there at that height, and whether that wall runs on a metre or more along the outline: a dropped
 *  wall, not a gate, an arch or a column the outline passes. */
export interface WallGap { at: Point2; y: number; yaw: number; uncut: boolean; wall: boolean }

// How far apart the outline is tried, how close a wall must stand to count, the heights tried above the sill, and the
// heights above them the building is looked for, and the narrowest slot between two parts of a footprint that is
// outside it rather than a seam between those parts.
const STEP = .2, NEAR = .35, HEIGHTS = [.25, .6, 1, 1.5], OVER = [2.5, 4, 7], SLOT = .5;

// Whether a face stands upright: a wall, not a roof however steep.
function upright(points: readonly (readonly number[])[]): boolean {
  let nx = 0, ny = 0, nz = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!, [ax = 0, ay = 0, az = 0] = a, [bx = 0, by = 0, bz = 0] = b;
    [nx, ny, nz] = [nx + (ay - by) * (az + bz), ny + (az - bz) * (ax + bx), nz + (ax - bx) * (ay + by)];
  });
  return Math.abs(ny) < .02 * Math.hypot(nx, ny, nz);
}

// The horizontal span a wall crosses at height y, or nothing.
function spanAt(points: readonly (readonly number[])[], y: number): [Point2, Point2] | undefined {
  if (!upright(points)) return undefined;
  const cut: Point2[] = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!, ya = a[1] ?? 0, yb = b[1] ?? 0;
    if ((ya - y) * (yb - y) > 0 || ya === yb) return;
    const t = (y - ya) / (yb - ya);
    cut.push([(a[0] ?? 0) + ((b[0] ?? 0) - (a[0] ?? 0)) * t, (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * t]);
  });
  if (cut.length < 2) return undefined;
  let best: [Point2, Point2] = [cut[0]!, cut[1]!], far = -1;
  for (const p of cut) for (const q of cut) {
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d > far) [best, far] = [[p, q], d];
  }
  return best;
}
const gapOf = (p: Point2, q: Point2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
function distance([px, pz]: Point2, [a, b]: [Point2, Point2]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = dx * dx + dz * dz;
  const t = length ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / length)) : 0;
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
}

/** The gaps in the walls of an opened place's ground floor, cut from eight headings: spots on the outline where the
 *  building stands at that height or higher (its uncut solids have a face there) but the cut floor has no wall. */
export function landmarkWallGaps({ building: place, shell }: MapVisit): WallGap[] {
  const cut = cutawayBuilder({ owners: shell.owners }), frame = place.frame, gaps: WallGap[] = [];
  if (!frame) throw new Error(`${place.id} has no plan frame to cut`);
  const [l, r, n, f] = frameBox(frame), reach = Math.hypot(r - l, f - n);
  const world = (p: Point2): Point2 => { const [x, , z] = toWorld(frame, fromOrigin(frame, p)); return [x, z]; };
  for (let sector = 0; sector < 8; sector++) {
    const yaw = sector * Math.PI / 4, model = cut(place, 0, 1, yaw);
    if (!model) continue;
    const base = model.inside.base, cap = Math.min(model.inside.ceiling, base + 2.2), toward: Point2 = [Math.sin(yaw), Math.cos(yaw)];
    const faces = model.mesh.faces.filter((face) => face.owner === place.id);
    const spansAt = (from: readonly MeshFace[], y: number): [Point2, Point2][] => from.flatMap((face) => { const span = spanAt(face.points, y); return span ? [span] : []; });
    const heights = HEIGHTS.map((h) => base + .12 + h), whole = [...heights, ...OVER.map((h) => base + h)].map((y) => ({ y, spans: spansAt(shell.faces, y) }));
    for (const y of heights.filter((y) => y < cap - .1)) {
      const spans = spansAt(faces, y), standing = whole.filter((level) => level.y >= y).flatMap((level) => level.spans), level = whole.find((l) => l.y === y)!.spans;
      for (const [pa, pb] of wallEdges(frame.rings[0] ?? [])) {
        const a = world(pa), b = world(pb), length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < STEP || length > reach) continue;
        // The outward normal: the side of the edge the footprint is not on.
        let nx = (b[1] - a[1]) / length, nz = -(b[0] - a[0]) / length;
        const out = (pa[1] - pb[1]) / length, outZ = (pb[0] - pa[0]) / length, mid: Point2 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
        const inward = inFootprint([mid[0] - out * .05, mid[1] - outZ * .05], frame.rings);
        const [ox, oz] = world([mid[0] + (inward ? out : -out), mid[1] + (inward ? outZ : -outZ)]), [mx, mz] = world(mid);
        [nx, nz] = [ox - mx, oz - mz];
        if (nx * toward[0] + nz * toward[1] > -.2) continue;
        // A wall of the building along this stretch of its outline, not one meeting it at a corner.
        const along = ([p, q]: [Point2, Point2]): boolean => Math.abs((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1])) > .9 * gapOf(p, q) * length;
        // The runs of uncut wall along the edge at this height, merged, a metre or more long.
        const runs: [number, number][] = [];
        const onLine = (p: Point2): number => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / length;
        const param = (p: Point2): number => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length;
        for (const [p, q] of level.filter((span) => along(span) && onLine(span[0]) < NEAR && onLine(span[1]) < NEAR).map(([p, q]) => [param(p), param(q)].sort((u, v) => u - v) as [number, number]).sort((u, v) => u[0] - v[0])) {
          const last = runs.at(-1);
          if (last && p <= last[1] + .1) last[1] = Math.max(last[1], q); else runs.push([p, q]);
        }
        const walled = (t: number): boolean => runs.some(([p, q]) => q - p >= 1 && t >= p && t <= q);
        for (let t = STEP / 2; t < length; t += STEP) {
          const at: Point2 = [a[0] + (b[0] - a[0]) * t / length, a[1] + (b[1] - a[1]) * t / length];
          // A slot between parts is no outside, and a strip of footprint thinner than a slot is one wall: the cut
          // gives it the face away from the plan centre.
          const [sx, sz] = [pa[0] + (pb[0] - pa[0]) * t / length, pa[1] + (pb[1] - pa[1]) * t / length], [ux, uz] = inward ? [out, outZ] : [-out, -outZ];
          if (inFootprint([sx + ux * SLOT, sz + uz * SLOT], frame.rings)) continue;
          if (!inFootprint([sx - ux * SLOT, sz - uz * SLOT], frame.rings) && sx * ux + sz * uz < 0) continue;
          if (standing.some((span) => distance(at, span) < NEAR && along(span)) && !spans.some((span) => distance(at, span) < NEAR)) gaps.push({ at, y, yaw, uncut: level.some((span) => distance(at, span) < NEAR && along(span)), wall: walled(t) });
        }
      }
    }
  }
  return gaps;
}

/** The landmarks on a city's map (or a page of it) whose opened ground floor drops a metre or more of the wall along
 *  its outline, each with the first spots, to a tenth, where it shows the street. */
export function landmarkWallFaults(map: CityMap): string[] {
  const visits = mapVisits(map, new Set());
  return map.buildings.filter((b) => b.partOf === undefined && mapLandmark(map, b)).flatMap((b) => {
    const visit = visits.open(`map/${b.index}`);
    if (!visit) return [`map/${b.index} does not open`];
    const spots = [...new Set(landmarkWallGaps(visit).filter((gap) => gap.wall).map((gap) => gap.at.map((n) => n.toFixed(1)).join(",")))];
    return spots.length ? [`${b.name ?? `map/${b.index}`} at ${spots.slice(0, 4).join(" ")}`] : [];
  });
}
