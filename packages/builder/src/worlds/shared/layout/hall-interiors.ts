// Rooms furnished across their whole floor area instead of at one room's nominal size: a church's nave, a station's
// ticket hall, waiting area and passages, a shop floor and a workshop. Each fills the clear rectangle it is given, in
// the interior's metres: `width` across x about `x`, and from its back wall at `far` (negative) to `-far`.
import type { MeshSink } from "./city-solids.ts";

import { fitFixture } from "./kit-furnish.ts";

const FLOOR = .14;
const HALL_ROOMS: Readonly<Record<string, string>> = {
  nave: "#cdbfa5", "ticket-hall": "#c9c2b3", waiting: "#c4bdae", passage: "#bdb6a6", "shop-floor": "#d7cbb3", workshop: "#a9a397",
};

export const isHallRoom = (type: string | undefined): boolean => !!type && type in HALL_ROOMS;
export const hallFloorColor = (type: string | undefined): string | undefined => type ? HALL_ROOMS[type] : undefined;

/** Furnishes a hall room filling `width` by `-2 * far` metres about (x, z); false for any other room. */
export function furnishHallRoom(m: MeshSink, type: string | undefined, x: number, z: number, width: number, far: number): boolean {
  const room = { m, x, z, w: width, d: -2 * far, far: z + far, near: z - far };
  switch (type) {
    case "nave": nave(room); return true;
    case "ticket-hall": ticketHall(room); return true;
    case "waiting": waiting(room); return true;
    case "passage": passage(room); return true;
    case "shop-floor": shopFloor(room); return true;
    case "workshop": workshop(room); return true;
    default: return false;
  }
}

interface Room { m: MeshSink; x: number; z: number; w: number; d: number; far: number; near: number }

// Positions from `from` to `to` (inclusive where it lands) every `step`, centred in the run.
export function along(from: number, to: number, step: number): number[] {
  const count = Math.max(0, Math.floor((to - from) / step) + 1), start = (from + to - (count - 1) * step) / 2;
  return Array.from({ length: count }, (_, i) => start + i * step);
}

// The nave runs along x from the door at -x to the altar at +x: pews either side of a centre aisle, columns between
// the nave and the side aisles, a pulpit, the organ over the door.
function nave({ m, x, z, w, d }: Room): void {
  const east = x + w / 2, west = x - w / 2, aisle = Math.min(1.1, d * .12);
  m.box(east - 1.4, FLOOR, z, 2.4, .32, Math.min(d * .7, 7), "#b9a27f");
  m.box(east - 1.2, FLOOR + .32, z, .9, .95, Math.min(2.4, d * .3), "#ece4d0");
  for (const side of [-1, 1]) m.box(east - 1.2, FLOOR + 1.27, z + side * Math.min(.9, d * .1), .08, .5, .08, "#e7c86a");
  const pewEnd = d / 2 - Math.min(1.6, d * .14), length = pewEnd - aisle;
  if (length > .6) for (const px of along(west + 2.2, east - 4, 1.05)) for (const side of [-1, 1]) {
    const pz = z + side * (aisle + length / 2);
    if (fitFixture(m, "pew", px, FLOOR, pz, length, .92, .48, 0)) continue;
    m.box(px, FLOOR, pz, .48, .44, length, "#7a5236");
    m.box(px - .22, FLOOR + .44, pz, .07, .48, length, "#6a4630");
  }
  if (d > 7) for (const px of along(west + 2.5, east - 3.2, 5)) for (const side of [-1, 1])
    m.box(px, FLOOR, z + side * (pewEnd + .45), .75, 3.4, .75, "#d2c8b4");
  m.box(east - 5, FLOOR, z + (d / 2 - 1.1), 1, 1.45, 1, "#8a6a48");
  if (w > 10 && !fitFixture(m, "organ", west + .6, FLOOR, z, Math.min(d * .5, 6), 3.8, .9, 0)) {
    m.box(west + .6, FLOOR, z, .9, 3.6, Math.min(d * .5, 6), "#7b5b3e");
    for (const dz of along(-Math.min(d * .22, 2.6), Math.min(d * .22, 2.6), .45)) m.box(west + 1.1, FLOOR + 2.2, z + dz, .12, 1.6, .12, "#c9b27a");
  }
}

// Counters along the back wall, the yellow ticket machines, and the departures board over them.
function ticketHall({ m, x, w, d, far, near }: Room): void {
  for (const cx of along(x - w / 2 + 1.6, x + w / 2 - 1.6, 2.6)) {
    if (!fitFixture(m, "counter", cx, FLOOR, far + .55, 2.1, 1.05, .8)) m.box(cx, FLOOR, far + .55, 2.1, 1.05, .8, "#d8cdb8");
    m.box(cx, FLOOR + 1.05, far + .45, 2.1, .7, .05, "#a9c4cc");
  }
  // Machines stand in banks of four, the banks in rows down the hall.
  for (const mz of along(far + 3.5, near - 2, 7)) for (const gx of along(x - w / 2 + 3, x + w / 2 - 3, 10))
    for (const mx of along(gx - 1.3, gx + 1.3, .85)) {
      m.box(mx, FLOOR, mz, .7, 1.55, .5, "#f2c230");
      m.box(mx, FLOOR + .9, mz + .26, .5, .45, .03, "#1f3a8a");
    }
  board(m, x, far + .2, Math.min(w * .5, 5));
  if (d > 6) bins(m, x, near - .6, w);
}

// Back-to-back benches in rows, a departures board and plants.
function waiting({ m, x, w, d, far, near }: Room): void {
  for (const bz of along(far + 2, near - 1.5, 4.5)) for (const bx of along(x - w / 2 + 2, x + w / 2 - 2, 4)) {
    const paint = { wood: "#6b6f75", "wood-dark": "#585c62", grain: "#656871" };
    if (fitFixture(m, "pew", bx, FLOOR, bz + .225, 2.4, .9, .45, Math.PI / 2, paint)) {
      fitFixture(m, "pew", bx, FLOOR, bz - .225, 2.4, .9, .45, -Math.PI / 2, paint);
      continue;
    }
    m.box(bx, FLOOR, bz, 2.4, .45, .9, "#6b6f75");
    m.box(bx, FLOOR + .45, bz, 2.4, .45, .08, "#585c62");
  }
  board(m, x, far + .2, Math.min(w * .4, 4));
  for (const side of [-1, 1]) if (w > 4 && d > 3) {
    const px = x + side * (w / 2 - .7);
    if (!fitFixture(m, "plant", px, FLOOR, near - .7, .9, 1.1, .9)) m.oval(px, FLOOR, near - .7, .45, .45, "#5f8a54", 8);
  }
}

// A passage under the tracks: kiosks and shopfronts along its back wall, boards hung along it, bins by the walls.
function passage({ m, x, w, far, near }: Room): void {
  const colors = ["#c96a3c", "#3d6f8c", "#8c3d55", "#4f7a4a"];
  along(x - w / 2 + 2.2, x + w / 2 - 2.2, 7).forEach((kx, i) => {
    if (fitFixture(m, "kiosk", kx, FLOOR, far + 1.15, 3.4, 2.52, 2.2, Math.PI / 2, { accent: colors[i % colors.length]! })) return;
    m.box(kx, FLOOR, far + 1, 3.2, 2.4, 1.9, colors[i % colors.length]!);
    m.box(kx, FLOOR + 2.4, far + 2.05, 3.4, .12, .5, "#e8dcc4");
    m.box(kx, FLOOR, far + 2.1, 2.6, .95, .25, "#d8cdb8");
  });
  for (const bx of along(x - w / 2 + 4, x + w / 2 - 4, 11)) board(m, bx, (far + near) / 2 + 1.5, 2.2, 2.6);
  bins(m, x, near - .5, w);
}

// Shelving runs in rows with goods on them, the counter by the door.
function shopFloor({ m, x, w, d, far, near }: Room): void {
  const goods = ["#b5735a", "#cdb27a", "#7d9a84", "#8494ad", "#c99a72"];
  const run = Math.max(1, w - 4);
  along(far + 1, near - 2.6, 3).forEach((sz, i) => {
    const count = Math.ceil(run / 2), length = run / count;
    if (fitFixture(m, "stock-shelves", x + 1 - run / 2 + length / 2, FLOOR, sz, length, 1.77, .55)) {
      for (let j = 1; j < count; j++) fitFixture(m, "stock-shelves", x + 1 - run / 2 + (j + .5) * length, FLOOR, sz, length, 1.77, .55);
      return;
    }
    m.box(x + 1, FLOOR, sz, run, 1.55, .55, "#9a8466");
    for (const [k, gx] of along(x + 1 - run / 2 + .4, x + 1 + run / 2 - .4, .9).entries())
      if ((i + k) % 3) m.box(gx, FLOOR + 1.55, sz, .7, .22, .45, goods[(i + k) % goods.length]!);
  });
  const cx = x - w / 2 + 1.6;
  if (d > 3 && !fitFixture(m, "counter", cx, FLOOR, near - 1.1, 2.4, 1, .7)) m.box(cx, FLOOR, near - 1.1, 2.4, 1, .7, "#7f5841");
  if (!fitFixture(m, "till", cx, FLOOR + 1, near - 1.1, .5, .3, .4)) m.box(cx, FLOOR + 1, near - 1.1, .5, .3, .4, "#3c4648");
}

// Workbenches with vices, a lathe, racks of tools on the back wall and crates stacked by it.
function workshop({ m, x, w, d, far, near }: Room): void {
  for (const bx of along(x - w / 2 + 2, x + w / 2 - 3, 4)) for (const bz of along(far + 2.4, near - 1.4, 3.2)) {
    if (!fitFixture(m, "desk", bx, FLOOR, bz, 2.2, .9, .9)) m.box(bx, FLOOR, bz, 2.2, .9, .9, "#8c6b4a");
    m.box(bx + .7, FLOOR + .9, bz, .25, .2, .3, "#5d6970");
  }
  for (const rx of along(x - w / 2 + 1, x + w / 2 - 1, 2.4))
    if (!fitFixture(m, "stock-shelves", rx, FLOOR, far + .3, 2, 2.1, .35)) m.box(rx, FLOOR, far + .3, 2, 2.1, .35, "#6d6458");
  m.box(x + w / 2 - 1.4, FLOOR, (far + near) / 2, 1.1, 1.2, 2.2, "#5f6b6e");
  for (const [k, cz] of along(far + 1, Math.min(near - 1, far + 4), 1.1).entries()) {
    const cx = x + w / 2 - .7 - (k % 2) * .2, height = .8 + (k % 3) * .3;
    if (!fitFixture(m, "trunk", cx, FLOOR, cz, .9, height, .9)) m.box(cx, FLOOR, cz, .9, height, .9, "#a8865a");
  }
  if (d > 6) m.box(x - w / 2 + .9, FLOOR, near - 1.2, 1.2, 1.8, 1.2, "#4f5a5e");
}

// A departures board on legs, its face toward +z.
function board(m: MeshSink, x: number, z: number, width: number, legs = 1.9): void {
  for (const side of [-1, 1]) m.box(x + side * (width / 2 - .1), FLOOR, z, .08, legs, .08, "#3c4648");
  m.box(x, FLOOR + legs, z, width, .75, .12, "#1d2a44");
  m.box(x, FLOOR + legs + .2, z + .07, width - .2, .35, .02, "#f2c230");
}

function bins(m: MeshSink, x: number, z: number, width: number): void {
  for (const bx of along(x - width / 2 + 1, x + width / 2 - 1, 6))
    if (!fitFixture(m, "berlin-bin", bx, FLOOR, z, .4, .8, .4, Math.PI / 2, { iron: "#4a5a52" }))
      m.box(bx, FLOOR, z, .4, .8, .4, "#4a5a52");
}
