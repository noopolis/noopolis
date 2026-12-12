// A coffee shop, for any place with a cafe room: the staffed room gets the espresso counter along its back wall
// (machine, grinder, pastry case, a menu board and warm pendants over it) with its staff behind it, and a bar with
// stools down one side; every cafe room fills the rest with small round tables for two, more of them the larger it
// is, the strip by the door kept clear. Guests queue at the counter, take the stools and sit at the tables. Laid out
// in the room's metres as plan-furnish.ts describes, about `x` across (0 unless given, as on a grid lot).
import { pastryShelf } from "./cafe-pastries.ts";
import { illuminated, type MeshSink } from "./city-solids.ts";
import { FLOOR } from "./furniture.ts";
import { along } from "./hall-interiors.ts";
import type { GuestPlace } from "./indoor-walk.ts";
import type { InteriorSeat, PlanRoom } from "./interior-types.ts";
import { fitFixture, kitAt, kitChair, kitTable } from "./kit-furnish.ts";
import { FACE_BACK, FACE_DOOR, FACE_LEFT, offset, sitAt, standAt } from "./venue-kit.ts";
import type { VenueArea, VenueFurnished } from "./venue-kit.ts";

type CafeArea = Pick<VenueArea, "m" | "w" | "back" | "front"> & { x?: number | undefined };
// The top of a cafe chair's seat and of a bar stool.
export const CHAIR_TOP = FLOOR + .44, STOOL_TOP = FLOOR + .74;
/** How far each chair of a table for two stands from the table's middle, and the table top's radius. */
export const CHAIR_OUT = .6, TABLE_RADIUS = .34;

const WOOD = "#6b4630", WOOD_LIGHT = "#a5714b", MARBLE = "#efe5d2", STEEL = "#bfc6c8", DARK = "#2e3133", LEATHER = "#8a4632";
const PENDANT = illuminated("#ffcf86");
// The espresso machine's middle from the counter's left end, and where a maker built into the counter stands from it.
const MACHINE_X = .7;
export const BAR = { machine: -.72, grinder: -1.27, work: .9, customer: 1.05, table: .73, pass: .62, display: 1.29 } as const;
// From the room's back wall: the counter's middle and the line the staff stand on, in the middle of the .9 m walk
// between the back bar's marble top (.44 m deep) and the counter's (.72 m deep), so the runner passes the maker without
// squeezing and the maker stands clear of the counter.
export const COUNTER_BACK = 1.7, STAFF_BACK = .89;
/** How far the counter's middle stands out from the staff line. */
export const STAFF_TO_COUNTER = COUNTER_BACK - STAFF_BACK;
// Tables for two, their chairs facing each other across the row: a table every TABLE_STEP metres along a row leaves a
// 1.3 m aisle between tables, a row every TABLE_ROW a .55 m gap between the chair backs of two rows.
const TABLE_STEP = 2, TABLE_ROW = 2.5;

/** The counter, bar and tables of one cafe room; its people (the staff) stand behind the counter. */
export function furnishCafe(area: CafeArea, room: PlanRoom): VenueFurnished & { label: string } {
  const { w, back, front } = area, at = area.x ?? 0, m = at ? offset(area.m, at) : area.m;
  const seats: InteriorSeat[] = [], guests: GuestPlace[] = [];
  let first = back + .9, left = -w / 2 + .7;
  if (room.people.length) {
    const counter = Math.min(w - 1.4, 4.6), z = back + COUNTER_BACK, maker = room.people.findIndex((p) => p.stationary === true), builtIn = maker >= 0;
    espressoCounter(m, counter, z, back, builtIn);
    // The staff stand in the gap between the back bar and the counter, the robot at the machine; one built into the
    // counter (a stationary body) works beside it, where the room sees it, with the grinder moved to the far side.
    const xs = along(-counter / 2 + .6, counter / 2 - .6, Math.max(.8, (counter - 1.2) / Math.max(1, room.people.length - 1)));
    room.people.forEach((p, k) => {
      const slot = builtIn && k < maker ? k + 1 : k;
      const x = k === maker ? -counter / 2 + MACHINE_X - BAR.machine : xs[slot % Math.max(1, xs.length)] ?? 0, sz = back + STAFF_BACK;
      // The staff leave the counter past its end, clear of it by half an aisle.
      seats.push({ p, x, z: sz, at: [x, 0, sz], aisleX: counter / 2 + .6, station: "counter" });
    });
    for (const x of along(-counter / 2 + .8, counter / 2 - .8, 1.1)) guests.push(standAt(x, z + .8, FACE_BACK));
    first = z + 1.55;
    if (w >= 6 && front - first >= 2.2) {
      guests.push(...standingBar(m, -w / 2 + .32, first, front - .2));
      left = -w / 2 + 1.75;
    }
  }
  if (front - .55 >= first + .55) guests.push(...tables(m, left, w / 2 - .7, first + .55, front - .55));
  if (w >= 4.5) for (const side of [-1, 1]) plant(m, side * (w / 2 - .38), front - .15);
  const moved = <T extends { at: readonly number[] }>(p: T): T => ({ ...p, at: [p.at[0]! + at, p.at[1]!, p.at[2]!] });
  return {
    label: room.name,
    seats: seats.map((seat) => ({ ...moved(seat), x: seat.x + at, aisleX: seat.aisleX + at })),
    guests: guests.map(moved),
  };
}

// The espresso counter: a wooden front with a marble top, the machine, grinder and pastry case on it, the back bar
// with cups and the menu board on the wall behind, and three warm pendants hanging over it.
function espressoCounter(m: MeshSink, width: number, z: number, back: number, builtIn: boolean): void {
  const top = FLOOR + BAR.work - .06, half = width / 2;
  const mx = -half + MACHINE_X, px = builtIn ? mx - BAR.machine + BAR.display : half - .65, board = Math.min(width - .4, 2.6);
  // Raised ledge along the public edge, clear of the drip tray.
  m.box(0, FLOOR + BAR.work, z + .33, width, BAR.customer - BAR.work - .035, .045, WOOD);
  m.box(0, FLOOR + BAR.customer - .035, z + .355, width + .06, .035, .19, MARBLE);
  if (fitFixture(m, "counter", 0, FLOOR, z, width + .1, BAR.work, .72, FACE_DOOR, { wood: WOOD_LIGHT, marble: MARBLE })) {
    // The operator brings a removable filter. Keep the second fixed handle.
    const machine: MeshSink = builtIn ? { ...m, face(points, ...args) {
      if (points.every(([x = 0, y = 0, depth = 0]) => Math.abs(x - mx - .178) < .09 &&
        y > FLOOR + BAR.work + .2 && y < FLOOR + BAR.work + .29 && depth < z - .16)) return;
      m.face(points, ...args);
    } } : m;
    kitAt(machine, "espresso", mx, z - .02, FACE_BACK, {}, BAR.work);
    kitAt(m, "grinder", builtIn ? mx + BAR.grinder - BAR.machine : mx + .72, z, FACE_BACK, {}, BAR.work);
    pastryShelf(m, px, FLOOR + BAR.work, z, kitAt(m, "pastry-case", px, z, FACE_DOOR, {}, BAR.work), builtIn);
    fitFixture(m, "counter", 0, FLOOR, back + .22, width + .06, .96, .44, FACE_DOOR, { wood: WOOD, marble: MARBLE });
    for (const x of along(-half + .4, half - .4, .34)) kitAt(m, "cup", x, back + .2, FACE_DOOR, {}, .96);
    fitFixture(m, "menu", 0, FLOOR + 1.62, back + .065, board + .12, 1.02, .08);
    for (const x of [-half * .62, 0, half * .62]) kitAt(m, "pendant", x, z, FACE_DOOR, {}, 2.14 - FLOOR);
    return;
  }
  m.box(0, FLOOR, z, width, BAR.work - .06, .62, WOOD);
  m.box(0, FLOOR + .1, z + .32, width - .1, BAR.work - .2, .02, WOOD_LIGHT);
  m.box(0, top, z, width + .1, .06, .72, MARBLE);
  // The espresso machine: a steel body with its group heads, a cup warmer on top.
  m.box(mx, top + .06, z - .02, .86, .46, .5, STEEL);
  m.box(mx, top + .52, z - .02, .82, .05, .46, DARK);
  for (const dx of [-.22, .22]) m.box(mx + dx, top + .2, z + .24, .12, .1, .08, "#b8322a");
  for (const dx of [-.3, -.1, .1, .3]) m.box(mx + dx, top + .57, z - .02, .12, .1, .12, "#f4efe6");
  m.box(builtIn ? mx + BAR.grinder - BAR.machine : mx + .72, top + .06, z, .22, .52, .22, DARK);
  // The pastry case: glass over trays of pastries.
  pastryShelf(m, px, FLOOR + BAR.work, z, false, builtIn);
  // The back bar, cups along it, and the menu board above.
  m.box(0, FLOOR, back + .22, width, .92, .4, WOOD);
  m.box(0, FLOOR + .92, back + .22, width + .06, .04, .44, MARBLE);
  for (const x of along(-half + .4, half - .4, .34)) m.box(x, FLOOR + .96, back + .2, .1, .11, .1, "#f4efe6");
  m.box(0, FLOOR + 1.62, back + .06, board + .12, 1.02, .05, WOOD);
  m.box(0, FLOOR + 1.68, back + .09, board, .9, .02, "#273330");
  for (const [k, span] of [.8, .62, .7, .5].entries())
    m.box(-board / 2 + .2 + span * board / 4, FLOOR + 2.4 - k * .2, back + .1, span * board / 2, .045, .01, "#eae4d4");
  for (const x of [-half * .62, 0, half * .62]) {
    m.box(x, 2.38, z, .02, .5, .02, DARK);
    m.crown(x, 2.14, z, .2, .24, PENDANT);
  }
}

// A standing bar along a side wall, a ledge with high stools, a guest's place on each stool.
function standingBar(m: MeshSink, x: number, from: number, to: number): GuestPlace[] {
  const length = to - from, mid = (from + to) / 2, guests: GuestPlace[] = [];
  if (!fitFixture(m, "counter", x + .08, FLOOR, mid, length, BAR.customer, .42, 0, { wood: WOOD, marble: WOOD_LIGHT })) {
    m.box(x, FLOOR, mid, .1, BAR.customer - .05, length, WOOD);
    m.box(x + .08, FLOOR + BAR.customer - .05, mid, .42, .05, length, WOOD_LIGHT);
  }
  for (const z of along(from + .45, to - .45, .8)) {
    if (!kitAt(m, "stool", x + .62, z, FACE_LEFT, { colors: { cushion: LEATHER } })) {
      m.box(x + .62, FLOOR, z, .06, .74, .06, DARK);
      m.oval(x + .62, STOOL_TOP, z, .2, .2, LEATHER, 10);
    }
    guests.push(sitAt(x + .62, z, FACE_LEFT, STOOL_TOP));
  }
  return guests;
}

// Small round tables for two in rows, a chair either side of each across the row, so a clear aisle runs between every
// two tables from the door strip; a room too small for a row gets one table. A guest's place on each chair, facing the table.
function tables(m: MeshSink, left: number, right: number, near: number, far: number): GuestPlace[] {
  const xs = right - left >= TABLE_STEP ? along(left + .8, right - .8, TABLE_STEP) : [(left + right) / 2];
  const zs = far - near >= TABLE_ROW * .6 ? along(near + .2, far - .2, TABLE_ROW) : [(near + far) / 2];
  const guests: GuestPlace[] = [];
  for (const x of xs.length ? xs : [(left + right) / 2]) for (const z of zs.length ? zs : [(near + far) / 2]) {
    cafeTable(m, x, z, Math.PI / 2, true);
    guests.push(sitAt(x, z - CHAIR_OUT, FACE_DOOR, CHAIR_TOP), sitAt(x, z + CHAIR_OUT, FACE_BACK, CHAIR_TOP));
  }
  return guests;
}

/** One small round cafe table for two, in metres: a chair either side along `yaw` (0: along x), and with `lamp` a warm
 * pendant hanging over it, for a place that sets its own tables (along a window ring, round a hall). */
export function cafeTable(m: MeshSink, x: number, z: number, yaw = 0, lamp = false): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  if (kitTable(m, "cafe-table", x, z, TABLE_RADIUS * 2, TABLE_RADIUS * 2, FLOOR + BAR.table)) {
    // Each chair faces the table across it.
    for (const side of [-1, 1]) kitChair(m, "cafe-chair", x + side * CHAIR_OUT * c, z + side * CHAIR_OUT * s, side < 0 ? yaw : yaw + Math.PI, CHAIR_TOP);
  } else {
    m.box(x, FLOOR, z, .1, BAR.table, .1, DARK);
    m.oval(x, FLOOR + .7, z, TABLE_RADIUS, TABLE_RADIUS, MARBLE, 14);
    const seat = .38, backDepth = .06, back = CHAIR_OUT + (seat + backDepth) / 2;
    for (const side of [-1, 1]) {
      m.box(x + side * CHAIR_OUT * c, FLOOR, z + side * CHAIR_OUT * s, seat, .44, seat, LEATHER, yaw);
      m.box(x + side * back * c, FLOOR + .44, z + side * back * s, backDepth, .42, .36, LEATHER, yaw);
    }
  }
  if (!lamp || fitFixture(m, "pendant", x, FLOOR + 2.06, z, .36, .84, .36)) return;
  m.box(x, FLOOR + 2.3, z, .02, .6, .02, DARK);
  m.crown(x, FLOOR + 2.06, z, .18, .24, PENDANT);
}

function plant(m: MeshSink, x: number, z: number): void {
  if (kitAt(m, "plant", x, z, Math.PI / 2, { scale: [.8, .95, .8] })) return;
  m.box(x, FLOOR, z, .34, .36, .34, "#7a5a43");
  m.crown(x, FLOOR + .36, z, .32, .7, "#4f7d4c");
}
