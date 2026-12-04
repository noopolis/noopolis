// One floor of a building on a real footprint, in its plan frame: the slab is the footprint, the rooms are pieces of
// it cut across its long side (in two rows either side of the hall when it is wide), each walled along its piece
// and furnished inside it, and the stairs stand at the far end of the hall. Seats, beds and walks come out in plan
// coordinates; place-frame.ts turns them into the world.
import { projectBeds } from "./city-beds.ts";
import { furnishRobot, furnishRoom, hasBodies, roomFloorColor } from "./city-interiors.ts";
import { isHallRoom } from "./hall-interiors.ts";
import { anchorsOnly, citySolids, projectRobotBodies } from "./city-solids.ts";
import type { MeshFace, MeshSink, SeatedBody } from "./city-solids.ts";
import { staircase, walkable } from "./floor-architecture.ts";
import { clipRing, earClip, inFootprint, lineInside, rectInside, ringArea, wallEdges } from "./footprint-geometry.ts";
import type { Point2, Rect } from "./footprint-geometry.ts";
import { projectWalkFloor } from "./indoor-walk.ts";
import type { LocalPassage, WalkFloor } from "./indoor-walk.ts";
import type { CutawayPlace, Edge, InteriorSeat, PlacedBed, PlanRoom, Point3 } from "./interior-types.ts";
import type { PlaceFrame } from "./place-frame.ts";

export type FramedPlace = CutawayPlace & { frame: PlaceFrame };
export const isFramed = (place: CutawayPlace): place is FramedPlace => !!place.frame;

export interface FootprintFloor extends WalkFloor {
  id: string;
  frame: PlaceFrame;
  ceiling: number;
  faces: MeshFace[];
  robotBodies?: SeatedBody[];
  partitions: Edge[];
  seats: (InteriorSeat & { at: Point3 })[];
  beds: PlacedBed[];
  labels: { name: string; at: Point3 }[];
}

// A room's piece of the footprint: the strip it was cut to, the clear rectangle against the hall its furniture
// fills, where its door opens and on which side (+1 when the hall lies toward +z).
// Its piece is a few convex parts: the footprint's triangles cut to the strip.
export interface RoomPiece { room: PlanRoom; strip: Rect; piece: Point2[][]; rect: Rect; doorX: number; door: number }

const WALL = "#e4d8bd", SLAB = "#dfcfab", HALL = "#d7bd93", STUB = "#d9cbb0";
const weight = (room: PlanRoom): number => room.share ?? 1 + room.people.length / 4;
// Units per interior metre at most for a hall room, which spreads its furniture over its whole piece.
const HALL_SCALE = .55;

// The footprint as triangles, and the convex parts of it inside a rectangle.
const triangleCache = new WeakMap<PlaceFrame, Point2[][]>();
function triangles(frame: PlaceFrame): Point2[][] {
  let cached = triangleCache.get(frame);
  if (!cached) triangleCache.set(frame, cached = earClip(frame.rings[0] ?? []).filter((t) => ringArea(t) > 1e-9));
  return cached;
}
export const partsIn = (frame: PlaceFrame, rect: Rect): Point2[][] =>
  triangles(frame).map((t) => clipRing(t, rect)).filter((part) => part.length >= 3);
const areaOf = (parts: readonly Point2[][]): number => parts.reduce((sum, part) => sum + ringArea(part), 0);

// Cut a band of the footprint across its long side into strips whose areas follow the rooms' weights, each reaching
// along the run of hall its doors can open on.
function cut(frame: PlaceFrame, [z0, z1]: [number, number], rooms: readonly PlanRoom[], [doorLo, doorHi]: [number, number]): [number, number][] {
  const band = partsIn(frame, [-Infinity, Infinity, z0, z1]);
  if (!band.length || !rooms.length) return rooms.map(() => [0, 0]);
  const xs = band.flat().map((p) => p[0]), left = Math.min(...xs), right = Math.max(...xs), total = areaOf(band);
  const areaTo = (x: number): number => areaOf(band.map((part) => clipRing(part, [left, x, z0, z1])));
  const sum = rooms.reduce((s, room) => s + weight(room), 0);
  const edges = [left];
  let share = 0;
  for (const room of rooms.slice(0, -1)) {
    share += weight(room) / sum;
    let lo = edges.at(-1)!, hi = right;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (areaTo(mid) < total * share) lo = mid;
      else hi = mid;
    }
    edges.push((lo + hi) / 2);
  }
  const reach = Math.min(.4, (doorHi - doorLo) / (rooms.length + 1));
  if (reach > 0) for (let i = 1; i < edges.length; i++) edges[i] = Math.min(doorHi - reach * (rooms.length - i), Math.max(doorLo + reach * i, edges[i]!));
  edges.push(right);
  return rooms.map((_, i) => [edges[i]!, edges[i + 1]!]);
}

// The largest clear rectangle of a strip with a door the hall can be reached from in a straight line: against the
// hall edge where the footprint allows, else stepped back from it, over a few margins either side.
function clearRoom(rings: readonly (readonly Point2[])[], [xa, xb]: [number, number], edge: number, far: number, hallZ: number,
  [doorLo, doorHi]: [number, number], [rw, rd, k]: [number, number, number]): { rect: Rect; doorX: number } {
  const dir = Math.sign(edge - far) || 1, reach = Math.abs(edge - far), width = xb - xa, gap = Math.min(.06, width * .05);
  const reaches = (x: number, near: number): boolean =>
    [.02, .25, .5, .75, 1].every((t) => inFootprint([x, near + (hallZ - near) * t], rings));
  // The best room with a door on the hall; failing that (a strip the hall never reaches), the best room at all.
  let best: { rect: Rect; doorX: number } | undefined, score = 0, fallback: Rect | undefined, largest = 0;
  for (const back of [0, .1, .2, .35, .5]) {
    const near = edge - dir * back * reach;
    for (const a of margins) for (const b of margins) {
      const l = xa + gap + width * a, r = xb - gap - width * b;
      if (a + b > .8 || r <= l) continue;
      const rect = (d: number): Rect => dir > 0 ? [l, r, near - d, near] : [l, r, near, near + d];
      let lo = 0, hi = reach * (1 - back);
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        if (rectInside(rect(mid), rings)) lo = mid;
        else hi = mid;
      }
      // The room that holds its furniture largest wins, a little less when it stands back from the hall.
      const area = (Math.min(k, (r - l) / rw, lo / rd) + lo * (r - l) * 1e-4) * (1 - back * .3);
      if (area > largest) [fallback, largest] = [rect(lo * .97), area];
      if (area <= score) continue;
      const lowest = Math.max(l, doorLo), highest = Math.min(r, doorHi), centre = Math.min(highest, Math.max(lowest, (l + r) / 2));
      const doorX = [centre, ...Array.from({ length: 9 }, (_, i) => lowest + (highest - lowest) * i / 8)]
        .find((x) => x >= lowest && x <= highest && reaches(x, near));
      if (doorX === undefined) continue;
      best = { rect: rect(lo * .97), doorX };
      score = area;
    }
  }
  if (best) return best;
  const mid = (xa + xb) / 2, half = width / 4, depth = Math.min(reach, .2);
  const rect: Rect = fallback ?? (dir > 0 ? [mid - half, mid + half, edge - depth, edge] : [mid - half, mid + half, edge, edge + depth]);
  return { rect, doorX: Math.min(doorHi, Math.max(doorLo, (rect[0] + rect[1]) / 2)) };
}
const margins = [0, .15, .3, .45, .6];
const pieceCache = new WeakMap<PlaceFrame, WeakMap<readonly PlanRoom[], RoomPiece[]>>();

/** The rooms of one floor as pieces of the footprint, about the plan origin. */
export function roomPieces(frame: PlaceFrame, rooms: readonly PlanRoom[]): RoomPiece[] {
  let byFloor = pieceCache.get(frame);
  if (!byFloor) pieceCache.set(frame, byFloor = new WeakMap());
  let pieces = byFloor.get(rooms);
  if (!pieces) byFloor.set(rooms, pieces = cutRooms(frame, rooms));
  return pieces;
}

function cutRooms(frame: PlaceFrame, rooms: readonly PlanRoom[]): RoomPiece[] {
  const { rings, layout } = frame, ring = rings[0] ?? [], k = layout.scale, [rw, rd] = layout.room;
  const zs = ring.map((p) => p[1]), back = Math.min(...zs), front = Math.max(...zs);
  const [hall0, hall1] = layout.hall, hallZ = (hall0 + hall1) / 2;
  // Doors open on the hall short of the stairs.
  const doors: [number, number] = [layout.hallRun[0] + .3 * k, Math.min(layout.hallRun[1] - .3 * k, layout.stairX - .98 * .88 * k - .35 * k)];
  // One row lies on the side away from the hall; two rows fill the back and the front.
  const bands: { band: [number, number]; edge: number; far: number; door: number }[] = layout.rows === 2 || hall0 + hall1 < 0
    ? [{ band: [back, hall0], edge: hall0, far: back, door: 1 }, { band: [hall1, front], edge: hall1, far: front, door: -1 }]
    : [{ band: [back, hall0], edge: hall0, far: back, door: 1 }];
  const rows = layout.rows === 2 ? [rooms.slice(0, Math.ceil(rooms.length / 2)), rooms.slice(Math.ceil(rooms.length / 2))]
    : [hall0 + hall1 < 0 ? [] : [...rooms], hall0 + hall1 < 0 ? [...rooms] : []];
  return bands.flatMap(({ band, edge, far, door }, row) => {
    const own = rows[row] ?? [];
    return cut(frame, band, own, doors).map(([xa, xb], i): RoomPiece => ({
      room: own[i]!, strip: [xa, xb, band[0], band[1]], piece: partsIn(frame, [xa, xb, band[0], band[1]]),
      ...clearRoom(rings, [xa, xb], edge, far, hallZ, doors, [rw, rd, k]), door,
    }));
  });
}

/** One floor laid out on its footprint, in plan coordinates. Without a mesh to draw into, it only places people. */
export function footprintFloor(place: FramedPlace, index: number, mesh?: MeshSink): FootprintFloor {
  const { frame } = place, { layout } = frame, k = layout.scale;
  const full = !mesh || hasBodies(mesh), shell = full ? citySolids() : anchorsOnly;
  const base = (frame.levels[index] ?? 0) + .014, ceiling = (frame.levels[index + 1] ?? base + 1) - .05;
  const count = place.plan.floors.length, rooms = place.plan.floors[index] ?? [];
  const [rw, rd] = layout.room, ring = frame.rings[0] ?? [];
  const plan = ([x, y, z]: readonly number[]): Point3 => [frame.x + (x ?? 0), base + (y ?? 0), frame.z + (z ?? 0)];
  const flat = (points: readonly Point2[], y: number): Point3[] => points.map(([x, z]) => [x, y, z]);
  const furniture: MeshFace[] = [], robotBodies: SeatedBody[] = [], partitions: Edge[] = [];
  const seats: FootprintFloor["seats"] = [], beds: PlacedBed[] = [], labels: FootprintFloor["labels"] = [];
  const passages: LocalPassage[] = [];
  const hallZ = (layout.hall[0] + layout.hall[1]) / 2;
  const wallTop = .62 * k;
  const wall = (a: Point2, b: Point2, height = wallTop): void => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .02) return;
    shell.box((a[0] + b[0]) / 2, .12 * k, (a[1] + b[1]) / 2, length, height - .12 * k, .05, WALL, Math.atan2(b[1] - a[1], b[0] - a[0]));
    partitions.push([plan([a[0], height, a[1]]), plan([b[0], height, b[1]])]);
  };

  shell.tag(place.id);
  for (const triangle of triangles(frame)) shell.face(flat(triangle, .1 * k), SLAB);
  const fixtures = frame.fixtures?.[index];
  // A floor of fixtures alone (a station's platforms) has no hall to its rooms.
  if (rooms.length || !fixtures)
    for (const part of partsIn(frame, [-Infinity, Infinity, layout.hall[0], layout.hall[1]])) shell.face(flat(part, .125 * k), HALL);
  // Low stubs just inside the outer walls show the building's outline when the cut lifts its facades.
  if (full) for (const [a, b] of wallEdges(ring)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .05) continue;
    const inX = -(b[1] - a[1]) / length * .04, inZ = (b[0] - a[0]) / length * .04;
    shell.box((a[0] + b[0]) / 2 + inX, .1 * k, (a[1] + b[1]) / 2 + inZ, length, .45 * k, .06, STUB, Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  const stairs = staircase(shell, place.id, layout.stairX, .145 * k, hallZ, index, count, .88 * k);

  const pieces = roomPieces(frame, rooms);
  // Each room's furniture fills its clear rectangle (up to the building's scale); people walk the floor at the
  // smallest room's size, so no two seats are closer than the walkers' clearance.
  const fit = ([l, r, n, f]: Rect): number => Math.min(k, (r - l) / rw, (f - n) / rd);
  const sy = Math.min(k, ...pieces.map(({ rect }) => fit(rect)));
  pieces.forEach(({ room, strip, piece, rect, doorX, door }, i) => {
    const [l, r, n, f] = rect, edge = door > 0 ? f : n, hall = isHallRoom(room.type);
    // A hall room's furniture fills its whole clear rectangle; any other room's is one nominal room, scaled to fit.
    const scale = hall ? Math.min(k, HALL_SCALE) : fit(rect);
    const [width, depth] = hall ? [(r - l) / scale, (f - n) / scale] : [rw, rd];
    const cx = (l + r) / 2, cz = edge - door * depth * scale / 2;
    shell.tag(place.id);
    for (const part of piece) shell.face(flat(part, .13 * k), roomFloorColor(place.kind, room.type));
    // Its wall to the next room, and its wall on the hall with a door in it.
    if (i + 1 < pieces.length && pieces[i + 1]!.door === door)
      for (const [z0, z1] of lineInside(ring, 0, strip[1])) {
        const a = Math.max(z0, strip[2]), b = Math.min(z1, strip[3]);
        if (b > a) wall([strip[1], a], [strip[1], b]);
      }
    // The hall wall runs along the strip's hall edge where the footprint reaches it.
    const opening = Math.min(.55 * k, (r - l) / 3), hallEdge = door > 0 ? strip[3] : strip[2];
    for (const [x0, x1] of lineInside(ring, 1, hallEdge)) {
      const a = Math.max(x0, strip[0]), b = Math.min(x1, strip[1]);
      if (Math.min(b, doorX - opening) > a) wall([a, hallEdge], [Math.min(b, doorX - opening), hallEdge], .45 * k);
      if (b > Math.max(a, doorX + opening)) wall([Math.max(a, doorX + opening), hallEdge], [b, hallEdge], .45 * k);
    }
    const local = full ? citySolids() : anchorsOnly;
    const furnished = furnishRoom(local, place, room, { index, i, x: 0, z: 0, rw: width, far: -depth / 2, outerRight: width / 2,
      roman: place.cityArchitecture === "roman" });
    for (const seat of furnished.seats) furnishRobot(local, seat);
    const into = ([x, y, z]: readonly number[]): Point3 => plan([cx + (x ?? 0) * scale, (y ?? 0) * scale, cz + (z ?? 0) * scale]);
    for (const face of local.faces) furniture.push({ ...face, points: face.points.map(into) });
    if (hasBodies(local)) robotBodies.push(...projectRobotBodies(local.robotBodies, into, scale, scale, scale));
    for (const seat of furnished.seats) {
      const at = into(seat.at), [x, , z] = into([seat.x, 0, seat.z]);
      seats.push({ ...seat, x, z, at, aisleX: frame.x + cx + seat.aisleX * scale });
    }
    beds.push(...projectBeds(furnished.beds, into, scale, scale, scale));
    labels.push({ name: furnished.label, at: into([0, .15, depth / 2 - .4]) });
    passages.push({ door: [doorX, 0, edge], bounds: [cx - width * scale / 2, cx + width * scale / 2,
      Math.min(edge, cz - door * depth * scale / 2), Math.max(edge, cz - door * depth * scale / 2)] });
  });
  if (full && fixtures) furniture.push(...fixtures.faces.map((face) => ({ ...face, owner: place.id, points: face.points.map(plan) })));
  for (const label of fixtures?.labels ?? []) labels.push({ name: label.name, at: plan(label.at) });
  const faces = [...shell.faces.map((face) => ({ ...face, points: face.points.map(plan) })), ...furniture];
  const walk = projectWalkFloor(walkable({ hallZ, passages, stairs }), index, base, sy, plan);
  return {
    id: place.id, ...walk, frame, ceiling, faces, ...(full && { robotBodies }), partitions, seats, beds, labels,
  };
}
