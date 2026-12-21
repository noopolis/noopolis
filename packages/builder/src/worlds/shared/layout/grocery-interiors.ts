// Supermarket rooms: checkout tills with conveyor, acrylic shield, queue and fresh produce displays
// (`groceryRoom`), and stocked grocery gondolas with varied product categories and backlit perimeter
// cold cases (`groceryAislesRoom`). Reuses venue-kit.ts coordinates and keeps every staff and guest
// standing spot clear of fixtures.
import type { Person } from "@noopolis/model";
import type { MeshSink } from "./city-solids.ts";
import { FLOOR } from "./furniture.ts";
import { along } from "./hall-interiors.ts";
import { fitFixture } from "./kit-furnish.ts";
import { beside, FACE_BACK, FACE_DOOR, standAt, staffAt } from "./venue-kit.ts";
import type { GuestPlace, VenueArea, VenueFurnished } from "./venue-kit.ts";

const DIA_RED = "#c81e25";
const WHITE = "#f2efe8";
const METAL = "#d8dce0";
const DARK_BELT = "#2e3338";
const SILVER = "#9ea6ad";
const GLASS_COOL = "#cce4ec";
const CHILL_GLOW = { hex: "#e4f2f7", emissive: true } as const;
const PRICE_YELLOW = "#ebc238";
const SHIELD = "#b8d6df";

// Distinct product palettes per gondola bay so adjacent aisles read as different supermarket categories.
const CATEGORIES: readonly (readonly string[])[] = [
  ["#d43f3a", "#e8c445", "#4c8c4a", "#f2efe8", "#3b6ea5"], // dry goods, yerba, pasta, flour
  ["#e07d24", "#d94b4b", "#f0d878", "#5b9a68", "#8f5a9a"], // snacks, biscuits, cereals
  ["#3b7ab8", "#4ca08a", "#e8e4d8", "#d65a47", "#6b9c4e"], // drinks, oils, sauces
  ["#f4f2ec", "#eef1f5", "#e8eef2", "#d9e6f0", "#f0e8e4"], // paper goods & household packs
  ["#2f8a78", "#4874b5", "#e0a83b", "#c94b4b", "#e8e6de"], // cleaning & personal care
];
const COLD_GOODS = ["#f5f7f8", "#4b86c4", "#d64545", "#e8c84a", "#65a856", "#e09578"];
const PRODUCE = ["#cc3d35", "#e58225", "#5a9142", "#e8c338", "#b98e5c", "#7ba64e"];

/** Checkout room ("Tills"): red-and-white checkout belt, till, COVID acrylic guard, queue and front produce/promo displays. */
export function groceryRoom(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const { m, x, w, back, front } = a;
  const side = a.door <= x ? 1 : -1;
  const gap = 0.95;
  const run = Math.max(1.8, Math.min(w - gap - 0.5, 5.8));
  const left = side > 0 ? x - w / 2 + 0.25 : x + w / 2 - 0.25 - run;
  const cx = left + run / 2;
  const cz = back + 1.55;

  // Back wall behind the cashier: white back-fixture with red header band and stocked essentials shelves.
  backCheckoutWall(m, cx, back + 0.24, run);

  // Red-and-white checkout lane counter with dark conveyor belt, till, scanner and acrylic screen.
  checkoutCounter(m, cx, cz, run);

  const staffXs = along(cx - run / 2 + 0.55, cx + run / 2 - 0.45, 1.1);
  const aisle = side > 0 ? x + w / 2 - 0.25 - gap / 2 : x - w / 2 + 0.25 + gap / 2;
  const seats = staffAt(a, people, staffXs.map((sx) => [sx, back + 0.8]), FACE_DOOR, "grocery", aisle);

  // Checkout queue standing spots in front of the belt, facing the cashier.
  const queueXs = along(cx - run / 2 + 0.5, cx + run / 2 - 0.5, 0.95);
  const guests: GuestPlace[] = queueXs.map((gx) => standAt(gx, cz + 1.02, FACE_BACK));

  // Front-of-room fresh produce bin and promotional endcap when depth permits.
  const displayFrom = cz + 1.85;
  if (front - displayFrom >= 1.05) {
    const dz = Math.min(front - 0.55, displayFrom + 0.52);
    const cols = beside(a, 0.95, 2.3);
    cols.forEach((dx, idx) => {
      if (idx % 2 === 0) produceDisplay(m, dx, dz, 1.55);
      else promoDisplay(m, dx, dz, 1.35);
      // Shopper standing spot facing the display from the front/aisle side when inside room bounds.
      const gz = dz + 0.68;
      if (gz <= front - 0.2) guests.push(standAt(dx, gz, FACE_BACK));
      else if (dz - 0.68 >= cz + 1.45) guests.push(standAt(dx, dz - 0.68, FACE_DOOR));
    });
  }

  return { seats, guests };
}

/** Main sales floor ("Aisles"): backlit perimeter cold cases along the back wall + stocked supermarket gondolas. */
export function groceryAislesRoom(a: VenueArea, people: readonly Person[]): VenueFurnished {
  const { m, x, w, back, front } = a;
  const guests: GuestPlace[] = [];

  // Bank of refrigerated dairy & beverage cold cases along the back wall.
  const coldRun = Math.max(1.8, w - 0.5);
  coldCaseBank(m, x, back + 0.34, coldRun);

  // Shopper browsing spots facing the cold cases (kept clear of the door lane where staff stock).
  for (const gx of along(x - coldRun / 2 + 0.6, x + coldRun / 2 - 0.6, 1.35)) {
    if (Math.abs(gx - a.door) < 0.75) continue;
    guests.push(standAt(gx, back + 1.12, FACE_BACK));
  }

  // Stocked double-sided supermarket gondolas across the sales floor.
  const shelfRows = along(back + 2.05, front - 0.65, 2.0);
  const shelfCols = beside(a, 1.05, 2.45);
  let bayIndex = 0;
  for (const sz of shelfRows) {
    for (const sx of shelfCols) {
      const len = Math.min(1.9, Math.max(1.3, (w / Math.max(1, shelfCols.length)) - 0.9));
      gondola(m, sx, sz, len, CATEGORIES[bayIndex % CATEGORIES.length]!, bayIndex);
      bayIndex++;
      if (sz + 0.68 <= front - 0.2) guests.push(standAt(sx - 0.35, sz + 0.68, FACE_BACK));
      if (sz - 0.68 >= back + 1.3) guests.push(standAt(sx + 0.35, sz - 0.68, FACE_DOOR));
    }
  }

  // Guarantee at least one guest browsing spot even in the narrowest test room.
  if (!guests.length) guests.push(standAt(x, Math.min(front - 0.35, back + 1.15), FACE_BACK));

  const seats = staffAt(a, people, [[a.door, back + 1.15]], FACE_BACK, "stocking");
  return { seats, guests };
}

function backCheckoutWall(m: MeshSink, cx: number, z: number, run: number): void {
  const w = Math.min(run, 5.2);
  m.box(cx, FLOOR, z, w, 1.78, 0.36, WHITE);
  // Red DIA header fascia stripe across the top of the back wall fixture.
  m.box(cx, 1.62, z + 0.04, w, 0.24, 0.34, DIA_RED);
  m.box(cx, 1.56, z + 0.05, w, 0.06, 0.34, WHITE);
  const colors = CATEGORIES[0]!;
  [0.58, 0.98, 1.32].forEach((y, row) => {
    m.box(cx, y - 0.04, z + 0.04, w - 0.12, 0.04, 0.32, METAL);
    for (const [i, gx] of along(cx - w / 2 + 0.25, cx + w / 2 - 0.25, 0.36).entries()) {
      const h = 0.22 + ((i + row) % 3) * 0.04;
      m.box(gx, y, z + 0.08, 0.24, h, 0.2, colors[(i * 2 + row) % colors.length]!);
    }
  });
}

function checkoutCounter(m: MeshSink, cx: number, cz: number, run: number): void {
  // White body with red DIA front panel and dark kickplate.
  m.box(cx, FLOOR, cz, run, 0.84, 0.72, WHITE);
  m.box(cx, FLOOR + 0.14, cz + 0.34, run - 0.06, 0.56, 0.06, DIA_RED);
  m.box(cx, FLOOR, cz + 0.35, run - 0.04, 0.12, 0.05, DARK_BELT);
  // Countertop + dark conveyor belt along the customer side.
  m.box(cx, 0.98, cz, run + 0.06, 0.06, 0.78, METAL);
  const beltW = Math.max(0.8, run - 1.1);
  m.box(cx - 0.38, 1.03, cz + 0.06, beltW, 0.03, 0.42, DARK_BELT);
  // Till / POS register at the cashier end of the belt.
  const tillX = cx + run / 2 - 0.46;
  if (!fitFixture(m, "till", tillX, 1.04, cz - 0.08, 0.42, 0.42, 0.34)) {
    m.box(tillX, 1.04, cz - 0.08, 0.42, 0.2, 0.34, "#40484d");
    m.box(tillX, 1.24, cz - 0.14, 0.34, 0.22, 0.05, "#8db8c4");
  }
  // March 2020 COVID-19 protective acrylic screen between cashier and customer.
  m.box(tillX - 0.06, 1.04, cz + 0.24, 0.82, 0.58, 0.03, SHIELD);
  for (const sx of [-0.4, 0.4]) m.box(tillX - 0.06 + sx, 1.04, cz + 0.24, 0.035, 0.6, 0.05, SILVER);
  // Small impulse snack rack along the front end of the counter.
  const rackX = cx - run / 2 + 0.38;
  m.box(rackX, FLOOR + 0.15, cz + 0.4, 0.62, 0.72, 0.14, METAL);
  for (const [i, y] of [0.35, 0.58, 0.78].entries()) {
    m.box(rackX, y, cz + 0.42, 0.52, 0.12, 0.1, CATEGORIES[1]![i % 5]!);
  }
}

function coldCaseBank(m: MeshSink, cx: number, z: number, width: number): void {
  // White insulated cabinet + stainless base bumper + red top header canopy visible from all angles.
  m.box(cx, FLOOR, z, width, 1.82, 0.6, WHITE);
  m.box(cx, FLOOR, z + 0.29, width, 0.28, 0.05, SILVER);
  m.box(cx, 1.74, z + 0.02, width + 0.02, 0.22, 0.64, DIA_RED);
  m.box(cx, 1.96, z + 0.02, width + 0.02, 0.04, 0.64, GLASS_COOL);
  m.box(cx, 1.68, z + 0.29, width, 0.06, 0.08, WHITE);
  // Cool backlit display recess with chilled shelves of milk, yogurt, drinks and deli packs.
  m.box(cx, 0.42, z + 0.22, width - 0.16, 1.24, 0.16, CHILL_GLOW);
  [0.54, 0.88, 1.22, 1.52].forEach((y, tier) => {
    m.box(cx, y - 0.04, z + 0.24, width - 0.18, 0.04, 0.22, METAL);
    for (const [i, gx] of along(cx - width / 2 + 0.24, cx + width / 2 - 0.24, 0.28).entries()) {
      const h = tier === 0 ? 0.24 : 0.2 + ((i + tier) % 2) * 0.05;
      m.box(gx, y, z + 0.26, 0.18, h, 0.16, COLD_GOODS[(i + tier * 2) % COLD_GOODS.length]!);
    }
  });
  // Thin vertical glass-door mullions across the cooler bank.
  const doors = Math.max(2, Math.round(width / 1.1));
  for (let i = 0; i <= doors; i++) {
    const mx = cx - width / 2 + 0.06 + ((width - 0.12) * i) / doors;
    m.box(mx, 0.42, z + 0.31, 0.04, 1.28, 0.04, GLASS_COOL);
  }
}

function gondola(m: MeshSink, x: number, z: number, length: number, colors: readonly string[], seed: number): void {
  // White metal gondola spine + red base plinth.
  m.box(x, FLOOR, z, length, 0.16, 0.62, DIA_RED);
  m.box(x, FLOOR + 0.16, z, length - 0.04, 1.28, 0.08, WHITE);
  // Three stocked shelf tiers on both faces with yellow price-rail strips.
  [0.34, 0.72, 1.1].forEach((y, tier) => {
    m.box(x, y - 0.04, z, length, 0.04, 0.6, METAL);
    for (const side of [-1, 1]) {
      m.box(x, y - 0.04, z + side * 0.3, length - 0.02, 0.045, 0.02, PRICE_YELLOW);
      for (const [i, t] of along(-length / 2 + 0.2, length / 2 - 0.2, 0.3).entries()) {
        const idx = i + tier * 3 + seed * 5 + (side > 0 ? 1 : 0);
        const h = 0.18 + (idx % 3) * 0.055;
        const w = 0.17 + (idx % 2) * 0.05;
        m.box(x + t, y, z + side * 0.17, w, h, 0.2, colors[idx % colors.length]!);
      }
    }
  });
  // Top shelf cap rail.
  m.box(x, 1.44, z, length, 0.05, 0.22, WHITE);
}

function produceDisplay(m: MeshSink, x: number, z: number, length: number): void {
  // Wooden produce island with dark green crate liner and colorful fruit/vegetable mounds.
  m.box(x, FLOOR, z, length, 0.66, 0.74, "#b58652");
  m.box(x, 0.8, z, length - 0.08, 0.08, 0.66, "#3a5c3a");
  const crates = along(x - length / 2 + 0.28, x + length / 2 - 0.28, 0.36);
  crates.forEach((px, i) => {
    m.crown(px, 0.88, z - 0.12, 0.14, 0.18, PRODUCE[i % PRODUCE.length]!);
    m.crown(px, 0.88, z + 0.14, 0.14, 0.18, PRODUCE[(i + 2) % PRODUCE.length]!);
  });
}

function promoDisplay(m: MeshSink, x: number, z: number, length: number): void {
  // Red-and-yellow DIA promotional stack island (offers / bakery / multipacks).
  m.box(x, FLOOR, z, length, 0.56, 0.68, DIA_RED);
  m.box(x, 0.7, z, length + 0.04, 0.06, 0.72, WHITE);
  m.box(x, 0.58, z + 0.35, length - 0.12, 0.14, 0.03, PRICE_YELLOW);
  for (const [i, px] of along(x - length / 2 + 0.24, x + length / 2 - 0.24, 0.3).entries()) {
    m.box(px, 0.76, z, 0.22, 0.24 + (i % 2) * 0.06, 0.44, CATEGORIES[2]![i % 5]!);
  }
}
