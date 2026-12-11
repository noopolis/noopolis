// A coffee shop on a real footprint, for any place with a cafe room: the staffed room gets the espresso counter along
// its back wall (machine, grinder, pastry case, a menu board and warm pendants over it) with its staff behind it, and a
// bar with stools down one side; every cafe room fills the rest with small round tables for two, more of them the
// larger it is, the strip by the door kept clear. Laid out in the room's metres as plan-furnish.ts describes.
import { illuminated, type MeshSink } from "./city-solids.ts";
import { along } from "./hall-interiors.ts";
import type { InteriorSeat, PlanRoom } from "./interior-types.ts";
import { FLOOR, type Area, type PlanFurnished } from "./plan-furnish-home.ts";

const WOOD = "#6b4630", WOOD_LIGHT = "#a5714b", MARBLE = "#efe5d2", STEEL = "#bfc6c8", DARK = "#2e3133", LEATHER = "#8a4632";
const PENDANT = illuminated("#ffcf86");
const TABLE_STEP = 1.95;

/** The counter, bar and tables of one cafe room; its people (the staff) stand behind the counter. */
export function furnishCafe(area: Area, room: PlanRoom): PlanFurnished {
  const { m, w, back, front } = area;
  const seats: InteriorSeat[] = [];
  let first = back + .9, left = -w / 2 + .7;
  if (room.people.length) {
    const counter = Math.min(w - 1.4, 4.6), z = back + 1.05;
    espressoCounter(m, counter, z, back);
    // The staff stand between the back bar and the counter, the robot at the machine.
    const xs = along(-counter / 2 + .6, counter / 2 - .6, Math.max(.8, (counter - 1.2) / Math.max(1, room.people.length - 1)));
    room.people.forEach((p, k) => {
      const x = xs[k % Math.max(1, xs.length)] ?? 0, sz = back + .48;
      seats.push({ p, x, z: sz, at: [x, 0, sz], aisleX: counter / 2 + .5, station: "counter" });
    });
    first = z + 1.55;
    if (w >= 6 && front - first >= 2.2) {
      standingBar(m, -w / 2 + .32, first, front - .2);
      left = -w / 2 + 1.75;
    }
  }
  tables(m, left, w / 2 - .7, first + .55, front - .55);
  if (w >= 4.5) for (const side of [-1, 1]) plant(m, side * (w / 2 - .38), front - .15);
  return { label: room.name, seats, beds: [] };
}

// The espresso counter: a wooden front with a marble top, the machine, grinder and pastry case on it, the back bar
// with cups and the menu board on the wall behind, and three warm pendants hanging over it.
function espressoCounter(m: MeshSink, width: number, z: number, back: number): void {
  const top = FLOOR + 1.02, half = width / 2;
  m.box(0, FLOOR, z, width, 1.02, .62, WOOD);
  m.box(0, FLOOR + .1, z + .32, width - .1, .82, .02, WOOD_LIGHT);
  m.box(0, top, z, width + .1, .06, .72, MARBLE);
  // The espresso machine: a steel body with its group heads, a cup warmer on top.
  const mx = -half + .7;
  m.box(mx, top + .06, z - .02, .86, .46, .5, STEEL);
  m.box(mx, top + .52, z - .02, .82, .05, .46, DARK);
  for (const dx of [-.22, .22]) m.box(mx + dx, top + .2, z + .24, .12, .1, .08, "#b8322a");
  for (const dx of [-.3, -.1, .1, .3]) m.box(mx + dx, top + .57, z - .02, .12, .1, .12, "#f4efe6");
  m.box(mx + .72, top + .06, z, .22, .52, .22, DARK);
  // The pastry case: glass over trays of pastries.
  const px = half - .65;
  m.box(px, top + .06, z, .95, .36, .52, "#d7ecef");
  for (const dx of [-.28, 0, .28]) m.oval(px + dx, top + .14, z, .1, .1, "#d39a55", 8);
  // The back bar, cups along it, and the menu board above.
  m.box(0, FLOOR, back + .22, width, .92, .4, WOOD);
  m.box(0, FLOOR + .92, back + .22, width + .06, .04, .44, MARBLE);
  for (const x of along(-half + .4, half - .4, .34)) m.box(x, FLOOR + .96, back + .2, .1, .11, .1, "#f4efe6");
  const board = Math.min(width - .4, 2.6);
  m.box(0, FLOOR + 1.62, back + .06, board + .12, 1.02, .05, WOOD);
  m.box(0, FLOOR + 1.68, back + .09, board, .9, .02, "#273330");
  for (const [k, span] of [.8, .62, .7, .5].entries())
    m.box(-board / 2 + .2 + span * board / 4, FLOOR + 2.4 - k * .2, back + .1, span * board / 2, .045, .01, "#eae4d4");
  for (const x of [-half * .62, 0, half * .62]) {
    m.box(x, 2.38, z, .02, .5, .02, DARK);
    m.crown(x, 2.14, z, .2, .24, PENDANT);
  }
}

// A standing bar along a side wall, a ledge with high stools.
function standingBar(m: MeshSink, x: number, from: number, to: number): void {
  const length = to - from, mid = (from + to) / 2;
  m.box(x, FLOOR, mid, .1, 1.04, length, WOOD);
  m.box(x + .08, FLOOR + 1.04, mid, .42, .05, length, WOOD_LIGHT);
  for (const z of along(from + .45, to - .45, .8)) {
    m.box(x + .62, FLOOR, z, .06, .74, .06, DARK);
    m.oval(x + .62, FLOOR + .74, z, .2, .2, LEATHER, 10);
  }
}

// Small round tables for two in rows, a chair before and behind each, so aisles run from the door strip up to the
// counter between them; a room too small for a row gets one table.
function tables(m: MeshSink, left: number, right: number, near: number, far: number): void {
  const xs = right - left >= TABLE_STEP ? along(left + .55, right - .55, TABLE_STEP) : [(left + right) / 2];
  const zs = far - near >= TABLE_STEP * .6 ? along(near + .2, far - .2, TABLE_STEP) : [(near + far) / 2];
  for (const x of xs.length ? xs : [(left + right) / 2]) for (const z of zs.length ? zs : [(near + far) / 2]) cafeTable(m, x, z, Math.PI / 2, true);
}

/** One small round cafe table for two, in metres: a chair either side along `yaw` (0: along x), and with `lamp` a warm
 * pendant hanging over it, for a place that sets its own tables (along a window ring, round a hall). */
export function cafeTable(m: MeshSink, x: number, z: number, yaw = 0, lamp = false): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  m.box(x, FLOOR, z, .1, .7, .1, DARK);
  m.oval(x, FLOOR + .7, z, .34, .34, MARBLE, 14);
  for (const side of [-1, 1]) {
    m.box(x + side * .6 * c, FLOOR, z + side * .6 * s, .38, .44, .38, LEATHER, yaw);
    m.box(x + side * .78 * c, FLOOR + .44, z + side * .78 * s, .06, .42, .36, LEATHER, yaw);
  }
  if (!lamp) return;
  m.box(x, FLOOR + 2.3, z, .02, .6, .02, DARK);
  m.crown(x, FLOOR + 2.06, z, .18, .24, PENDANT);
}

function plant(m: MeshSink, x: number, z: number): void {
  m.box(x, FLOOR, z, .34, .36, .34, "#7a5a43");
  m.crown(x, FLOOR + .36, z, .32, .7, "#4f7d4c");
}
