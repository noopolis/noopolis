// One floor of a building on a real footprint, in its plan frame: the slab is the footprint, the rooms are cells of
// it (footprint-cells.ts) walled along their edges with doors onto the hall or their lane, each furnished at the
// building's one interior scale with its back to the wall away from its door, and the stairs stand at the far end of
// the hall. Seats, beds and walks come out in plan coordinates; place-frame.ts turns them into the world.
import { finishSteps, type WorkSteps } from "../../core/index.ts";
import { projectHomePlace, scaleRest } from "./home-place.ts";
import { projectBeds } from "./city-beds.ts";
import { furnishRobot, furnishRoom, hasBodies } from "./city-interiors.ts";
import { deskHeading } from "./furniture-detail.ts";
import { kitAt } from "./kit-furnish.ts";
import { isHallRoom } from "./hall-interiors.ts";
import { anchorsOnly, citySolids, projectRobotBodies } from "./city-solids.ts";
import type { MeshFace, MeshSink, PlacedFixture, SeatedBody } from "./city-solids.ts";
import { walkable } from "./floor-architecture.ts";
import { circularStair } from "./circular-stair.ts";
import { flightsFor, stairwell, wellRect } from "./stairwell.ts";
import { APRON, floorCut, FRONT, LANE, roomPieces } from "./footprint-cells.ts";
import type { RoomPiece } from "./footprint-cells.ts";
import { wallEdges, windowWalls } from "./footprint-geometry.ts";
import type { Point2 } from "./footprint-geometry.ts";
import { partsIn, triangles } from "./footprint-parts.ts";
import { boardedHall, chequerHall, hoist, plankSeams, suiteDoors } from "./footprint-finish.ts";
import { FloorWalls } from "./footprint-walls.ts";
import { cutFlat, openWells, wellAisle, wellView } from "./footprint-wells.ts";
import { projectWalkFloor } from "./indoor-walk.ts";
import type { LocalPassage, WalkFloor } from "./indoor-walk.ts";
import type { CutawayPlace, Edge, InteriorSeat, PlacedBed, Point3 } from "./interior-types.ts";
import { bodyScale, type PlaceFrame } from "./place-frame.ts";
import { furnishPlanRoom, planFloorColor } from "./plan-furnish.ts";
import { isHomeRoom } from "./plan-furnish-home.ts";
import { romanFloorColor } from "./roman-venue-programs.ts";
import { windowPlaces } from "./home-windows.ts";
import { residentsAt, standingPlaces } from "./household-places.ts";
import { litFloor, roomLight } from "./room-light.ts";
import { drawLiftDoors, isLiftLinked, type WalkLift } from "./vertical-links.ts";

export { partsIn, roomPieces };
export type { RoomPiece };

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
  // The kit fixtures its rooms hold, each id told apart by floor and room so a view can show one in use.
  fixtures: PlacedFixture[];
}

const SLAB = "#dfcfab", HALL = "#d7bd93", STUB = "#d9cbb0";
// The faces turned into the world in one step.
const PLACE_FACES = 3000;
// The home rooms someone stands at the window of; the street front is the plan's -x (place-frame.ts).
const WINDOW_ROOMS = new Set(["living", "apartment", "kitchen", "bedroom"]);

/** One floor laid out on its footprint, in plan coordinates. Without a mesh to draw into, it only places people. */
export function footprintFloor(place: FramedPlace, index: number, mesh?: MeshSink): FootprintFloor {
  return finishSteps(footprintFloorInSteps(place, index, mesh));
}

/** The same floor in steps: its cut into rooms, then a room a step. Unless `lit`, a home room's light is not baked, for
 * callers that read only where the floor is (a room's guest places), as the bake is most of a big floor's cost. */
export function* footprintFloorInSteps(place: FramedPlace, index: number, mesh?: MeshSink, lit = true): WorkSteps<FootprintFloor> {
  const { frame } = place, { layout } = frame, k = bodyScale(layout);
  const full = !mesh || hasBodies(mesh), shell = full ? citySolids() : anchorsOnly;
  const base = (frame.levels[index] ?? 0) + .014, ceiling = (frame.ceilings?.[index] ?? frame.levels[index + 1] ?? base + 1) - .05;
  const count = place.plan.floors.length, rooms = place.plan.floors[index] ?? [];
  const ring = frame.rings[0] ?? [];
  const plan = ([x, y, z]: readonly number[]): Point3 => [frame.x + (x ?? 0), base + (y ?? 0), frame.z + (z ?? 0)];
  const flat = (points: readonly Point2[], y: number): Point3[] => points.map(([x, z]) => [x, y, z]);
  const furniture: MeshFace[] = [], robotBodies: SeatedBody[] = [], kit: PlacedFixture[] = [];
  const seats: FootprintFloor["seats"] = [], beds: PlacedBed[] = [], labels: FootprintFloor["labels"] = [];
  const passages: LocalPassage[] = [];
  const hallZ = (layout.hall[0] + layout.hall[1]) / 2;
  const walls = new FloorWalls(frame, .12 * k), open = !!frame.openFloors?.includes(index), outer = wallEdges(ring), glazed = windowWalls(outer, frame.party);

  shell.tag(place.id);
  const underground = !!frame.underground, roman = place.cityArchitecture === "roman";
  if (!underground) for (const triangle of triangles(frame)) shell.face(flat(triangle, .1 * k), roman ? "#d4c7b0" : SLAB);
  yield;
  // A landmark's fixtures (pews, pillars, a vault) are laid out on first ask, a step of their own.
  const fixtures = frame.fixtures?.[index];
  yield;
  const { pieces, lanes } = floorCut(frame, rooms);
  yield;
  // A floor of fixtures alone (a station's platforms) has no hall to its rooms. A finish paves the ground floor's hall
  // in stone and boards the halls above.
  const finish = place.finish, hallColor = roman ? "#cfc2aa" : HALL;
  if (!underground && (rooms.length || !fixtures))
    for (const part of partsIn(frame, [-Infinity, Infinity, layout.hall[0], layout.hall[1]])) shell.face(flat(part, .125 * k), hallColor);
  if (rooms.length && finish?.hall && !index) chequerHall(shell, frame, finish.hall, .127 * k);
  else if (rooms.length && finish && !roman) boardedHall(shell, frame, .127 * k, finish);
  for (const lane of lanes) {
    for (const part of partsIn(frame, lane)) shell.face(flat(part, .125 * k), hallColor);
    if (!open) for (const x of [lane[0], lane[1]]) walls.add(0, x, lane[2], lane[3], .45 * k);
  }
  // Low stubs just inside the outer walls show the building's outline when the cut lifts its facades.
  if (full && !underground && !frame.noStubs) for (const [a, b] of frame.stairHall ? [] : outer) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .05) continue;
    const inX = -(b[1] - a[1]) / length * .04, inZ = (b[0] - a[0]) / length * .04;
    shell.box((a[0] + b[0]) / 2 + inX, .1 * k, (a[1] + b[1]) / 2 + inZ, length, .45 * k, .06, STUB, Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  const lifts: WalkLift[] = (frame.lifts ?? [])
    .filter((lift) => lift.floors.includes(index))
    .map((lift) => ({ ...lift, at: [lift.at[0], .145 * k, lift.at[1]] as Point3 }));
  let liftLanding: ReturnType<typeof drawLiftDoors> = null;
  for (const lift of frame.lifts ?? []) {
    if (!lift.floors.includes(index)) continue;
    const drawn = drawLiftDoors(shell, place.id, lift.at, .145 * k, index, lift.floors, k);
    liftLanding ??= drawn;
  }
  const needUpStair = !underground && index + 1 < count && !isLiftLinked(frame.lifts, index, index + 1);
  const needDownStair = !underground && index > 0 && !isLiftLinked(frame.lifts, index - 1, index);
  // The stairwell: each storey's flights rise exactly from this floor to the next.
  const site = { x: layout.stairX, hall: layout.hall, k, top: .145 * k }, run = layout.hallRun[1] - layout.stairX;
  const flights = (i: number) => flightsFor((frame.levels[i + 1] ?? 0) - (frame.levels[i] ?? 0), layout.hall[1] - layout.hall[0], run, k);
  const up = needUpStair ? flights(index) : null, down = needDownStair ? flights(index - 1) : null;
  const steps = full ? citySolids() : anchorsOnly;
  const stairs = frame.stairHall ? circularStair(steps, place.id, frame, frame.stairHall, index, k) : stairwell(steps, place.id, site, index, up, down) ?? liftLanding;

  // A bathroom carved from the bedroom opens onto its foot aisle. The separate WC keeps its hall door.
  const bath = frame.stairHall && pieces.find(p => p.room.type === "bath" && p.room.closet);
  const bedroom = bath && pieces.find(p => p.room.type === "bedroom" && p.door === bath.door &&
    Math.abs(p.rect[1] - bath.strip[0]) < .1 * k && Math.abs(p.doorZ - bath.doorZ) < .01);
  const suite = bath && bedroom ? { bath, bedroom, x: bath.strip[0], z: bath.doorZ - bath.door * .69 * k } : undefined;
  if (suite) {
    const { x, z, bedroom: bedRoom, bath: { strip: [, , back] } } = suite;
    walls.gap(0, x, z, .49 * k);
    for (const side of [-1, 1]) shell.box(x, .12 * k, z + side * .51 * k, .09, .65 * k, .045, "#886546");
    // Continue the WC partition behind the full width of the bed headboard, stopping clear of the outer window.
    const wc = pieces.find(p => p.room.type === "wc" && p.room.closet && p.door === bedRoom.door &&
      Math.abs(p.strip[1] - bedRoom.rect[0]) < .1 * k);
    if (wc) {
      const midZ = (bedRoom.rect[2] + bedRoom.rect[3]) / 2;
      const headEnd = bedRoom.door > 0 ? Math.min(wc.strip[2], midZ - 1.15 * k) : Math.max(wc.strip[3], midZ + 1.15 * k);
      walls.add(0, wc.strip[1], Math.min(wc.strip[2], headEnd), Math.max(wc.strip[2], headEnd), .62 * k);
    }
    // The wardrobe backs onto the bathroom, tucked clear of both corner windows.
    const wx = x + .56 * k, wz = back - .36 * k;
    if (!kitAt(shell, "wardrobe", wx, wz, -Math.PI / 2, { scale: [k, k, k] }, .14 * (k - 1)))
      shell.box(wx, .14 * k, wz, 1.04 * k, 2 * k, .61 * k, "#b18c68");
  }
  for (const [i, piece] of pieces.entries()) {
    if (i) yield;
    const { room, rect, door, doorX, doorZ } = piece, [l, r, n, f] = rect;
    shell.tag(place.id);
    // A home's rooms have their light baked (room-light.ts): the floor is laid once the furniture is known.
    const floorColor = roman ? romanFloorColor(place, room, finish) : (finish?.floors?.[room.type ?? ""] ?? planFloorColor(place.kind, room.type));
    const baked = lit && full && !underground && isHomeRoom(place, room);
    if (!baked) for (const part of piece.piece) shell.face(flat(part, .13 * k), floorColor);
    if (!roman) plankSeams(shell, room, rect, k, .132 * k, finish);
    if (!open) wallsOf(walls, piece, k, piece === suite?.bath);
    // The room's own frame: x across it about the middle of its clear rectangle, +z toward its door side. A room whose
    // hall lies toward -z is turned half round; a non-Roman hall room keeps the plan's axes (a nave's altar at the far end).
    const hall = !roman && isHallRoom(room.type), turn = hall ? 1 : door, cx = (l + r) / 2, cz = (n + f) / 2;
    // A galley alongside the WC shares its plumbing wall. Its back is the side partition, clear of the glass.
    const balcony = !!fixtures?.balconies?.length, across = piece === suite?.bedroom ? -1 : balcony && room.set === "galley" ? 1 : 0;
    const width = (across ? f - n : r - l) / k, depth = (across ? r - l : f - n) / k;
    const local = full ? citySolids() : anchorsOnly, recorded: PlacedFixture[] = [];
    // What the furnishing places is read from its records, drawn or not, so a home room's window spots are the same
    // whether the floor is drawn or laid out only for its people.
    const sink: MeshSink = { ...local, fixture: (fixture) => { recorded.push(fixture); local.fixture?.(fixture); } };
    const toRoom = ([x, z]: readonly number[]): [number, number] => {
      const u = turn * ((x ?? 0) - cx) / k, v = turn * ((z ?? 0) - cz) / k;
      return across ? [v * across, -u * across] : [u, v];
    };
    const doorAt = toRoom([doorX, doorZ]);
    const furnished = hall && place.cityArchitecture !== "roman"
      ? furnishRoom(local, place, room, { index, i, x: 0, z: 0, rw: width, far: -depth / 2, outerRight: width / 2, roman: false })
      : furnishPlanRoom(sink, place, room, { index, i, width, depth, front: FRONT, balcony, walk: { door: doorAt, apron: APRON } });
    const windows = !hall && !underground && WINDOW_ROOMS.has(room.type ?? "") && isHomeRoom(place, room)
      ? windowPlaces(glazed.map(([a, b]) => [toRoom(a), toRoom(b)] as const), width, depth, recorded, doorAt, [-turn, 0],
        frame.windows?.map(toRoom)) : [];
    const seated = furnished.homePlaces ?? [], homePlaces = [...seated, ...windows,
      ...!hall && isHomeRoom(place, room) ? standingPlaces(room, residentsAt(place, index), seated, width, depth, { door: doorAt, apron: APRON }, recorded) : []];
    for (const seat of furnished.seats) furnishRobot(local, seat);
    const inRoom = ([x, y, z]: readonly number[]): Point3 =>
      [cx + turn * (across ? -across * (z ?? 0) : x ?? 0) * k, (y ?? 0) * k, cz + turn * (across ? across * (x ?? 0) : z ?? 0) * k];
    const into = (p: readonly number[]): Point3 => plan(inRoom(p));
    const light = baked ? roomLight(rect, glazed, local.faces.map((face) => face.points.map(inRoom)), .13 * k, k) : null;
    if (light) litFloor(shell, piece.piece, .13 * k, floorColor, light, k);
    const spin = (turn > 0 ? 0 : Math.PI) + across * Math.PI / 2, own = (id: string): string => id.startsWith("kit/") ? `${index}.${i}:${id}` : id;
    for (const face of local.faces) furniture.push({ ...face, points: face.points.map(into), ...(face.figure && { figure: own(face.figure) }),
      ...(light && { shade: face.points.map((p) => { const [x, y, z] = inRoom(p); return light.piece(x, y, z); }) }) });
    if (hasBodies(local)) kit.push(...local.fixtures.map((f) => ({ ...f, at: into(f.at), heading: f.heading + spin,
      scale: f.scale.map((n) => n * k), ...(f.id && { id: own(f.id) }) })));
    if (hasBodies(local)) robotBodies.push(...projectRobotBodies(local.robotBodies, into, k, k, k).map((body) => ({ ...body, heading: body.heading + spin })));
    for (const seat of furnished.seats) {
      const at = into(seat.at), [x, , z] = into([seat.x, 0, seat.z]);
      const chair = seat.chair && {
        ...seat.chair, at: into(seat.chair.at), heading: seat.chair.heading + spin,
        scale: [seat.chair.scale[0] * k, seat.chair.scale[1] * k, seat.chair.scale[2] * k] as const,
        out: seat.chair.out * k, cushion: seat.chair.cushion * k,
        travel: [seat.chair.travel[0] * k, seat.chair.travel[1] * k] as const, back: seat.chair.back * k,
        ...(seat.chair.height !== undefined && { height: seat.chair.height * k }),
        ...(seat.chair.id !== undefined && { id: own(seat.chair.id) }),
      };
      seats.push({ ...seat, x, z, at, heading: (seat.heading ?? deskHeading) + spin, aisleX: across ? x : frame.x + cx + turn * seat.aisleX * k,
        ...(chair && { chair }), ...(seat.rest && { rest: scaleRest(seat.rest, k) }) });
    }
    const unturned = (p: readonly number[]): Point3 => [(p[0] ?? 0) * k, (p[1] ?? 0) * k, (p[2] ?? 0) * k];
    beds.push(...projectBeds(furnished.beds, unturned, k, k, k).map((bed) => ({ ...bed, at: into([bed.at[0] / k, bed.at[1] / k, bed.at[2] / k]),
      heading: bed.heading + spin })));
    if (furnished.label) labels.push({ name: furnished.label, at: into([0, .15, depth / 2 - .4]) });
    // The walk leaves by the door: onto the hall, or along the lane from the room's near edge.
    const apron = "apron" in furnished && typeof furnished.apron === "number" ? furnished.apron : APRON;
    passages.push({ door: [doorX, 0, doorZ], bounds: [l, r, Math.min(n, doorZ), Math.max(f, doorZ)], apron: apron * k, room: rooms.indexOf(room), ...(room.staffOnly && { staffOnly: true }),
      ...(homePlaces.length && { homePlaces: homePlaces.map(p => {
        const spot = projectHomePlace(p, inRoom, spin);
        if (across) spot.aisleX = (spot.approach?.at(-1) ?? spot.at)[0];
        return spot;
      }) }),
      ...(furnished.guests?.length && { guests: furnished.guests.map((guest) => ({ ...guest, at: inRoom(guest.at),
        heading: guest.heading + spin })) }) });
  }
  // A street door opens into the room on the facade first, so deeper rooms come first.
  passages.sort((a, b) => Math.abs(b.door[2] - hallZ) - Math.abs(a.door[2] - hallZ));
  suiteDoors(shell, walls, pieces, k, .62 * k);
  if (rooms.some((room) => room.type === "attic")) hoist(shell, frame, k, ceiling - base, finish);
  walls.draw(shell);
  yield;
  // Into the world a few thousand faces a step: a landmark's floor holds tens of thousands.
  function* placed(from: readonly MeshFace[], into: MeshFace[], owner?: string): WorkSteps<void> {
    for (let i = 0; i < from.length; i++) {
      if (i && i % PLACE_FACES === 0) yield;
      const face = from[i]!;
      into.push({ ...face, ...(owner && { owner }), points: face.points.map(plan) });
    }
  }
  if (full && fixtures) yield* placed(fixtures.faces, furniture, place.id);
  if (full) yield* placed(wellView(frame, index, k), furniture, place.id);
  for (const label of fixtures?.labels ?? []) labels.push({ name: label.name, at: plan(label.at) });
  yield;
  // The floor above a flight opens over it: the well shows the flights up from below.
  const opened = down && !frame.stairHall ? cutFlat(openWells(shell.faces, frame, index, .14 * k), wellRect(site, down), .14 * k) : openWells(shell.faces, frame, index, .14 * k);
  const stepFaces = "faces" in steps ? steps.faces : [];
  const faces: MeshFace[] = [];
  yield* placed([...opened, ...stepFaces], faces);
  // One at a time: a landmark's furniture is too many faces to pass as arguments.
  for (const face of furniture) faces.push(face);
  const aisle = wellAisle(frame, index, k);
  const walk = projectWalkFloor(walkable({ hallZ, aisle, passages, stairs, ...(lifts.length && { lifts }) }), index, base, k, plan);
  if (suite) {
    const bathPassage = walk.passages.find(p => p.room === rooms.indexOf(suite.bath.room))!;
    const bedroomPassage = walk.passages.find(p => p.room === rooms.indexOf(suite.bedroom.room))!;
    bathPassage.door = plan([suite.x, 0, suite.z]);
    bathPassage.via = bedroomPassage;
  }
  // A French door belongs to the room just inside the facade. Two people can share its iron balcony.
  for (const { door: [u, v], out: [nx, nz], depth, y } of fixtures?.balconies ?? []) {
    const inset = Math.max(.35, depth);
    const heading = Math.atan2(nz, nx), at = plan([u - nx * inset, .14 * k, v - nz * inset]);
    const passage = walk.passages.find(({ bounds: [l, r, n, f], homePlaces }) =>
      homePlaces?.length && at[0] > l && at[0] < r && at[2] > n && at[2] < f);
    if (!passage) continue;
    const door = plan([u, y, v]);
    for (const d of [-.2, .2]) {
      const outside = plan([u + nx * depth * .51 - nz * d, y, v + nz * depth * .51 + nx * d]);
      (passage.balconies ??= []).push({ at, aisleX: at[0], heading, posture: "standing", balcony: { at: outside, door, rail: depth * .49 } });
    }
  }
  const partitions = walls.edges().map(([a, b]): Edge => [plan(a), plan(b)]);
  if (hasBodies(shell)) kit.push(...shell.fixtures.map((f) => ({ ...f, at: plan(f.at) })));
  return {
    id: place.id, ...walk, frame, ceiling, faces, ...(full && { robotBodies }), partitions, seats, beds, labels, fixtures: kit,
  };
}

// A room's walls: along each edge of its cell, with its door in the edge on the hall, the side wall on its lane, or
// the edge where its lane ends.
function wallsOf(walls: FloorWalls, { strip, door, doorX, doorZ, lane, side, tier }: RoomPiece, k: number, enSuite: boolean): void {
  const [x0, x1, z0, z1] = strip, near = door > 0 ? z1 : z0, far = door > 0 ? z0 : z1;
  const opening = Math.min(.55 * k, (x1 - x0) / 3);
  walls.add(1, near, x0, x1, tier ? .62 * k : .45 * k);
  walls.add(1, far, x0, x1, .62 * k);
  for (const x of [x0, x1]) walls.add(0, x, z0, z1, .62 * k);
  if (enSuite) return;
  if (!lane || !tier) walls.gap(1, near, doorX, opening);
  else if (side) walls.gap(0, lane[0] >= x1 - 1e-6 ? lane[0] : lane[1], doorZ - door * APRON * k, .55 * k);
  else walls.gap(1, near, doorX, LANE * k / 2);
}
