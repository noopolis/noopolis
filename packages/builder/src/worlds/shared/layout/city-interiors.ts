import { robotEnamel, robotHardware } from "./robot-hardware.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { anchorsOnly, citySolids, materialRgb } from "./city-solids.ts";
import type { CitySolids, MeshSink } from "./city-solids.ts";
import { staircase } from "./floor-architecture.ts";
import { bedPillows, modernBedding } from "./city-beds.ts";
import { romanHouseRoom, romanHouseRooms, romanWorkstation } from "./roman-interiors.ts";
import { furnishVenueRoom, venueFloorColor } from "./city-venues.ts";
import { furnishOrgRoom, isOrgRoomType, orgFloorColor } from "./org-interiors.ts";
import { furnishHallRoom, hallFloorColor } from "./hall-interiors.ts";
import type { Bed, InteriorPlace, InteriorSeat, LocalPassage, PlanLabel, PlanRoom, Pose, Edge } from "./interior-types.ts";
import type { FloorStairs } from "./interior-types.ts";
import type { Person } from "@noopolis/model";

// What a workstation reads from the place it stands in: roman workplaces keep their own furnishing.
interface WorkPlace { cityArchitecture?: string | undefined; use: string; kind?: string | undefined }

const textiles = ["#cc846f", "#80a4ad", "#b5aa72", "#82ad93", "#bf91a0", "#c69769"];
// Only a built mesh keeps robot bodies; the anchors-only sink has none.
export const hasBodies = (m: MeshSink): m is CitySolids => "robotBodies" in m;
const textile = (n: number): string => textiles[n % textiles.length] ?? "";
const deskHeading = Math.PI / 2;
const chairTop = .65;

// Desks face +Z. Turn the seat, backrest and distant body together at meeting tables.
type Box = MeshSink["box"];
function seatBoxes(m: MeshSink, x: number, z: number, heading: number): Box {
  if (heading === deskHeading || m === anchorsOnly) return m.box;
  const yaw = heading - deskHeading, c = Math.cos(yaw), s = Math.sin(yaw);
  return (px, y, pz, w, h, d, color): void => m.box(
    x + c * (px - x) - s * (pz - z), y, z + s * (px - x) + c * (pz - z), w, h, d, color, yaw,
  );
}
export function plant(m: MeshSink, x: number, z: number, y = 0, size = 1): void {
  m.box(x, y, z, 0.43 * size, 0.42 * size, 0.43 * size, "#c48c6e");
  m.crown(x, y + 0.34 * size, z, 0.39 * size, 0.7 * size, "#74a080");
}
function rug(m: MeshSink, x: number, z: number, w: number, d: number, col: string): void {
  m.ground(x, z, w, d, 0.145, col);
  m.ground(x, z, w - 0.16, d - 0.16, 0.151, "#ead5ab");
  m.ground(x, z, w - 0.25, d - 0.25, 0.16, col);
}
export function chair(m: MeshSink, x: number, z: number, col: string, heading = deskHeading): void {
  const box = seatBoxes(m, x, z, heading);
  box(x, 0.14, z, 0.44, 0.4, 0.47, "#8a7c67");
  box(x, 0.51, z, 0.65, chairTop - 0.51, 0.62, col);
  box(x, 0.62, z - 0.26, 0.65, 0.43, 0.11, col);
}
function bed(m: MeshSink, x: number, z: number, room: PlanRoom, col: string): Bed[] {
  const w = room.people.length > 1 ? 2.08 : 1.35;
  m.box(x, 0.14, z, w + 0.13, 0.29, 2.29, "#9a7258");
  m.box(x, 0.4, z, w, modernBedding.mattress - 0.4, modernBedding.depth, "#f1dfbc");
  m.box(x, 0.625, z + 0.32, w + 0.03, modernBedding.quilt - 0.625, 1.35, col);
  m.box(x, 0.708, z - 0.21, w + 0.04, 0.03, 0.17, "#e6d5b5");
  const beds = bedPillows(m, room, x, z, w, modernBedding);
  m.box(x, 0.29, z - 1.13, w + 0.17, 0.68, 0.14, "#ac835e");
  const side = x + w / 2 + 0.45;
  m.box(side, 0.14, z - 0.79, 0.64, 0.49, 0.58, "#b98f64");
  m.box(side, 0.63, z - 0.79, 0.12, 0.23, 0.12, "#8d7759");
  m.box(side, 0.85, z - 0.79, 0.37, 0.27, 0.32, "#f1cf85");
  return beds;
}
function living(m: MeshSink, x: number, z: number): void {
  rug(m, x, z + 0.28, 3.65, 2.81, "#91aaa0");
  m.box(x, 0.19, z - 0.94, 2.86, 0.38, 1.07, "#a26c59");
  m.box(x, 0.52, z - 1.27, 2.93, 0.61, 0.32, "#ce8c70");
  for (const side of [-1, 1]) {
    m.box(x + side * 0.63, 0.54, z - 0.83, 1.17, 0.18, 0.7, "#e4a586");
    m.box(x + side * 1.35, 0.48, z - 0.85, 0.26, 0.43, 1.03, "#c7876b");
  }
  m.box(x, 0.18, z + 0.56, 1.17, 0.46, 0.63, "#aa855f");
  m.box(x, 0.62, z + 0.56, 1.51, 0.12, 0.84, "#d9af78");
  m.box(x - 0.31, 0.74, z + 0.57, 0.42, 0.065, 0.33, "#79a59e");
  plant(m, x + 2.07, z - 1.32, 0, 1.13);
}
function kitchen(m: MeshSink, x: number, z: number): void {
  m.box(x - 0.65, 0.14, z - 1.47, 3.07, 0.85, 0.96, "#85a39a");
  m.box(x - 0.65, 0.95, z - 1.47, 3.2, 0.11, 1.05, "#eddfc5");
  m.box(x - 0.09, 1.066, z - 1.48, 0.83, 0.025, 0.65, "#8d9f9d");
  for (const dx of [-0.17, 0.17])
    for (const dz of [-0.15, 0.15]) m.oval(x - 1.64 + dx, 1.077, z - 1.47 + dz, 0.12, 0.11, "#465459", 8);
  m.box(x + 1.56, 0.14, z - 1.45, 0.86, 1.68, 0.93, "#c4cec0");
  m.box(x + 1.26, 0.78, z - 0.965, 0.075, 0.39, 0.06, "#798c81");
  for (const side of [-1, 1]) chair(m, x + side * 0.83, z + 0.9, "#cf9c6e");
  m.box(x, 0.13, z + 0.48, 0.42, 0.63, 0.43, "#9a7c5c");
  m.box(x, 0.75, z + 0.48, 1.88, 0.13, 1.12, "#d7b47f");
  m.oval(x, 0.9, z + 0.49, 0.24, 0.18, "#a16e55");
}
function desk(m: MeshSink, x: number, z: number, school: boolean, child: boolean): void {
  const w = school ? 1.08 : 1.61,
    top = school && child ? 0.82 : 0.91;
  for (const side of [-1, 1]) m.box(x + side * (w / 2 - 0.13), 0.14, z, 0.12, top - 0.14, 0.67, "#847b69");
  m.box(x, top, z, w, 0.13, 0.83, school ? "#d1ae7c" : "#d4b38b");
  if (school) {
    const writing = z - (child ? 0.21 : 0.08);
    m.box(x - 0.11, top + 0.135, writing, 0.44, 0.046, 0.34, "#a8bdad");
    m.box(x + 0.25, top + 0.14, writing + 0.08, 0.24, 0.03, 0.14, "#e3d4a8");
  } else {
    // The screen faces the seated robot across the keyboard.
    m.box(x, 1.05, z + 0.2, 0.13, 0.31, 0.13, "#697572");
    m.box(x, 1.32, z + 0.2, 0.92, 0.55, 0.1, "#56696b");
    m.box(x, 1.365, z + 0.139, 0.8, 0.43, 0.03, "#9ec6bd");
    m.box(x, 1.047, z - 0.14, 0.62, 0.033, 0.21, "#738683");
  }
  chair(m, x, z - 0.73, school ? "#83a39a" : "#7f9b96");
}
export function furnishWorkstation(m: MeshSink, x: number, z: number, place: WorkPlace, person: Person): Pose {
  if (place.cityArchitecture === "roman") return romanWorkstation(m, x, z, place.use, person.role);
  desk(m, x, z, place.kind === "school", person.householdRole === "child");
  return { seated: true };
}
function bathroom(m: MeshSink, x: number, z: number): void {
  m.ground(x, z, 5.24, 4.69, 0.148, "#b3c6b7");
  for (let i = -2; i <= 2; i++) m.ground(x + i * 0.87, z, 0.027, 4.66, 0.151, "#d4d8bf");
  for (let i = -2; i <= 2; i++) m.ground(x, z + i * 0.85, 5.21, 0.027, 0.152, "#d4d8bf");
  m.box(x - 1.56, 0.16, z - 0.22, 1.2, 0.52, 2.53, "#f1ebd2");
  m.ground(x - 1.56, z - 0.22, 0.88, 2.15, 0.693, "#9dbfba");
  m.box(x + 0.14, 0.16, z - 1.29, 0.91, 0.7, 0.73, "#84a99e");
  m.box(x + 0.14, 0.86, z - 1.29, 1.02, 0.12, 0.81, "#eee9cc");
  m.oval(x + 0.14, 0.988, z - 1.29, 0.31, 0.21, "#a1bdb2");
  m.box(x + 1.48, 0.16, z - 1.31, 0.53, 0.75, 0.31, "#e5e6cc");
  m.box(x + 1.48, 0.17, z - 0.92, 0.54, 0.36, 0.73, "#eae9d3");
  m.oval(x + 1.48, 0.535, z - 0.93, 0.22, 0.26, "#bcc7ba");
  rug(m, x + 0.25, z + 0.49, 1.42, 0.85, "#8aa99b");
}
// An upper floor kept for storage: shelving along the back wall and stacked crates.
function storage(m: MeshSink, x: number, z: number): void {
  for (const dx of [-1.9, 0, 1.9]) {
    m.box(x + dx, 0.14, z - 1.9, 1.6, 1.7, 0.5, "#9c8466");
    for (const y of [0.55, 1.05, 1.5]) m.box(x + dx, y, z - 1.82, 1.5, 0.3, 0.36, textile(Math.round(dx + y * 3)));
  }
  for (const [dx, dz, size] of [[-1.4, 0.6, 0.7], [-0.6, 0.9, 0.6], [1.2, 0.4, 0.8], [1.3, 1.4, 0.55]] as const) {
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
export interface FurnishedRoom { label: string; seats: InteriorSeat[]; beds: Bed[] }

/** One room's furniture and the seats and beds of its people, around its centre. Robots are drawn by the caller. */
export function furnishRoom(m: MeshSink, place: InteriorPlace, room: PlanRoom, slot: RoomSlot): FurnishedRoom {
  const { index, i, x, z, rw, far, outerRight, roman } = slot;
  const house = place.kind === "house", school = place.kind === "school";
  const seats: InteriorSeat[] = [], beds: Bed[] = [];
  let label = room.name;
  if (roman && house) {
    const furnishing = romanHouseRoom(m, room, x, z);
    label = furnishing.label;
    if (furnishing.beds) beds.push(...furnishing.beds);
    room.people.forEach((p, k) => {
      const sx = x + (furnishing.x ?? 0) + k * .74, sz = z + (furnishing.z ?? 0);
      seats.push({ p, x: sx, z: sz, at: [sx, 0, sz], aisleX: room.people.length > 1 ? sx : x + rw * .3,
        station: furnishing.station, child: room.child });
    });
  } else if (room.type === "bedroom") {
    rug(m, x + 0.77, z + 0.38, 2.07, 2.52, textile(index + i + 2));
    beds.push(...bed(m, x - 0.59, z - 0.24, room, textile(index + i)));
    m.box(outerRight - 0.54, 0.14, far + 0.85, 0.67, 1.17, 1.18, "#b18c68");
    m.box(outerRight - 0.54, 1.29, far + 0.85, 0.75, 0.1, 1.27, "#cfac80");
    // Each resident leaves their own side of the bed before joining the common aisle.
    room.people.forEach((p, k) => {
      const sx = x + .94 + k * 1.04;
      seats.push({ p, x: sx, z: z + 1.12 - k * .22, at: [sx, 0, z + 1.12 - k * .22], child: room.child, aisleX: sx });
    });
  } else if (room.type === "living" || room.type === "apartment") living(m, x, z);
  else if (room.type === "kitchen") kitchen(m, x, z);
  else if (room.type === "bath") bathroom(m, x, z);
  else if (room.type === "storage") storage(m, x, z);
  else if (room.type === "spare-office") for (const dx of [-1.2, 1.2]) for (const dz of [-.9, 1.3]) desk(m, x + dx, z + dz, false, false);
  else if (furnishHallRoom(m, room.type, x, z, rw, far)) {
    // A hall room filling the floor area it was given, furnished by hall-interiors.
  }
  else if (furnishVenueRoom(m, room.type, x, z, far)) {
    room.people.forEach((p, k) => {
      const sx = x + ((k % 2) - 0.5) * 0.9, sz = z - 0.65 + Math.floor(k / 2) * 0.95;
      seats.push({ p, x: sx, z: sz, at: [sx, 0, sz], aisleX: x, station: room.type });
    });
  } else if (furnishOrgRoom(m, room.type, x, z, far)) {
    // Specialized organization room furnished by org-interiors.
  } else {
    const across = school ? 4 : 2,
      stride = school ? 1.65 : 2.35;
    room.people.forEach((p, k) => {
      const dx = x + ((k % across) - (across - 1) / 2) * stride,
        dz = z + (Math.floor(k / across) - 0.5) * 2.25 + 0.41;
      m.tag(p.id);
      const pose = furnishWorkstation(m, dx, dz, place, p);
      seats.push({ p, x: dx, z: dz - 0.74, at: [dx, 0, dz - 0.74], aisleX: dx + (Math.sign(x - dx) || 1) * stride / 2, ...pose });
    });
    m.tag(place.id);
    if (school && !roman) m.box(x + 1.14, 1.05, far + 0.15, 2.95, 0.81, 0.085, "#527a70");
    plant(m, outerRight - 0.57, far + 0.68, 0, 0.98);
  }
  return { label, seats, beds };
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
  const plinthTrim = embedded && place.lotWidth !== undefined ? .31 : .61;
  m.box(0, -0.42, 0, w + plinthTrim, 0.48, d + plinthTrim, "#837c6a");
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
    passages.push({ door: [x, 0, doorZ], bounds: [outerLeft, outerRight, far, near] });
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

export function furnishRobot(m: MeshSink, seat: InteriorSeat, heading = deskHeading, floorY = .14): void {
  const { p, x, z, seated } = seat;
  const scale = seat.child || p.householdRole === "child" ? .77 : 1;
  const hip = seated ? 0.71 : 0.46 * scale, head = hip + 0.48 * scale;
  seat.at = [x, head + 0.35 * scale, z];
  if (m === anchorsOnly || !hasBodies(m)) return;

  const hardware = robotHardware(p.id), enamel = robotEnamel(hardware);
  m.robotBodies.push({
    id: p.id, hardware, ink: materialRgb(enamel), heading, scale,
    at: [x, seated ? (seat.seatTop ?? chairTop) - robotSeatHeight * scale : floorY, z],
    posture: seated ? "seated" : seat.station ? "working" : "standing",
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
