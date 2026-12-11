// Rooms that are not served over a counter: dining rooms and lounges of tables, kitchens and bakehouses, classrooms,
// a library's reading room, a community hall, gym floors, a clinic's waiting and exam rooms, a screening hall and a
// stockroom. Same metres as venue-kit.ts: staff where the work is, guests seated or standing where the room is used.
import type { Person } from "@noopolis/model";
import { chair, chairTop, desk, FLOOR, plant, rug } from "./furniture.ts";
import { along } from "./hall-interiors.ts";
import { fitFixture } from "./kit-furnish.ts";
import { counter, crowd, FACE_BACK, FACE_DOOR, FACE_LEFT, FACE_RIGHT, longTable, beside, seatedStaff, shelfUnit, sitAt, standAt,
  staffAt, tableFor, wallShelves } from "./venue-kit.ts";
import type { GuestPlace, VenueArea, VenueFurnished } from "./venue-kit.ts";
import type { InteriorSeat } from "./interior-types.ts";
import { isMinor } from "@noopolis/model";

const BOOKS = ["#8a4b3c", "#4f6f8a", "#c7a35a", "#5f8a5a", "#9a6f9a", "#d9d2b8"];
const STOCK = ["#b8935f", "#c9a878", "#a7845a"];

// Tables for four across the room off the door's lane, with cloths in a restaurant. A waiter stands by the back wall.
export function tablesRoom(a: VenueArea, people: readonly Person[], kind: "restaurant" | "lounge"): VenueFurnished {
  const { m, x, w, back, front } = a, guests: GuestPlace[] = [];
  const cloth = kind === "restaurant" ? "#f3eee2" : "#8a6248", seat = kind === "restaurant" ? "#8f4f45" : "#6b4a5a";
  for (const tz of along(back + 1.4, front - 1, 2.6)) for (const tx of beside(a, 1.15, 2.6)) {
    if (kind === "restaurant") rug(m, tx, tz, 2.1, 2.1, "#b8a07a");
    guests.push(...tableFor(m, tx, tz, true, cloth, seat));
  }
  if (kind === "lounge") m.box(x - w / 2 + .35, FLOOR, back + 1.4, .5, .9, 1.6, "#5a3a2c");
  plant(m, x + w / 2 - .4, back + .4, 0, 1);
  return { seats: staffAt(a, people, [[a.door, back + .6], [a.door + .9, back + .6]], FACE_DOOR, "waiting"), guests };
}

// A kitchen (or a bakehouse): stoves or ovens along the back wall, a worktable down the middle with the cooks at it.
export function kitchenRoom(a: VenueArea, people: readonly Person[], bakehouse: boolean): VenueFurnished {
  const { m, x, w, back, front } = a, run = Math.min(w - 1, 6);
  for (const [i, ox] of along(x - run / 2 + .6, x + run / 2 - .6, 1.25).entries()) {
    if (bakehouse) {
      if (fitFixture(m, "deck-oven", ox, FLOOR, back + .5, 1.1, 1.5, .93)) continue;
      // Deck ovens with glowing doors.
      m.box(ox, FLOOR, back + .5, 1.1, 1.5, .9, "#8a8f8c");
      m.box(ox, .55, back + .96, .8, .32, .03, { hex: "#e8964a", emissive: true });
      m.box(ox, 1.05, back + .96, .8, .32, .03, { hex: "#e8964a", emissive: true });
    } else {
      if (fitFixture(m, i % 2 ? "base-60" : "cooker-60", ox, FLOOR, back + .45, 1.15, .835, .8)) continue;
      m.box(ox, FLOOR, back + .45, 1.15, .78, .8, i % 2 ? "#b7bdbb" : "#6d7472");
      m.box(ox, .92, back + .45, 1.15, .05, .8, "#d9dcd8");
      if (!(i % 2)) for (const dx of [-.25, .25]) m.oval(ox + dx, .975, back + .4, .14, .14, "#3c4244", 8);
    }
  }
  const iz = back + 2.3, length = Math.min(run - .6, 3.6);
  counter(m, x, iz, length, bakehouse ? "#b4a58c" : "#a9b0ad", bakehouse ? "#efe4cf" : "#e3e6e1", .92);
  if (bakehouse) {
    for (const [i, lx] of along(x - length / 2 + .4, x + length / 2 - .4, .5).entries())
      m.oval(lx, .995, iz, .16, .11, i % 2 ? "#e9d3a8" : "#d9b47a", 8);
    // Racks of trays proving by the wall.
    for (const side of [-1, 1]) {
      const rx = x + side * (w / 2 - .5), rz = Math.min(front - .6, iz + 1.8);
      if (!fitFixture(m, "bread-rack", rx, FLOOR, rz, .6, 1.6, .6)) m.box(rx, FLOOR, rz, .6, 1.6, .6, "#9aa09c");
    }
  }
  const spots: [number, number][] = along(x - length / 2 + .5, x + length / 2 - .5, 1.1).flatMap((sx): [number, number][] =>
    [[sx, iz - .78], [sx, iz + .78]]);
  const seats = people.map((p, k): InteriorSeat => {
    const [sx, sz] = spots[k % spots.length]!, heading = sz < iz ? FACE_DOOR : FACE_BACK;
    return staffAt(a, [p], [[sx + Math.floor(k / spots.length) * .3, sz]], heading, bakehouse ? "baking" : "cooking")[0]!;
  });
  return { seats, guests: [] };
}

// A classroom: the board on the back wall with the teacher before it, the teacher's desk to one side and pupils' desks
// in rows facing the board, a chair behind each. Children of the school sit at the desks; adults teach.
// Pupils' desks: where their rows run, how far apart their columns and (closest) rows stand, and the seat behind each.
const DESKS_FROM = 2.3, DESKS_TO = 1.6, DESK_HALF = .54, COLUMN = 1.8, ROW = 1.75, SEAT = .74;

// How many pupils' desks a classroom this size holds, at most: the planner moves the rest to another room.
export function classroomDesks(w: number, back: number, front: number): number {
  return Math.max(1, beside({ x: 0, w, door: 0 }, DESK_HALF, COLUMN).length * along(back + DESKS_FROM, front - DESKS_TO, ROW).length);
}

export function classroomRoom(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const { m, x, w, back, front } = a;
  if (!fitFixture(m, "menu", x, .98, back + .15, Math.min(w - 1, 3.4), .88, .085, FACE_DOOR, { screen: "#527a70" })) {
    m.box(x, 1.05, back + .15, Math.min(w - 1, 3.4), .81, .085, "#527a70");
    m.box(x, .98, back + .2, Math.min(w - 1.2, 3.2), .05, .12, "#d7d2c4");
  }
  const deskX = x + (a.door <= x ? -1 : 1) * Math.min(w / 2 - 1, 2.4), deskZ = back + 1.2;
  if (!fitFixture(m, "desk", deskX, FLOOR, deskZ, 1.4, .7, .76, FACE_BACK, { top: "#c9a66f" })) {
    m.box(deskX, FLOOR, deskZ, 1.3, .64, .7, "#8a6c50");
    m.box(deskX, .78, deskZ, 1.4, .06, .76, "#c9a66f");
  }
  chair(m, deskX, deskZ - .68, "#7f9b96");
  // Desk rows close up (to ROW apart) until every pupil has a desk; the last row keeps clear of the way in. Each
  // desk is turned round, so its pupil faces the board.
  const pupils = people.filter((p) => isMinor(p)), adults = people.filter((p) => !isMinor(p));
  const columns = beside(a, DESK_HALF, COLUMN), from = back + DESKS_FROM, to = front - DESKS_TO;
  const rows = Math.max(1, Math.ceil(pupils.length / Math.max(1, columns.length)));
  const step = Math.min(2.1, Math.max(ROW, rows > 1 ? (to - from) / (rows - 1) : 2.1));
  const desks: [number, number][] = [];
  for (const dz of along(from, to, step)) for (const dx of columns) {
    const pupil = pupils[desks.length];
    desks.push([dx, dz + SEAT]);
    if (pupil) m.tag(pupil.id);
    desk(m, dx, dz, true, true, -1);
    if (pupil) m.tag(a.owner ?? null);
  }
  // Teachers come in down the middle lane and stand along the board, one sits at the teacher's desk.
  const board = [x - (a.door <= x ? -1 : 1) * Math.max(0, Math.min(1.2, w / 2 - .35)), back + .85] as [number, number];
  const seats: InteriorSeat[] = [
    ...staffAt(a, [...adults.slice(0, 1), ...adults.slice(2)], [board], FACE_DOOR, "teaching", a.door),
    ...adults.slice(1, 2).map((p) => seatedStaff(p, deskX, deskZ - .68, FACE_DOOR, a.door)),
  ];
  // Each pupil walks in down the lane between desk columns, so no seated classmate is ever in the way.
  pupils.slice(0, desks.length).forEach((p, k) => {
    const [dx, sz] = desks[k]!, aisleX = dx + (dx < a.door ? COLUMN / 2 : -COLUMN / 2);
    seats.push({ p, x: dx, z: sz, at: [dx, 0, sz], aisleX, seated: true, seatTop: chairTop, heading: FACE_BACK, child: true });
  });
  // Pupils beyond the desks stand together behind the last row (or fill the room when no desk fits).
  const rest = pupils.slice(desks.length), last = Math.min(front - .4, desks.length ? Math.max(...desks.map(([, sz]) => sz)) + .6 : back + 1.6);
  seats.push(...staffAt(a, rest, crowd(a, rest.length, last, front - .4), FACE_BACK, "class").map((s) => ({ ...s, child: true })));
  return { seats, guests: desks.slice(pupils.length).map(([dx, sz]) => sitAt(dx, sz, FACE_BACK)) };
}

// A library: shelves of books along the walls, reading tables between, the librarian at a desk by the back wall.
export function readingRoom(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const { m, x, w, back, front } = a;
  wallShelves(m, x, back + .24, w - .6, BOOKS, "#7a5236");
  for (const side of [-1, 1]) shelfUnit(m, x + side * (w / 2 - .4), (back + front) / 2 + .4, Math.max(1, front - back - 2.4), BOOKS, true);
  const desk = a.door <= x ? x + w / 2 - 1.8 : x - w / 2 + 1.8;
  counter(m, desk, back + 1.5, 1.6, "#8a684e", "#ece1c8", .9);
  const guests: GuestPlace[] = [];
  for (const tz of along(back + 2.9, front - 1, 2.2)) for (const tx of beside(a, 1.15, 3.4)) {
    guests.push(...longTable(m, tx, tz, 2.2, "#b88a5a", "#6f8a6a"));
    m.box(tx, .84, tz, .5, .16, .05, "#e4c46a");
  }
  return { seats: staffAt(a, people, [[desk, back + .85], [desk - 1, back + .85]], FACE_DOOR, "lending", desk + 1.1), guests };
}

// A community hall: a low stage at the back, rows of chairs facing it either side of the door's lane, and a table of
// tea by the wall. Or, as its activity room, long tables for classes and clubs.
export function communityRoom(a: VenueArea, people: readonly Person[], hall: boolean): VenueFurnished {
  const { m, x, w, back, front } = a, guests: GuestPlace[] = [];
  if (!hall) {
    for (const tz of along(back + 2.2, front - 1, 2.4)) for (const tx of beside(a, 1.05, 3.4)) {
      guests.push(...longTable(m, tx, tz, 2, "#c7b08a", "#c27b5c"));
    }
    if (!fitFixture(m, "wardrobe", x, FLOOR, back + .3, 1.6, 1.5, .5)) m.box(x, FLOOR, back + .3, 1.6, 1.5, .5, "#a98a62");
    return { seats: staffAt(a, people, [[a.door, back + .6]], FACE_DOOR, "hosting"), guests };
  }
  const stage = Math.min(w - 1.2, 4.4);
  m.box(x, FLOOR, back + .75, stage, .3, 1.3, "#9c7a56");
  if (!fitFixture(m, "curtains", x, .44, back + .2, stage - .4, 1.4, .06, FACE_DOOR, { sheet: "#8a3f45" }))
    m.box(x, .44, back + .2, stage - .4, 1.4, .06, "#8a3f45");
  for (const z of along(back + 2.8, front - .5, .95)) for (const cx of beside(a, .35, .75)) {
    chair(m, cx, z, "#5f7f9a", FACE_BACK);
    guests.push(sitAt(cx, z, FACE_BACK));
  }
  // The hosts stand before the stage, facing the room.
  return { seats: staffAt(a, people, [[x - .6, back + 1.75], [x + .6, back + 1.75]], FACE_DOOR, "hosting"), guests };
}

// A gym floor of treadmills and benches on rubber mats, or (as its studio) mats in rows; the trainer faces the room.
export function gymRoom(a: VenueArea, people: readonly Person[], studio: boolean): VenueFurnished {
  const { m, x, w, back, front } = a, guests: GuestPlace[] = [];
  m.ground(x, (back + front) / 2, w - .6, front - back - .4, .148, "#6b7d79");
  if (studio) {
    m.box(x, .3, back + .08, w - 1, 1.4, .04, "#b9c7c9");
    for (const z of along(back + 1.8, front - .6, 1.4)) for (const mx of beside(a, .4, 1.2)) {
      m.ground(mx, z, .7, 1.5, .152, "#4f8a7a");
      guests.push(standAt(mx, z, FACE_BACK));
    }
  } else {
    for (const tx of beside(a, .45, 1.2)) {
      if (!fitFixture(m, "treadmill", tx, FLOOR, back + 1, .72, 1.07, 1.38)) {
        m.box(tx, FLOOR, back + 1, .72, .14, 1.38, "#4b5558");
        m.box(tx, .29, back + .44, .68, .82, .14, "#5c7072");
        m.box(tx, 1.05, back + .46, .64, .16, .28, "#8dbab0");
      }
      guests.push(standAt(tx, back + 1.15, FACE_BACK));
    }
    for (const bz of along(back + 2.8, front - .9, 2)) for (const bx of beside(a, .8, 2.2)) {
      if (!fitFixture(m, "couch", bx, FLOOR, bz, .58, .49, 1.45)) {
        m.box(bx, FLOOR, bz, .58, .38, 1.45, "#506466");
        m.box(bx, .53, bz, .54, .1, 1.38, "#c27b5c");
      }
      guests.push(standAt(bx + .75, bz, FACE_LEFT));
    }
  }
  return { seats: staffAt(a, people, [[a.door + 1, back + 2], [a.door - 1, back + 2]], FACE_DOOR, "training"), guests };
}

// A clinic's waiting room (a reception desk, rows of chairs) or exam room (couch, cabinet, the doctor beside them).
export function clinicRoom(a: VenueArea, people: readonly Person[], exam: boolean): VenueFurnished {
  const { m, x, w, back, front } = a, guests: GuestPlace[] = [];
  if (exam) {
    const tx = x + (a.door <= x ? 1 : -1) * Math.min(1.6, w / 2 - 1);
    if (!fitFixture(m, "couch", tx, FLOOR, back + 1.6, .92, .66, 1.85, FACE_DOOR, { cushion: "#f0f2e8" })) {
      m.box(tx, FLOOR, back + 1.6, .92, .52, 1.85, "#8ca39d");
      m.box(tx, .66, back + 1.6, .88, .14, 1.8, "#f0f2e8");
    }
    const cx = x - (a.door <= x ? 1 : -1) * (w / 2 - .6);
    if (!fitFixture(m, "wardrobe", cx, FLOOR, back + .5, 1.2, 1.15, .46)) m.box(cx, FLOOR, back + .5, 1.2, 1.15, .46, "#dce5de");
    guests.push(standAt(tx, back + 3, FACE_BACK));
    return { seats: staffAt(a, people, [[tx - (a.door <= x ? 1 : -1) * .9, back + 1.6]], a.door <= x ? FACE_RIGHT : FACE_LEFT, "caring"), guests };
  }
  const desk = x + (a.door <= x ? 1 : -1) * Math.min(1.8, w / 2 - 1.2);
  counter(m, desk, back + 1.4, 1.8, "#b6cbc4", "#eef2e6", .96);
  for (const z of along(back + 2.8, front - .5, 1)) for (const cx of beside(a, .35, .75)) {
    chair(m, cx, z, "#6f9f96", FACE_BACK);
    guests.push(sitAt(cx, z, FACE_BACK));
  }
  return { seats: staffAt(a, people, [[desk, back + .7]], FACE_DOOR, "reception", desk + 1.2), guests };
}

// A screening hall: the screen on the back wall, rows of seats facing it.
export function cinemaRoom(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const { m, x, w, back, front } = a, guests: GuestPlace[] = [];
  m.box(x, .72, back + .24, Math.min(w - 1, 4.9), 1.32, .14, "#3b3a42");
  m.box(x, .82, back + .33, Math.min(w - 1.4, 4.45), 1.08, .05, "#e6e2cf");
  for (const z of along(back + 2.2, front - .4, 1.1)) for (const sx of beside(a, .35, .8)) {
    if (!fitFixture(m, "armchair", sx, FLOOR, z, .68, .84 * .5 / .44, .54, FACE_BACK, { back: "#a54d58", cushion: "#8d3f4a" })) {
      m.box(sx, FLOOR, z, .68, .5, .54, "#8d3f4a");
      m.box(sx, .5, z + .24, .68, .5, .12, "#a54d58");
    }
    guests.push(sitAt(sx, z, FACE_BACK, .64));
  }
  return { seats: staffAt(a, people, [[x + w / 2 - .5, back + 1.1]], FACE_DOOR, "ushering"), guests };
}

// A stockroom: shelving in rows and crates by the door.
export function stockRoom(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const { m, back, front } = a;
  for (const z of along(back + .5, front - 1.4, 1.9)) for (const sx of beside(a, 1, 2.2)) shelfUnit(m, sx, z, 1.8, STOCK);
  return { seats: staffAt(a, people, [[a.door, back + 1.4]], FACE_BACK, "stocking"), guests: [] };
}
