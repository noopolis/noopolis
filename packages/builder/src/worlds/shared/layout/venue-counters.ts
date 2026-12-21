// Rooms served over a counter: a bakery, a café's coffee bar, a bar, a pharmacy, a shop and a supermarket's tills. The
// counter runs across the room before the back wall with a way round it at the side away from the door; the staff stand
// behind it facing the room, guests queue before it (or sit at a bar on stools) and the front of the room holds what
// the kind of place has there: bistro tables, shelves, waiting chairs. Same metres as venue-kit.ts.
import type { Person } from "@noopolis/model";
import { chair, plant } from "./furniture.ts";
import { along } from "./hall-interiors.ts";
import { fitFixture } from "./kit-furnish.ts";
import { counter, FACE_BACK, FACE_DOOR, FACE_LEFT, FACE_RIGHT, beside, shelfUnit, sitAt, standAt, staffAt, stoolsAlong,
  tableFor, wallShelves } from "./venue-kit.ts";
import type { GuestPlace, VenueArea, VenueFurnished } from "./venue-kit.ts";

export type CounterStyle = "bakery" | "bar" | "pharmacy" | "shop" | "grocery";

const GOODS = ["#c97754", "#89ab68", "#dfb567", "#7ca2a6", "#b98bb0"];
const LOAVES = ["#c98b4f", "#b0743f", "#dca86a", "#9c6235"];
const BOTTLES = ["#5f8a5a", "#8a3f3a", "#c7a35a", "#4f6f8a", "#d9d2b8"];
const MEDICINE = ["#f0f2ea", "#9fd0c4", "#e6b8a8", "#b9c9e8"];
const LOOK: Readonly<Record<CounterStyle, { body: string; top: string; seat: string; table: string }>> = {
  bakery: { body: "#b98656", top: "#f0e2c4", seat: "#9e6b4f", table: "#d8b384" },
  bar: { body: "#5a3a2c", top: "#9a6a44", seat: "#7d3f36", table: "#8a6248" },
  pharmacy: { body: "#e4ebe4", top: "#ffffff", seat: "#6f9f96", table: "#d5e0d8" },
  shop: { body: "#8a6c50", top: "#e6d6b6", seat: "#9b6d5a", table: "#c8b38c" },
  grocery: { body: "#718d69", top: "#e6dfc6", seat: "#9b6d5a", table: "#c8b38c" },
};

/** A counter room: staff behind the counter, guests before it and at what the front of the room holds. */
export function counterRoom(a: VenueArea, people: readonly Person[], style: CounterStyle): VenueFurnished {
  const { m, x, w, back } = a, look = LOOK[style];
  // The way behind the counter opens on the side away from the door.
  const side = a.door <= x ? 1 : -1, gap = .95, run = Math.min(w - gap - .5, 6.2);
  const left = side > 0 ? x - w / 2 + .25 : x + w / 2 - .25 - run, cx = left + run / 2, cz = back + 1.6;
  backWall(a, style, cx, run);
  counter(m, cx, cz, run, look.body, look.top);
  onCounter(a, style, cx, cz, run);
  const staffXs = along(cx - run / 2 + .55, cx + run / 2 - .45, 1.1);
  const aisle = side > 0 ? x + w / 2 - .25 - gap / 2 : x - w / 2 + .25 + gap / 2;
  const seats = staffAt(a, people, staffXs.map((sx) => [sx, back + .82]), FACE_DOOR, style, aisle);
  // Guests before the counter: on stools at a bar, standing in line anywhere else.
  const before = along(cx - run / 2 + .5, cx + run / 2 - .5, style === "bar" ? .8 : .95);
  const guests: GuestPlace[] = style === "bar" ? stoolsAlong(m, before, cz + .85, .78, look.seat)
    : before.map((gx) => standAt(gx, cz + 1.05, FACE_BACK));
  guests.push(...frontOfRoom(a, style, cz + 1.9));
  return { seats, guests };
}

// What hangs or stands against the back wall behind the staff.
function backWall({ m, x, w, back }: VenueArea, style: CounterStyle, cx: number, run: number): void {
  const z = back + .24;
  if (style === "bakery") {
    // Bread racks of loaves and a chalk menu between them.
    wallShelves(m, cx, z, Math.min(run, 4.4), LOAVES, "#8a6342");
    m.box(x + w / 2 - .6, 1.15, back + .08, .9, .6, .05, "#3f4a45");
  } else if (style === "bar") {
    wallShelves(m, cx, z, run, BOTTLES, "#4a3328");
    m.box(cx, 1.95, back + .08, run - .4, .35, .04, "#b9c7c9");
  } else if (style === "pharmacy") {
    wallShelves(m, cx, z, run, MEDICINE, "#dfe6df");
    // The green cross over the counter.
    m.box(x - w / 2 + .7, 1.6, back + .1, .5, .16, .06, "#3f9a6a");
    m.box(x - w / 2 + .7, 1.43, back + .1, .16, .5, .06, "#3f9a6a");
  } else wallShelves(m, cx, z, run, GOODS);
}

// The till and what is sold over the counter.
function onCounter({ m }: VenueArea, style: CounterStyle, cx: number, cz: number, run: number): void {
  const top = 1.05, end = cx + run / 2 - .45;
  if (!fitFixture(m, "till", end, top, cz - .1, .42, .42, .34)) {
    m.box(end, top, cz - .1, .42, .22, .34, "#4c5658");
    m.box(end, top + .22, cz - .16, .36, .2, .04, "#9ec6bd");
  }
  if (style === "bakery") {
    if (run > 1.4 && fitFixture(m, "pastry-case", cx - .4, top, cz + .1, run - 1.4, .36, .5)) return;
    // A glass case of cakes and loaves along the front of the counter.
    m.box(cx - .4, top, cz + .1, run - 1.4, .36, .5, "#cfe3e2");
    for (const [i, lx] of along(cx - run / 2 + .9, cx + run / 2 - 1.7, .45).entries())
      m.oval(lx, top + .05, cz + .1, .17, .12, LOAVES[i % LOAVES.length]!, 8);
  } else if (style === "bar") {
    for (const tx of along(cx - run / 2 + 1, cx + run / 2 - 1.2, .55)) m.box(tx, top, cz - .2, .07, .42, .07, "#c0c4bf");
  } else if (style === "pharmacy") m.box(cx - .8, top, cz, .6, .3, .3, "#e1ecf2");
}

// The front of the room past the guests at the counter, kept clear along the door's lane.
function frontOfRoom(a: VenueArea, style: CounterStyle, from: number): GuestPlace[] {
  const { m, x, w, front } = a, look = LOOK[style], guests: GuestPlace[] = [];
  if (style === "bakery" || style === "bar") {
    // Bistro tables off the door's lane, two seats each (four in a bar).
    const four = style === "bar";
    for (const tz of along(from + .8, front - .9, 2.3)) for (const tx of beside(a, four ? 1.15 : 1.1, 2.4)) {
      guests.push(...tableFor(m, tx, tz, four, look.table, look.seat));
    }
    if (front - from > 1.2) plant(m, x + w / 2 - .4, front - .3, 0, .9);
  } else if (style === "pharmacy") {
    // Waiting chairs along the wall away from the door.
    const wx = a.door <= x ? x + w / 2 - .45 : x - w / 2 + .45, heading = a.door <= x ? FACE_LEFT : FACE_RIGHT;
    for (const z of along(from + .3, front - .4, .8)) {
      chair(m, wx, z, look.seat, heading);
      guests.push(sitAt(wx, z, heading));
    }
    shelfUnit(m, x + (a.door <= x ? -1 : 1) * Math.min(1.6, w / 2 - 1.2), (from + front) / 2, 1.8, MEDICINE, true);
  } else guests.push(...aisles(a, from, GOODS));
  return guests;
}

/** Shelving in aisles across a room from `from` to its front, a shopper (or reader) before each shelf face. */
export function aisles(a: VenueArea, from: number, colors: readonly string[]): GuestPlace[] {
  const { m, front } = a, guests: GuestPlace[] = [];
  for (const z of along(from + .6, front - .9, 2)) for (const sx of beside(a, 1.1, 2.6)) {
    shelfUnit(m, sx, z, 2, colors);
    guests.push(standAt(sx - .5, z + .75, FACE_BACK), standAt(sx + .5, z - .75, FACE_DOOR));
  }
  return guests;
}
