// The furniture of a room on a real footprint, at one fixed size: a room larger than its set gets more of it (rows of
// desks, tables and chairs, benches, shelving) on a grid along its own walls, never the set stretched. A room is laid
// out in interior metres about its centre: x across it, its back wall at z = -depth / 2 and its door side toward +z,
// where a strip `front` deep stays clear for the walk to the door. Seats come out in the same coordinates.
import type { MeshSink } from "./city-solids.ts";
import { chair, desk, furnishRoom, furnishWorkstation, plant, roomFloorColor, rug } from "./city-interiors.ts";
import { along, isHallRoom } from "./hall-interiors.ts";
import { conferenceChair, pottedPlant } from "./org-interiors.ts";
import { FLOOR, furnishHome } from "./plan-furnish-home.ts";
import type { Area, PlanFurnished, PlanSlot } from "./plan-furnish-home.ts";
import { furnishOfficeSet, isOfficeSet } from "./plan-furnish-office.ts";
import { furnishRomanPlanRoom } from "./roman-civic-interiors.ts";
import { isRomanVenueRoom } from "./roman-venue-programs.ts";
import type { InteriorPlace, InteriorSeat, PlanRoom } from "./interior-types.ts";
import { clearSeats } from "./plan-standing.ts";
import { furnishVenue, isVenueRoom } from "./venue-programs.ts";
import { classroomDesks } from "./venue-rooms.ts";
import { fitFixture, kitFridge, kitTable } from "./kit-furnish.ts";

export type { PlanFurnished, PlanSlot };

const PLAN_FLOORS: Readonly<Record<string, string>> = { council: "#e3dccb", chapel: "#cfc2a8", archive: "#c9bba0", tribunal: "#e6e0d2" };
export const planFloorColor = (kind: string, type: string | undefined): string => (type && PLAN_FLOORS[type]) ?? roomFloorColor(kind, type);

/** Furnishes one room of a footprint floor; robots are drawn by the caller. */
export function furnishPlanRoom(m: MeshSink, place: InteriorPlace, room: PlanRoom, slot: PlanSlot): PlanFurnished {
  const { width: w, depth: d, front } = slot, area: Area = { m, w, d, back: -d / 2, front: d / 2 - front };
  const home = furnishHome(area, place, room, slot);
  if (home) return home;
  if (place.cityArchitecture === "roman") {
    const grid = deskGrid(w, area.back, area.front, place.kind === "school" || room.type === "classroom", room.people.length);
    return furnishRomanPlanRoom(area, place, room, grid);
  }
  const office = furnishOfficeSet({ m, w, back: area.back, front: area.front, owner: place.id }, room);
  if (office) return { label: room.name, beds: [], ...office };
  const seats: InteriorSeat[] = [];
  switch (room.type) {
    case "council": seats.push(...council(area, place, room)); break;
    case "chapel": chapel(area); break;
    case "tribunal": tribunal(area); break;
    case "meeting": meeting(area); break;
    case "breakroom": breakroom(area); break;
    case "reception": reception(area); break;
    case "storage": case "archive": shelving(area); break;
    case "spare-office": desks(area, place, [], false); break;
    case "ops": {
      // The ops room's own set stands against the back wall; its people take the seats it lays out.
      const furnished = furnishRoom(m, place, room, { index: slot.index, i: slot.i, x: 0, z: area.back + 3.15, rw: Math.min(w, 6.8),
        far: area.back, outerRight: w / 2, roman: false });
      return { label: furnished.label, seats: clearSeats(furnished.seats, w, area.back, slot.walk), beds: furnished.beds };
    }
    default: {
      // A venue's room fills the room it is given, its guests where it seats them.
      const venue = furnishVenue({ m, x: 0, w, back: area.back, front: area.front, door: slot.walk?.door[0] ?? 0, owner: place.id,
        walk: slot.walk }, room);
      if (venue) return { label: room.name, seats: venue.seats, beds: [], guests: venue.guests };
      seats.push(...desks(area, place, room.people, place.kind === "school" || room.type === "classroom"));
    }
  }
  return { label: room.name, seats, beds: [] };
}

// Rows of desks in pairs across a room, an aisle between pairs and along the walls, the first row clear of the back
// wall (of low cabinets along it when the room is deep enough to keep the rows it needs).
interface DeskGrid { xs: number[]; rows: number[]; aisles: number[]; cabinets: boolean; school: boolean }
function deskGrid(w: number, back: number, front: number, school: boolean, need = 0): DeskGrid {
  const stride = school ? 1.3 : 1.75, aisle = school ? .9 : 1.1, margin = .6, step = school ? 2.2 : 2.5;
  const span = (c: number): number => c * stride + (Math.ceil(c / 2) - 1) * aisle;
  let columns = 1;
  while (span(columns + 1) + 2 * margin <= w) columns++;
  const total = span(columns), start = -total / 2 + stride / 2, wall = (-w / 2 - total / 2) / 2;
  const xs = Array.from({ length: columns }, (_, j) => start + j * stride + Math.floor(j / 2) * aisle);
  const aisles = xs.map((x, j) => {
    const left = j % 2 === 0;
    if (left ? j === 0 : j === columns - 1) return left ? wall : -wall;
    return x + (left ? -1 : 1) * (stride + aisle) / 2;
  });
  const rowsFrom = (first: number): number[] => {
    const rows: number[] = [];
    for (let z = first; z + .45 <= front || !rows.length; z += step) rows.push(z);
    return rows.reverse();
  };
  const plain = rowsFrom(back + 1.15), cabinet = rowsFrom(back + 1.8);
  const cabinets = !school && front - back >= 4.4 && cabinet.length * columns >= need;
  return { xs, rows: cabinets ? cabinet : plain, aisles, cabinets, school };
}

/** How many people a room of this size seats; Infinity for one that seats everyone it is given. */
export function seatCapacity(room: PlanRoom, w: number, d: number, front: number): number {
  const type = room.type ?? "";
  if (type === "council") return councilDesks(w).length;
  if (type === "classroom") return classroomDesks(w, -d / 2, d / 2 - front);
  if (["bedroom", "ops"].includes(type) || isVenueRoom(type) || isRomanVenueRoom(type) || isHallRoom(type) || isOfficeSet(room)) return Infinity;
  const grid = deskGrid(w, -d / 2, d / 2 - front, type === "classroom");
  return grid.xs.length * grid.rows.length;
}

// People take the desks nearest the door first.
function desks({ m, w, back, front }: Area, place: InteriorPlace, people: PlanRoom["people"], school: boolean): InteriorSeat[] {
  const grid = deskGrid(w, back, front, school, people.length), { xs, rows } = grid;
  if (grid.cabinets) for (const x of xs) m.box(x, FLOOR, back + .3, 1.5, .78, .5, "#9c8466");
  const seats: InteriorSeat[] = [];
  let k = 0;
  for (const z of rows) xs.forEach((x, j) => {
    const p = people[k++];
    if (!p) { desk(m, x, z, school, false); return; }
    m.tag(p.id);
    const pose = furnishWorkstation(m, x, z, place, p), sz = z - (pose.seatOffset ?? .74);
    m.tag(place.id);
    seats.push({ p, x, z: sz, at: [x, 0, sz], aisleX: grid.aisles[j]!, ...pose });
  });
  if (school) m.box(0, 1.05, back + .15, Math.min(w - 1, 3.2), .81, .085, "#527a70");
  const spare = (w / 2 - Math.max(...xs.map(Math.abs))) - .9;
  if (spare >= 1.2) for (const side of [-1, 1]) plant(m, side * (w / 2 - .4), front - .1, 0, .9);
  return seats;
}

// Conference tables with chairs on a grid, a screen on the back wall.
function meeting({ m, w, back, front }: Area): void {
  if (!fitFixture(m, "wire-screen", 0, .96, back + .2, Math.min(2.95, w - .8), .94, .11)) {
    m.box(0, .96, back + .2, Math.min(2.95, w - .8), .94, .09, "#546266");
    m.box(0, 1.01, back + .26, Math.min(2.72, w - 1), .78, .04, "#edf0e4");
  }
  const xs = along(-w / 2 + 2.3, w / 2 - 2.3, 4.6), zs = along(back + 2.1, front - 1.5, 3.7);
  for (const x of xs.length ? xs : [0]) for (const z of zs.length ? zs : [back + 2.1]) {
    if (kitTable(m, "dining-table", x, z, 3.35, 1.42, .95, "#c69d6d")) rug(m, x, z, 4.3, 3.2, "#8fa89d");
    else {
      m.ground(x, z, 4.3, 3.2, .146, "#8fa89d");
      m.ground(x, z, 4, 2.9, .151, "#d9cfba");
      for (const side of [-1, 1]) m.box(x + side * 1.15, .15, z, .34, .68, .72, "#765d48");
      m.box(x, .83, z, 3.35, .12, 1.42, "#c69d6d");
    }
    for (const dx of [-1.1, 0, 1.1]) {
      conferenceChair(m, x + dx, z - 1.07, 1, "#6d8c88");
      conferenceChair(m, x + dx, z + 1.07, -1, "#6d8c88");
    }
  }
  pottedPlant(m, w / 2 - .45, back + .45);
}

// A kitchenette along the back wall, round tables with stools before it.
function breakroom({ m, w, back, front }: Area): void {
  const run = Math.min(w - 1.4, 4.2), left = -w / 2 + .5;
  if (fitFixture(m, "counter", left + run / 2, FLOOR, back + .45, run + .1, .93, .88)) {
    fitFixture(m, "espresso", left + run - .6, 1.07, back + .4, .56, .42, .42);
    fitFixture(m, "grinder", left + run - .18, 1.07, back + .4, .16, .38, .17);
  } else {
    m.box(left + run / 2, FLOOR, back + .45, run, .84, .82, "#7f9b93");
    m.box(left + run / 2, .98, back + .45, run + .1, .09, .88, "#ede0c5");
    m.box(left + run - .6, 1.07, back + .4, .56, .42, .42, "#515d60");
  }
  if (w - run > 2 && !kitFridge(m, left + run + .65, back + .02, .86, .86, "kit/fridge", 1.5))
    m.box(left + run + .65, FLOOR, back + .45, .86, 1.5, .86, "#c7d1c6");
  for (const x of along(-w / 2 + 1.6, w / 2 - 1.6, 2.9)) for (const z of along(back + 2.4, front - 1.2, 2.8)) {
    if (!kitTable(m, "cafe-table", x, z, 1.3, 1.3, .78)) {
      m.box(x, FLOOR, z, .3, .62, .3, "#8b7258");
      m.oval(x, .78, z, 1.3, 1.3, "#d9b784", 16);
    }
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -.95], [0, .95]] as const) {
      if (!fitFixture(m, "stool", x + dx, FLOOR, z + dz, .38, .44, .38)) m.box(x + dx, FLOOR, z + dz, .38, .44, .38, "#c28c63");
    }
  }
  pottedPlant(m, w / 2 - .45, back + .45, .9);
}

// A counter facing the door, a sign behind it, and waiting chairs in rows before it.
function reception({ m, w, back, front }: Area): void {
  const z = back + 1.5;
  if (fitFixture(m, "counter", 0, FLOOR, z, Math.min(3.3, w - 1.1), 1.06, .92)) {
    fitFixture(m, "monitor", -.5, 1.2, z - .06, .64, .38, .32, -Math.PI / 2);
  } else {
    m.box(0, FLOOR, z, Math.min(3.2, w - 1.2), .96, .84, "#8a684e");
    m.box(0, 1.1, z, Math.min(3.3, w - 1.1), .1, .92, "#ece1c8");
    m.box(-.5, 1.2, z - .06, .64, .38, .08, "#526366");
  }
  m.box(0, 1.08, back + .15, Math.min(2.2, w - 1.4), .62, .08, "#5f7472");
  for (const x of along(-w / 2 + 1, w / 2 - 1, 2.4)) for (const rz of along(z + 2.2, front - .6, 1.9)) {
    if (Math.abs(x) < .8) continue;
    if (fitFixture(m, "armchair", x - .475, FLOOR, rz, .95, .86, .7)) {
      fitFixture(m, "armchair", x + .475, FLOOR, rz, .95, .86, .7);
      continue;
    }
    m.box(x, FLOOR, rz, 1.9, .42, .7, "#9b6d5a");
    m.box(x, .56, rz - .28, 1.9, .44, .14, "#bf8a72");
  }
  for (const side of [-1, 1]) pottedPlant(m, side * (w / 2 - .45), back + .45, .98);
}

// Shelving in rows across the room, goods on the shelves, crates by the door side.
function shelving({ m, w, back, front }: Area): void {
  const goods = ["#b5735a", "#cdb27a", "#7d9a84", "#8494ad", "#c99a72"];
  along(back + .35, front - 1.2, 2).forEach((z, row) => {
    for (const [i, x] of along(-w / 2 + 1.2, w / 2 - 1.2, 1.8).entries()) {
      if (fitFixture(m, "stock-shelves", x, FLOOR, z, 1.6, 1.45, .5)) continue;
      m.box(x, FLOOR, z, 1.6, 1.45, .5, "#9c8466");
      for (const y of [.5, .98]) if ((i + row + (y > .6 ? 1 : 0)) % 3) m.box(x, FLOOR + y, z, 1.4, .3, .38, goods[(i + row) % goods.length]!);
    }
  });
  for (const [x, size] of [[-w / 2 + .7, .7], [-w / 2 + 1.5, .55], [w / 2 - .8, .8]] as const) m.box(x, FLOOR, front - .5, size, size * .8, size, "#b8935f");
}

// The Burgerzaal: an inlaid floor, pilasters along the walls, the clerks' desks before the back wall and benches in
// rows down either side of a centre aisle, facing them.
function council({ m, w, d, back, front }: Area, place: InteriorPlace, room: PlanRoom): InteriorSeat[] {
  const mid = (back + front) / 2, radius = Math.min(w, d) * .3;
  m.oval(0, .146, mid, radius, radius, "#cbbfa6", 32);
  m.oval(0, .15, mid, radius * .82, radius * .82, "#e9e2d2", 32);
  m.oval(0, .154, mid, radius * .2, radius * .2, "#9fb1ad", 16);
  for (const x of [-w / 2 + .35, w / 2 - .35]) for (const z of along(back + 1, front - .3, 3)) m.box(x, FLOOR, z, .6, 1.5, .6, "#ddd4c0");
  // Atlas with the heavens on his shoulders, against the back wall.
  m.box(0, FLOOR, back + .55, 1.3, .7, .9, "#bcb2a0");
  m.crown(0, .84, back + .55, .55, 1.1, "#d8cfbd");
  const z = back + 2.4, seats: InteriorSeat[] = [];
  let k = 0;
  for (const x of councilDesks(w)) {
    const p = room.people[k++];
    if (!p) { desk(m, x, z, false, false); continue; }
    m.tag(p.id);
    const pose = furnishWorkstation(m, x, z, place, p), sz = z - (pose.seatOffset ?? .74);
    m.tag(place.id);
    seats.push({ p, x, z: sz, at: [x, 0, sz], aisleX: 0, ...pose });
  }
  rug(m, 0, (z + 1.2 + front) / 2, 1.6, Math.max(.5, front - z - 1.2), "#9c4a3e");
  for (const bz of along(z + 2.4, front - .5, 1.7)) for (const side of [-1, 1]) {
    for (const bx of along(1.3, w / 2 - 1.2, 2.6)) {
      m.box(side * bx, FLOOR, bz, 2.3, .42, .55, "#7a5236");
      m.box(side * bx, .56, bz + .24, 2.3, .4, .08, "#6a4630");
    }
  }
  return seats;
}

// The clerks' desks either side of the centre aisle, nearest it first.
const councilDesks = (w: number): number[] => along(-Math.min(3.6, w / 2 - 1.8), Math.min(3.6, w / 2 - 1.8), 2.3)
  .filter((x) => Math.abs(x) > .9).sort((a, b) => Math.abs(a) - Math.abs(b));

// A tribunal (the Vierschaar): the judges' marble bench along the back wall between figures carved in relief, the
// accused's stool before it and a balustrade across the front the public watches from.
function tribunal({ m, w, back, front }: Area): void {
  const bench = Math.min(w - 1, 6);
  m.box(0, FLOOR, back + .45, bench, .5, .7, "#e9e4d8");
  m.box(0, FLOOR, back + .12, bench + .6, 2.4, .2, "#ece7dc");
  for (const x of along(-bench / 2, bench / 2, 1.2)) m.box(x, FLOOR, back + .3, .3, 2.1, .25, "#d9d1c0");
  m.box(0, FLOOR, (back + front) / 2, .5, .45, .5, "#8a6a48");
  for (const side of [-1, 1]) m.box(side * (w / 4 + .3), FLOOR, front - .2, w / 2 - 1.2, .9, .12, "#d9d1c0");
}

// A side chapel: an altar against the back wall, candles, and a few short pews either side of an aisle.
function chapel({ m, w, back, front }: Area): void {
  m.box(0, FLOOR, back + .5, Math.min(1.6, w - 1), .85, .7, "#ece4d0");
  for (const side of [-1, 1]) m.box(side * .45, .99, back + .5, .07, .35, .07, "#e7c86a");
  for (const z of along(back + 2, front - .5, 1.2)) for (const side of [-1, 1]) {
    const length = Math.max(.6, Math.min(2.2, w / 2 - 1.2));
    if (fitFixture(m, "pew", side * (.7 + length / 2), FLOOR, z, length, .89, .45, -Math.PI / 2)) continue;
    m.box(side * (.7 + length / 2), FLOOR, z, length, .44, .45, "#7a5236");
    m.box(side * (.7 + length / 2), .58, z + .2, length, .45, .07, "#6a4630");
  }
  chair(m, w / 2 - .6, back + .6, "#8a6a48");
}
