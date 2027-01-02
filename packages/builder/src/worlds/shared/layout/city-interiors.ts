import { sofa } from "./sofa.ts";
import { homeSeat, homeStand, type HomePlace, type RestTag } from "./home-place.ts";
import { robotEnamel, robotHardware } from "./robot-hardware.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { anchorsOnly, citySolids, materialRgb } from "./city-solids.ts";
import { chair, chairTop, deskHeading, desk, deskSpec, FLOOR, plant, rug, seatBoxes } from "./furniture.ts";
import type { CitySolids, MeshSink } from "./city-solids.ts";
import { staircase } from "./floor-architecture.ts";
import { fitFixture, kitBathroom, kitBed, kitChair, kitchenWork, kitFridge, kitKitchenRun, kitTable } from "./kit-furnish.ts";
import { bedEdges, bedPillows, bedQuilt, modernBedding } from "./city-beds.ts";
import { romanHouseRoom, romanHouseRooms, romanWorkstation } from "./roman-interiors.ts";
import { furnishVenue, venueFloorColor } from "./venue-programs.ts";
import type { GuestPlace } from "./venue-kit.ts";
import { furnishOrgRoom, isOrgRoomType, orgFloorColor } from "./org-interiors.ts";
import { furnishHallRoom, hallFloorColor } from "./hall-interiors.ts";
import type { Bed, InteriorPlace, InteriorSeat, LocalPassage, PlanLabel, PlanRoom, Pose, Edge } from "./interior-types.ts";
import type { FloorStairs } from "./interior-types.ts";
import type { Person } from "@noopolis/model";
import { bodyScaleOf, isMinor } from "@noopolis/model";

// What a workstation reads from the place it stands in: roman workplaces keep their own furnishing.
interface WorkPlace { cityArchitecture?: string | undefined; use: string; kind?: string | undefined }

const textiles = ["#cc846f", "#80a4ad", "#b5aa72", "#82ad93", "#bf91a0", "#c69769"];
export { chair, desk, plant, rug };
// Only a built mesh keeps robot bodies; the anchors-only sink has none.
export const hasBodies = (m: MeshSink): m is CitySolids => "robotBodies" in m;
const textile = (n: number): string => textiles[n % textiles.length] ?? "";

function bed(m: MeshSink, x: number, z: number, room: PlanRoom, col: string): Bed[] {
  const w = room.people.length > 1 ? 2.08 : 1.35;
  if (kitBed(m, x, z, w + .13, 2.29, modernBedding.mattress, col, (room.sleepers ?? room.people)[0]?.id)) {
    const side = x + w / 2 + .45;
    fitFixture(m, "nightstand", side, .14, z - .79, .64, .49, .58);
    fitFixture(m, "table-lamp", side, .63, z - .79, .37, .49, .32);
    return bedPillows(m, room, x, z, w, modernBedding, true);
  }
  m.box(x, 0.14, z, w + 0.13, 0.18, 2.29, "#9a7258");
  m.box(x, .32, z, w, modernBedding.mattress - .32, modernBedding.depth, "#f1dfbc");
  bedQuilt(m, x, z, w, modernBedding, -.355, col);
  m.box(x, modernBedding.quilt - .012, z - 0.21, w + 0.04, 0.03, 0.17, "#e6d5b5");
  const beds = bedPillows(m, room, x, z, w, modernBedding);
  m.box(x, 0.29, z - 1.13, w + 0.17, 0.68, 0.14, "#ac835e");
  const side = x + w / 2 + 0.45;
  m.box(side, 0.14, z - 0.79, 0.64, 0.49, 0.58, "#b98f64");
  m.box(side, 0.63, z - 0.79, 0.12, 0.23, 0.12, "#8d7759");
  m.box(side, 0.85, z - 0.79, 0.37, 0.27, 0.32, "#f1cf85");
  return beds;
}
export function living(m: MeshSink, x: number, z: number): HomePlace[] {
  rug(m, x, z + 0.28, 3.65, 2.81, "#91aaa0");
  const spots = sofa(m, x, z - .94, 2.86, .72, deskHeading);
  if (!kitTable(m, "coffee-table", x, z + .56, 1.51, .84, .74, "#d9af78")) {
    m.box(x, 0.18, z + 0.56, 1.17, 0.46, 0.63, "#aa855f");
    m.box(x, 0.62, z + 0.56, 1.51, 0.12, 0.84, "#d9af78");
    m.box(x - 0.31, 0.74, z + 0.57, 0.42, 0.065, 0.33, "#79a59e");
  }
  plant(m, x + 2.0, z - .98, 0, 1.13);
  return [...spots, homeStand(x - 1.4, z + .6, 0), homeStand(x + 1.4, z + .6, Math.PI)];
}
export function kitchen(m: MeshSink, x: number, z: number): HomePlace[] {
  const kit = kitKitchenRun(m, { x: x - .7, back: z - 1.95, length: 3, depth: .62, sink: true, hob: true, side: -1 });
  if (!kitFridge(m, x + 1.56, z - 1.95, .7, .7) || !kit) kitchenStandIn(m, x, z);
  const spots: HomePlace[] = [];
  for (const row of [1, -1]) for (const side of [-1, 1]) {
    const sx = x + side * .83, sz = z + .48 + row * .87, facing = -row * deskHeading;
    if (!kit || !kitChair(m, "dining-chair", sx, sz, facing, chairTop)) chair(m, sx, sz, "#cf9c6e", facing);
    spots.push(homeSeat(sx, chairTop, sz, facing, .31, x + side * 1.37, { kind: "table", top: .88 - chairTop }));
  }
  // The cook stands before the stand-in's hob, the worktop's face a step ahead; the kit's cooker moves the spot to it
  // (kitchenWork).
  spots.push(homeStand(x - 1.64, z - .685, -Math.PI / 2, true, { kind: "stove", top: .92, front: .26 }));
  if (kit && kitTable(m, "dining-table", x, z + .48, 1.88, 1.12, .88, "#d7b47f")) return spots;
  m.box(x, 0.13, z + 0.48, 0.42, 0.63, 0.43, "#9a7c5c");
  m.box(x, 0.75, z + 0.48, 1.88, 0.13, 1.12, "#d7b47f");
  m.oval(x, 0.9, z + 0.49, 0.24, 0.18, "#a16e55");
  return spots;
}
function kitchenStandIn(m: MeshSink, x: number, z: number): void {
  m.box(x - 0.65, 0.14, z - 1.47, 3.07, 0.85, 0.96, "#85a39a");
  m.box(x - 0.65, 0.95, z - 1.47, 3.2, 0.11, 1.05, "#eddfc5");
  m.box(x - 0.09, 1.066, z - 1.48, 0.83, 0.025, 0.65, "#8d9f9d");
  for (const dx of [-0.17, 0.17])
    for (const dz of [-0.15, 0.15]) m.oval(x - 1.64 + dx, 1.077, z - 1.47 + dz, 0.12, 0.11, "#465459", 8);
  m.box(x + 1.56, 0.14, z - 1.45, 0.86, 1.68, 0.93, "#c4cec0");
  m.box(x + 1.26, 0.78, z - 0.965, 0.075, 0.39, 0.06, "#798c81");
}
export function furnishWorkstation(m: MeshSink, x: number, z: number, place: WorkPlace, person: Person): Pose {
  if (place.cityArchitecture === "roman") return romanWorkstation(m, x, z, place.use, person.role);
  const school = place.kind === "school", child = isMinor(person), spec = deskSpec(school, child);
  desk(m, x, z, school, child);
  const rest: RestTag = { kind: "desk", floor: spec.seatTop - FLOOR, top: spec.deskTop - spec.seatTop, front: spec.front };
  return { seated: true, seatTop: spec.seatTop, seatOffset: spec.seatOffset, rest };
}
function bathroom(m: MeshSink, x: number, z: number): HomePlace {
  m.ground(x, z, 5.24, 4.69, 0.148, "#b3c6b7");
  for (let i = -2; i <= 2; i++) m.ground(x + i * 0.87, z, 0.027, 4.66, 0.151, "#d4d8bf");
  for (let i = -2; i <= 2; i++) m.ground(x, z + i * 0.85, 5.21, 0.027, 0.152, "#d4d8bf");
  const stand = kitBathroom(m, { x, w: 5.2, back: z - 2.3, front: z + 2.3, doorX: x });
  if (stand) return homeStand(stand[0], stand[2], -deskHeading);
  m.box(x - 1.56, 0.16, z - 0.22, 1.2, 0.52, 2.53, "#f1ebd2");
  m.ground(x - 1.56, z - 0.22, 0.88, 2.15, 0.693, "#9dbfba");
  m.box(x + 0.14, 0.16, z - 1.29, 0.91, 0.7, 0.73, "#84a99e");
  m.box(x + 0.14, 0.86, z - 1.29, 1.02, 0.12, 0.81, "#eee9cc");
  m.oval(x + 0.14, 0.988, z - 1.29, 0.31, 0.21, "#a1bdb2");
  m.box(x + 1.48, 0.16, z - 1.31, 0.53, 0.75, 0.31, "#e5e6cc");
  m.box(x + 1.48, 0.17, z - 0.92, 0.54, 0.36, 0.73, "#eae9d3");
  m.oval(x + 1.48, 0.535, z - 0.93, 0.22, 0.26, "#bcc7ba");
  rug(m, x + 0.25, z + 0.49, 1.42, 0.85, "#8aa99b");
  return homeStand(x + .14, z - .7, -deskHeading);
}
// An upper floor kept for storage: shelving along the back wall and stacked crates.
function storage(m: MeshSink, x: number, z: number): void {
  for (const dx of [-1.9, 0, 1.9]) {
    if (fitFixture(m, "stock-shelves", x + dx, .14, z - 1.9, 1.6, 1.7, .5)) continue;
    m.box(x + dx, 0.14, z - 1.9, 1.6, 1.7, 0.5, "#9c8466");
    for (const y of [0.55, 1.05, 1.5]) m.box(x + dx, y, z - 1.82, 1.5, 0.3, 0.36, textile(Math.round(dx + y * 3)));
  }
  for (const [dx, dz, size] of [[-1.4, 0.6, 0.7], [-0.6, 0.9, 0.6], [1.2, 0.4, 0.8], [1.3, 1.4, 0.55]] as const) {
    if (fitFixture(m, "trunk", x + dx, .14, z + dz, size, size * .8, size)) continue;
    m.box(x + dx, 0.14, z + dz, size, size * 0.8, size, "#b8935f");
  }
}
function windowPane(m: MeshSink, x: number, z: number): void {
  m.box(x, 1.02, z, 1.5, 0.85, 0.08, "#e8d9b8");
  m.box(x, 1.085, z + 0.047, 1.36, 0.7, 0.045, "#91b6b2");
  m.box(x, 1.09, z + 0.073, 0.07, 0.7, 0.04, "#e8d9b8");
}
// The size of one furnished room of a place's plan, in the interior's own metres: width, then depth.
export const nominalRoom = (kind: string): [number, number] =>
  kind === "school" ? [9.4, 6.85] : kind === "house" ? [5.45, 4.9] : [6.8, 6.3];

export const roomFloorColor = (kind: string, type: string | undefined): string => venueFloorColor(type) ?? orgFloorColor(type) ?? hallFloorColor(type) ??
  (kind === "house" ? (type === "kitchen" ? "#c2cbb9" : "#e0c093") : kind === "school" ? "#d6c799" : "#b4c6b6");

// Where a room's furnishing stands: its floor and room index, centre, width, back wall and right wall.
export interface RoomSlot { index: number; i: number; x: number; z: number; rw: number; far: number; outerRight: number; roman: boolean }
export interface FurnishedRoom { label: string; seats: InteriorSeat[]; beds: Bed[]; guests?: GuestPlace[] | undefined; homePlaces?: HomePlace[] | undefined }

/** One room's furniture and the seats and beds of its people, around its centre. Robots are drawn by the caller. */
export function furnishRoom(m: MeshSink, place: InteriorPlace, room: PlanRoom, slot: RoomSlot): FurnishedRoom {
  const { index, i, x, z, rw, far, outerRight, roman } = slot;
  const house = place.kind === "house", school = place.kind === "school";
  const seats: InteriorSeat[] = [], beds: Bed[] = [];
  let homePlaces: HomePlace[] | undefined;
  let label = room.name, venue: ReturnType<typeof furnishVenue>;
  if (roman && house) {
    const furnishing = romanHouseRoom(m, room, x, z);
    label = furnishing.label;
    if (furnishing.beds) beds.push(...furnishing.beds);
    room.people.forEach((p, k) => {
      const sx = x + (furnishing.x ?? 0) + k * .74, sz = z + (furnishing.z ?? 0);
      seats.push({ p, x: sx, z: sz, at: [sx, 0, sz], aisleX: room.people.length > 1 ? sx : x + rw * .3,
        station: furnishing.station, child: room.child });
    });
  } else if (roman) {
    // Non-house Roman rooms never fall into modern kit fixtures, pews, desks or appliances.
    if (room.people.length) {
      const across = school ? 4 : 2, stride = school ? 1.65 : 2.35;
      room.people.forEach((p, k) => {
        const dx = x + ((k % across) - (across - 1) / 2) * stride;
        const dz = z + (Math.floor(k / across) - 0.5) * 2.25 + 0.41;
        m.tag(p.id);
        const pose = romanWorkstation(m, dx, dz, place.use || "archive", p.role);
        seats.push({ p, x: dx, z: dz - 0.74, at: [dx, 0, dz - 0.74], aisleX: dx + (Math.sign(x - dx) || 1) * stride / 2, ...pose });
      });
      m.tag(place.id);
    } else {
      m.box(x, .14, far + .72, Math.min(1.6, rw - .8), .72, .68, "#d4c7b0");
      m.box(x, .86, far + .72, Math.min(1.7, rw - .7), .08, .74, "#eae2d2");
    }
  } else if (room.type === "bedroom") {
    rug(m, x + 0.77, z + 0.38, 2.07, 2.52, textile(index + i + 2));
    beds.push(...bed(m, x - 0.59, z - 0.24, room, textile(index + i)));
    if (!fitFixture(m, "wardrobe", outerRight - .54, .14, far + .85, 1.27, 1.25, .75, Math.PI)) {
      m.box(outerRight - 0.54, 0.14, far + 0.85, 0.67, 1.17, 1.18, "#b18c68");
      m.box(outerRight - 0.54, 1.29, far + 0.85, 0.75, 0.1, 1.27, "#cfac80");
    }
    // Each resident leaves their own side of the bed before joining the common aisle.
    room.people.forEach((p, k) => {
      const sx = x + .94 + k * 1.04;
      seats.push({ p, x: sx, z: z + 1.12 - k * .22, at: [sx, 0, z + 1.12 - k * .22], child: room.child, aisleX: sx });
    });
  } else if (!roman && (room.type === "living" || room.type === "apartment")) homePlaces = living(m, x, z);
  else if (!roman && room.type === "kitchen") homePlaces = kitchenWork(m, (sink) => kitchen(sink, x, z));
  else if (!roman && room.type === "bath") homePlaces = [bathroom(m, x, z)];
  else if (!roman && room.type === "storage") storage(m, x, z);
  else if (!roman && room.type === "spare-office") for (const dx of [-1.2, 1.2]) for (const dz of [-.9, 1.3]) desk(m, x + dx, z + dz, false, false);
  else if (!roman && furnishHallRoom(m, room.type, x, z, rw, far)) {
    // A hall room filling the floor area it was given, furnished by hall-interiors.
  }
  else if ((venue = roman ? undefined : furnishVenue({ m, x, w: rw - .2, back: far + .07, front: far + 2 * (z - far) - .85, door: x, owner: place.id,
    walk: { door: [x, far + 2 * (z - far)], apron: 2 * (z - far) * .15 } }, room))) {
    seats.push(...venue.seats);
  } else if (!roman && furnishOrgRoom(m, room.type, x, z, far)) {
    // Specialized organization room furnished by org-interiors.
  } else {
    const across = school ? 4 : 2,
      stride = school ? 1.65 : 2.35;
    room.people.forEach((p, k) => {
      const dx = x + ((k % across) - (across - 1) / 2) * stride,
        dz = z + (Math.floor(k / across) - 0.5) * 2.25 + 0.41;
      m.tag(p.id);
      const pose = furnishWorkstation(m, dx, dz, place, p), sz = dz - (pose.seatOffset ?? .74);
      seats.push({ p, x: dx, z: sz, at: [dx, 0, sz], aisleX: dx + (Math.sign(x - dx) || 1) * stride / 2, ...pose });
    });
    m.tag(place.id);
    if (school && !roman) m.box(x + 1.14, 1.05, far + 0.15, 2.95, 0.81, 0.085, "#527a70");
    if (!roman) plant(m, outerRight - 0.57, far + 0.68, 0, 0.98);
  }
  return { label, seats, beds, homePlaces: beds.length ? bedEdges(beds) : homePlaces, guests: venue?.guests };
}

export interface InteriorFloor<M> {
  mesh: M;
  seats: InteriorSeat[];
  beds: Bed[];
  labels: PlanLabel[];
  stairs: FloorStairs | null;
  hallZ: number;
  passages: LocalPassage[];
  partitions: Edge[];
  width: number;
  depth: number;
  bounds: number[];
  height: number;
}

export function interiorMesh(place: InteriorPlace, index: number, embedded?: boolean): InteriorFloor<CitySolids>;
export function interiorMesh(place: InteriorPlace, index: number, embedded: boolean, m: MeshSink | undefined): InteriorFloor<MeshSink>;
export function interiorMesh(place: InteriorPlace, index: number, embedded = false, m: MeshSink = citySolids()): InteriorFloor<MeshSink> {
  const house = place.kind === "house",
    school = place.kind === "school";
  const architecture = place.use === "apartments"
    ? (place.unitSites[index] || place.unitSites[0])?.cityArchitecture : place.cityArchitecture;
  const roman = architecture === "roman";
  const plan = place.plan.floors[index] ?? [];
  const rooms: readonly PlanRoom[] = roman && house ? romanHouseRooms(plan) : plan;
  const hasOrgRooms = !house && !school && rooms.some((r) => isOrgRoomType(r.type));
  const cols = house || hasOrgRooms ? Math.min(3, Math.ceil(rooms.length / 2) || 1) : Math.min(rooms.length, 3);
  const rows = Math.ceil(rooms.length / cols),
    [rw, rd] = nominalRoom(place.kind),
    hall = place.plan.floors.length > 1 ? 2.55 : 1.22;
  const w = cols * rw,
    d = rows * rd + hall,
    seats: InteriorSeat[] = [], beds: Bed[] = [],
    labels: PlanLabel[] = [],
    partitions: Edge[] = [];
  const back = -d / 2,
    left = -w / 2,
    right = w / 2;
  m.tag(place.id);
  m.box(0, -0.42, 0, w + 0.61, 0.48, d + 0.61, "#837c6a");
  m.box(0, 0.035, 0, w + 0.31, 0.1, d + 0.31, "#dfcfab");
  const hallZ = back + rd + hall / 2;
  const passages: LocalPassage[] = [];
  m.ground(0, hallZ, w, hall, 0.143, "#d7bd93");
  const stairs = staircase(m, place.id, right - 1.4, 0.145, hallZ, index, place.plan.floors.length, 0.88);
  for (const [i, room] of rooms.entries()) {
    const col = i % cols,
      row = Math.floor(i / cols);
    const x = left + (col + 0.5) * rw,
      z = back + (row + 0.5) * rd + (row ? hall : 0);
    const outerLeft = x - rw / 2,
      outerRight = x + rw / 2,
      far = z - rd / 2,
      near = z + rd / 2;
    const floor = roomFloorColor(place.kind, room.type);
    m.tag(place.id);
    m.ground(x, z, rw - 0.09, rd - 0.09, 0.14, floor);
    if (house && room.type !== "kitchen") {
      for (let j = 1; j < 8; j++) m.ground(x, far + (rd * j) / 8, rw - 0.13, 0.019, 0.143, "#caa981");
    }
    // Embedded floors share the exterior of their street building.
    if (!row && !embedded) {
      m.box(x, 0.14, far, rw, 1.96, 0.13, house ? "#e5c7a5" : "#d6ceae");
      windowPane(m, x - 0.56, far + 0.085);
    }
    if (!embedded || col > 0) {
      const height = col === 0 ? 0.4 : 0.86;
      m.box(outerLeft, 0.14, z, 0.13, height, rd, "#e4d8bd");
      if (col > 0)
        partitions.push([
          [outerLeft, 0.14 + height, far],
          [outerLeft, 0.14 + height, near],
        ]);
    }
    if (!embedded && col === cols - 1) m.box(outerRight, 0.14, z, 0.14, 1.03, rd, "#dccbad");
    const doorZ = row ? far : near;
    const passage: LocalPassage = { door: [x, 0, doorZ], bounds: [outerLeft, outerRight, far, near], ...(room.staffOnly && { staffOnly: true }) };
    passages.push(passage);
    for (const side of [-1, 1]) {
      const middle = x + side * (rw / 4 + 0.29),
        width = rw / 2 - 0.61;
      m.box(middle, 0.14, doorZ, width, 0.56, 0.15, "#e4d8be");
      partitions.push([
        [middle - width / 2, 0.7, doorZ],
        [middle + width / 2, 0.7, doorZ],
      ]);
    }
    if (row && !embedded) m.box(x, 0.14, near, rw, 0.32, 0.14, "#e4d8be");
    const furnished = furnishRoom(m, place, room, { index, i, x, z, rw, far, outerRight, roman });
    if (furnished.homePlaces?.length) passage.homePlaces = furnished.homePlaces;
    if (furnished.guests?.length) passage.guests = furnished.guests;
    seats.push(...furnished.seats);
    beds.push(...furnished.beds);
    const label = furnished.label;
    labels.push({ name: label, at: [x, 0.15, near - 0.4] });
  }
  if (house && rooms.length < cols * rows) {
    const x = right - rw / 2,
      z = back + (rows - 0.5) * rd + hall;
    m.tag(place.id);
    m.ground(x, z, rw - 0.15, rd - 0.15, 0.14, "#aec195");
    m.ground(x, z - 0.75, rw - 0.25, 0.62, 0.15, "#d2caae");
    plant(m, x + 1.52, z + 0.69, 0, 1.33);
    plant(m, x + 0.26, z + 1.56, 0, 1.14);
    chair(m, x - 1.06, z + 0.52, "#b79769");
    labels.push({ name: "Terrace", at: [x, 0.15, z + rd / 2 - 0.4] });
  }
  for (const seat of seats) furnishRobot(m, seat);
  return {
    mesh: m,
    seats,
    beds,
    labels,
    stairs,
    hallZ, passages,
    partitions,
    width: w,
    depth: d,
    bounds: [left - 0.5, right + 0.5, back - 0.5, d / 2 + 0.5],
    height: 2.15,
  };
}

export function furnishRobot(m: MeshSink, seat: InteriorSeat, heading = seat.heading ?? deskHeading, floorY = .14): void {
  const { p, x, z, seated } = seat;
  const scale = seat.child ? .77 : bodyScaleOf(p);
  const hip = seated ? 0.71 : 0.46 * scale, head = hip + 0.48 * scale;
  seat.at = [x, head + 0.35 * scale, z];
  if (m === anchorsOnly || !hasBodies(m)) return;

  const hardware = robotHardware(p.id), enamel = robotEnamel(hardware);
  m.robotBodies.push({
    id: p.id, hardware, ink: materialRgb(enamel), heading, scale,
    at: [x, seated ? (seat.seatTop ?? chairTop) - robotSeatHeight * scale : floorY, z],
    posture: seated ? "seated" : seat.station ? "working" : "standing",
    ...(seat.rest && { rest: seat.rest }),
  });
  m.tag(p.id);
  m.figure(p.id);
  const width = hardware.chassis === "armoured" ? 0.52 : 0.44;
  const box = seatBoxes(m, x, z, heading);
  for (const side of [-1, 1]) {
    box(x + side * 0.14 * scale, 0.15, z + 0.06, 0.17 * scale, hip - 0.12, 0.21 * scale, "#677977");
    box(x + side * 0.14 * scale, 0.14, z + 0.13, 0.21 * scale, 0.14, 0.31 * scale, enamel);
    box(
      x + side * (width / 2 + 0.04) * scale,
      hip + 0.21 * scale,
      z + (seat.station ? .22 : .07),
      0.15 * scale,
      0.24 * scale,
      seated || seat.station ? 0.45 : 0.2,
      enamel,
    );
  }
  box(x, hip, z, width * scale, 0.43 * scale, 0.32 * scale, enamel);
  box(x, hip + 0.11 * scale, z + 0.17 * scale, 0.27 * scale, 0.14 * scale, 0.04, "#536765");
  box(x, head, z, 0.49 * scale, 0.37 * scale, 0.36 * scale, enamel);
  box(x, head + 0.06 * scale, z + 0.185 * scale, 0.39 * scale, 0.22 * scale, 0.04, "#3f5656");
  m.figure(null);
}
