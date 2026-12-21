// Specialized organization rooms (meeting room, break room, reception, ops room)
// and their interior furniture for workplace buildings.
import type { MeshSink } from "./city-solids.ts";
import { isVisitorVenueUse } from "./venue-programs.ts";
import { OPS_DESK, RECEPTION_DESK } from "./fixture-ids.ts";
import { fitFixture, kitAt, kitChair, kitFridge } from "./kit-furnish.ts";

export const ORG_ROOM_TYPES = ["meeting", "breakroom", "reception", "ops"] as const;
export type OrgRoomType = (typeof ORG_ROOM_TYPES)[number];

export interface OrgRoomSpec {
  type: OrgRoomType;
  name: string;
  people: [];
}

export interface OrgPlaceInput {
  kind: string;
  use?: string | undefined;
  name?: string | undefined;
  cityArchitecture?: string | undefined;
  members: readonly unknown[];
}

const orgRoomSet = new Set<string>(ORG_ROOM_TYPES);
const excludedUses = new Set(["summit", "apartments", "archive", "granary", "textiles", "school"]);
const opsUses = new Set(["press", "workshop", "depot", "lab", "studio", "ops", "engineering", "tech", "server", "factory", "plant"]);
const opsNamePattern = /\b(press|print|works|ops|tech|eng|engineering|lab|server|depot|studio|factory|repair)\b/i;

const roomFloors: Readonly<Record<OrgRoomType, string>> = {
  meeting: "#c3cec2",
  breakroom: "#d5cbb2",
  reception: "#cfc7b4",
  ops: "#aeb8bc",
};

export function isOrgRoomType(roomType: string | undefined): roomType is OrgRoomType {
  return !!roomType && orgRoomSet.has(roomType);
}

export function orgFloorColor(roomType: string | undefined): string | undefined {
  return isOrgRoomType(roomType) ? roomFloors[roomType] : undefined;
}

export function orgSpecialtyRoom(use: string | undefined, name?: string): { type: "ops" | "reception"; name: string } {
  const normalizedUse = (use ?? "").trim().toLowerCase();
  if (opsUses.has(normalizedUse) || (name && opsNamePattern.test(name))) {
    return { type: "ops", name: "Ops room" };
  }
  return { type: "reception", name: "Reception" };
}

export function orgSpecializedRooms(place: OrgPlaceInput): OrgRoomSpec[] {
  if (place.kind !== "office") return [];
  if (place.cityArchitecture === "roman") return [];
  if (isVisitorVenueUse(place.use) || (place.use && excludedUses.has(place.use))) return [];
  if (place.members.length < 1) return [];

  const rooms: OrgRoomSpec[] = [];
  if (place.members.length >= 2) {
    rooms.push({ type: "meeting", name: "Meeting room", people: [] });
  }
  rooms.push({ type: "breakroom", name: "Break room", people: [] });
  const specialty = orgSpecialtyRoom(place.use, place.name);
  rooms.push({ type: specialty.type, name: specialty.name, people: [] });
  return rooms;
}

export function pottedPlant(m: MeshSink, x: number, z: number, size = 0.92, id?: string): void {
  if (kitAt(m, "plant", x, z, Math.PI / 2, { scale: [size, size, size], ...(id && { id }) })) return;
  m.box(x, 0.14, z, 0.42 * size, 0.4 * size, 0.42 * size, "#c48c6e");
  m.crown(x, 0.46 * size, z, 0.37 * size, 0.66 * size, "#74a080");
}

export function conferenceChair(m: MeshSink, x: number, z: number, facingZ: number, color: string): void {
  if (kitChair(m, "office-chair", x, z, facingZ * Math.PI / 2, .62, { fabric: color })) return;
  m.box(x, 0.14, z, 0.36, 0.38, 0.36, "#6f685c");
  m.box(x, 0.5, z, 0.54, 0.12, 0.52, color);
  m.box(x, 0.6, z - facingZ * 0.22, 0.54, 0.42, 0.1, color);
}

function meetingRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Soft woven carpet beneath the conference table.
  if (!fitFixture(m, "rug", x, .14, z + .05, 4.6, .02, 3.4, Math.PI / 2, { fabric: "#98b1a5" })) {
    m.ground(x, z + 0.05, 4.6, 3.4, 0.146, "#8fa89d");
    m.ground(x, z + 0.05, 4.3, 3.1, 0.151, "#d9cfba");
    m.ground(x, z + 0.05, 4.1, 2.9, 0.155, "#98b1a5");
  }

  // Conference table: twin pedestals, wide walnut tabletop, center hub and notepads.
  if (!fitFixture(m, "dining-table", x, .14, z + .05, 3.35, .81, 1.42)) {
    for (const side of [-1, 1]) {
      m.box(x + side * 1.15, 0.15, z + 0.05, 0.34, 0.68, 0.72, "#765d48");
    }
    m.box(x, 0.83, z + 0.05, 3.35, 0.12, 1.42, "#c69d6d");
  }
  m.box(x, 0.955, z + 0.05, 1.35, 0.03, 0.22, "#5b696b");
  for (const dx of [-1.05, 0, 1.05]) {
    m.box(x + dx, 0.955, z - 0.34, 0.34, 0.03, 0.24, "#ece2c6");
    m.box(x + dx, 0.955, z + 0.44, 0.34, 0.03, 0.24, "#ece2c6");
  }

  // Six surrounding conference chairs (three along each long edge).
  for (const dx of [-1.1, 0, 1.1]) {
    conferenceChair(m, x + dx, z - 1.02, 1, "#6d8c88");
    conferenceChair(m, x + dx, z + 1.12, -1, "#6d8c88");
  }

  // Presentation screen / whiteboard along the far wall.
  if (!fitFixture(m, "wire-screen", x, .96, far + .2, 2.95, .94, .11)) {
    m.box(x, 0.96, far + 0.2, 2.95, 0.94, 0.09, "#546266");
    m.box(x, 1.01, far + 0.26, 2.72, 0.78, 0.04, "#edf0e4");
    m.box(x - 0.65, 1.24, far + 0.29, 0.42, 0.22, 0.02, "#7aa89e");
    m.box(x - 0.05, 1.18, far + 0.29, 0.42, 0.34, 0.02, "#c98b68");
    m.box(x + 0.55, 1.28, far + 0.29, 0.42, 0.16, 0.02, "#7e96ae");
  }
}

function breakRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Kitchenette counter along the far-left wall with sink and espresso machine.
  if (fitFixture(m, "base-60", x - 1.415, .14, far + .78, 1.83, .93, .88)) {
    fitFixture(m, "base-60", x + .445, .14, far + .78, .37, .93, .88);
    fitFixture(m, "espresso", x - 1.62, 1.07, far + .72, .56, .42, .42);
    fitFixture(m, "grinder", x - 2.03, 1.07, far + .72, .16, .38, .17);
    kitAt(m, "cup", x - 1.12, far + .78, Math.PI / 2, {}, .93);
    fitFixture(m, "sink-60", x - .12, .14, far + .78, .76, .93 * 1.18 / .9, .88);
  } else {
    m.box(x - 0.85, 0.14, far + 0.78, 2.85, 0.84, 0.82, "#7f9b93");
    m.box(x - 0.85, 0.98, far + 0.78, 2.96, 0.09, 0.88, "#ede0c5");
    m.box(x - 0.12, 1.075, far + 0.78, 0.72, 0.03, 0.52, "#92a5a2");
    // Coffee brewer and mug.
    m.box(x - 1.62, 1.07, far + 0.72, 0.56, 0.42, 0.42, "#515d60");
    m.box(x - 1.62, 1.24, far + 0.5, 0.44, 0.12, 0.06, "#c87f5a");
    m.oval(x - 1.12, 1.12, far + 0.78, 0.14, 0.14, "#f1e3c7", 8);
  }

  // Compact office refrigerator to the right of the counter.
  if (!kitFridge(m, x + 1.55, far + .37, .86, .86, "kit/fridge", 1.66)) {
    m.box(x + 1.55, 0.14, far + 0.8, 0.86, 1.66, 0.86, "#c7d1c6");
    m.box(x + 1.24, 0.84, far + 1.24, 0.07, 0.42, 0.06, "#788882");
  }

  // Round break table with coffee cups and four stools in the foreground.
  const tz = z + 0.68;
  if (fitFixture(m, "cafe-table", x - .2, .14, tz, 1.48, .64, 1.48)) {
    for (const sign of [-1, 1]) kitAt(m, "cup", x - .2 + sign * .25, tz + sign * .13, Math.PI / 2, {}, .64);
  } else {
    m.box(x - 0.2, 0.14, tz, 0.3, 0.62, 0.3, "#8b7258");
    m.oval(x - 0.2, 0.78, tz, 1.48, 1.48, "#d9b784", 16);
    m.oval(x - 0.45, 0.83, tz - 0.14, 0.16, 0.16, "#f4e8cd", 8);
    m.oval(x + 0.06, 0.83, tz + 0.12, 0.16, 0.16, "#b46f54", 8);
  }
  for (const [dx, dz] of [[-1.12, 0], [1.12, 0], [0, -1.06], [0, 1.06]] as const) {
    if (!fitFixture(m, "stool", x - .2 + dx, .14, tz + dz, .38, .44, .38)) {
      m.box(x - 0.2 + dx, 0.14, tz + dz, 0.38, 0.44, 0.38, "#c28c63");
    }
  }
  pottedPlant(m, x + 2.25, z + 1.45, 0.9);
}

function receptionRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Subtle lobby runner rug.
  if (!fitFixture(m, "rug", x, .14, z + .25, 4.4, .02, 3.2)) {
    m.ground(x, z + 0.25, 4.4, 3.2, 0.146, "#b9ad97");
  }

  // Reception counter facing the entrance.
  const counterZ = z - 0.62;
  if (fitFixture(m, "counter", x - .2, .14, counterZ, 3.26, 1.06, .92, undefined, undefined, RECEPTION_DESK)) {
    fitFixture(m, "monitor", x - .65, 1.2, counterZ - .06, .64, .38, .32, -Math.PI / 2);
    fitFixture(m, "table-lamp", x + .68, 1.2, counterZ + .08, .34, .44, .26);
  } else {
    m.box(x - 0.2, 0.14, counterZ, 3.15, 0.96, 0.84, "#8a684e");
    m.box(x - 0.2, 1.1, counterZ, 3.26, 0.1, 0.92, "#ece1c8");
    m.box(x - 0.2, 0.42, counterZ + 0.43, 2.55, 0.48, 0.05, "#c59d70");
    // Reception terminal and desk lamp.
    m.box(x - 0.65, 1.2, counterZ - 0.06, 0.64, 0.38, 0.08, "#526366");
    m.box(x - 0.65, 1.23, counterZ - 0.11, 0.54, 0.28, 0.03, "#9ec6bd");
    m.box(x + 0.68, 1.2, counterZ + 0.08, 0.12, 0.28, 0.12, "#7e6e58");
    m.box(x + 0.68, 1.46, counterZ + 0.08, 0.34, 0.18, 0.26, "#f0cf84");
  }

  // Framed wall sign behind the reception desk.
  m.box(x - 0.2, 1.08, far + 0.2, 2.2, 0.62, 0.08, "#5f7472");
  m.box(x - 0.2, 1.14, far + 0.25, 1.9, 0.46, 0.04, "#e6d8b8");

  // Visitor waiting seats and low magazine table.
  for (const side of [-1, 1]) {
    const sx = x + side * 1.45;
    const sz = z + 1.18;
    if (!fitFixture(m, "armchair", sx, .14, sz, .94, .86, .78, -Math.PI / 2)) {
      m.box(sx, 0.14, sz, 0.94, 0.42, 0.78, "#9b6d5a");
      m.box(sx, 0.56, sz + 0.26, 0.94, 0.44, 0.16, "#bf8a72");
    }
  }
  if (fitFixture(m, "coffee-table", x, .14, z + 1.18, 1.06, .44, .64)) {
    fitFixture(m, "books", x - .16, .58, z + 1.18, .32, .04, .24);
  } else {
    m.box(x, 0.14, z + 1.18, 0.96, 0.36, 0.56, "#a6845e");
    m.box(x, 0.5, z + 1.18, 1.06, 0.08, 0.64, "#d7b47f");
    m.box(x - 0.16, 0.59, z + 1.18, 0.32, 0.04, 0.24, "#79a39b");
  }
  pottedPlant(m, x + 2.25, far + 0.78, 0.98);
}

function opsRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Raised floor tile grid.
  m.ground(x, z, 5.4, 4.6, 0.146, "#9aa7ac");
  for (let i = -2; i <= 2; i++) {
    m.ground(x + i * 1.05, z, 0.03, 4.5, 0.15, "#b9c4c7");
    m.ground(x, z + i * 0.9, 5.3, 0.03, 0.15, "#b9c4c7");
  }

  // Three server racks along the far wall with status indicator LEDs.
  for (const [idx, dx] of [-1.55, 0, 1.55].entries()) {
    const rx = x + dx;
    const rz = far + 0.85;
    if (fitFixture(m, "rack", rx, .15, rz, 1.06, 1.62, .82)) continue;
    m.box(rx, 0.15, rz, 1.06, 1.62, 0.82, "#3f4b50");
    m.box(rx, 0.24, rz + 0.42, 0.86, 1.4, 0.04, "#516066");
    // Status LED bars on each rack front.
    const ledColor = idx === 1 ? "#e6b86a" : "#78c8a2";
    m.box(rx - 0.26, 1.44, rz + 0.45, 0.24, 0.07, 0.03, ledColor);
    m.box(rx + 0.14, 1.44, rz + 0.45, 0.28, 0.07, 0.03, "#7eb8d6");
    m.box(rx, 0.98, rz + 0.45, 0.68, 0.06, 0.03, "#78c8a2");
    m.box(rx, 0.56, rz + 0.45, 0.68, 0.06, 0.03, "#6b858c");
  }

  // Central ops monitoring console with dual displays and operator seat.
  const cz = z + 0.82;
  if (fitFixture(m, "desk", x, .15, cz, 2.46, .83, .92, undefined, undefined, OPS_DESK)) {
    for (const side of [-1, 1]) fitFixture(m, "monitor", x + side * .56, .98, cz - .16, .86, .48, .4);
  } else {
    m.box(x, 0.15, cz, 2.35, 0.74, 0.84, "#5d6b6e");
    m.box(x, 0.89, cz, 2.46, 0.09, 0.92, "#b8c2be");
    for (const side of [-1, 1]) {
      m.box(x + side * 0.56, 0.98, cz - 0.16, 0.86, 0.48, 0.08, "#3e4a4d");
      m.box(x + side * 0.56, 1.03, cz - 0.11, 0.74, 0.36, 0.03, side < 0 ? "#85c7b8" : "#8eb8d4");
    }
    m.box(x, 0.985, cz + 0.18, 0.82, 0.04, 0.24, "#4b595c");
  }
  conferenceChair(m, x, cz + 0.88, -1, "#5e797d");
}

export function furnishOrgRoom(m: MeshSink, roomType: string | undefined, x: number, z: number, far: number): boolean {
  if (roomType === "meeting") {
    meetingRoom(m, x, z, far);
    return true;
  }
  if (roomType === "breakroom") {
    breakRoom(m, x, z, far);
    return true;
  }
  if (roomType === "reception") {
    receptionRoom(m, x, z, far);
    return true;
  }
  if (roomType === "ops") {
    opsRoom(m, x, z, far);
    return true;
  }
  return false;
}
