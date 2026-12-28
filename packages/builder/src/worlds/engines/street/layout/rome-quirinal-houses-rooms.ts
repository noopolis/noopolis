// Cutaway interiors of six excavated AD 320 town houses of the Quirinal and the Via Lata (pure CitySolids). They share
// the drawn plan (street range, garden court, great hall), and each house has its own hall, gods, trade and finds.
import type { FloorFixtures, Material, PlaceFrame } from "../../../shared/layout/index.ts";
import { stibadium } from "./rome-esquiline-b-interiors.ts";
import { couch, god, roundTable } from "./rome-esquiline-b-sessorium-rooms.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";
import { wallWithDoors } from "./rome-quirinal-baths-rooms.ts";
import type { QuirinalDomus } from "./rome-quirinal-houses.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const EACH = [-1, 1] as const;

interface House { wall: "stucco" | "plaster" | "brick"; hall: "marble" | "giallo" | "floor"; panels: readonly [string, string]; lares: readonly [string, string]; hallName: string; owner: string }
const HOUSES: Readonly<Record<QuirinalDomus, House>> = {
  valentini: { wall: "stucco", hall: "marble", panels: ["#943a2e", "#d8b266"], lares: ["Lar", "Genius of the prefect"], hallName: "Hall floored in coloured marble", owner: "City prefect's audience" },
  betitii: { wall: "plaster", hall: "giallo", panels: ["#7fa3ad", "#943a2e"], lares: ["Lar", "Minerva"], hallName: "Apsed hall with a bronze water organ", owner: "Seat of Betitius Perpetuus" },
  lucinae: { wall: "brick", hall: "floor", panels: ["#c9b58a", "#d7cbb7"], lares: ["Good Shepherd lamp", "Orant"], hallName: "Prayer hall in the house of Lucina", owner: "Seat of the presbyter" },
  fulvii: { wall: "stucco", hall: "marble", panels: ["#d8b266", "#4f7340"], lares: ["Lar", "Mars"], hallName: "Hall of the ancestors", owner: "Seat of Fulvius Maximus" },
  nummiorum: { wall: "stucco", hall: "giallo", panels: ["#943a2e", "#5a624f"], lares: ["Lar", "Fortuna"], hallName: "Feast hall of the Nummii", owner: "Seat of Nummius Tuscus" },
  vectii: { wall: "plaster", hall: "floor", panels: ["#943a2e", "#c9b58a"], lares: ["Lar", "Mercury"], hallName: "Counting room of the estate", owner: "Seat of Valerius Vegetus" },
};

/** What stands only in this house, in its hall and its garden (u0 is the hall's inner wall). */
function finds(s: Scene, kind: QuirinalDomus, u0: number, U: number, V: number, mid: number): void {
  const { p } = s, u = (u0 + U) / 2;
  if (kind === "valentini") {
    for (const v of ROW(5, -V + 3, V - 3)) for (const k of ROW(3, u0 + 1.6, U - 1.8)) s.slab(k - 0.7, k + 0.7, v - 0.7, v + 0.7, 0.06, (Math.round(v) + Math.round(k)) % 2 ? p.porphyry : p.giallo, 0.03);
    s.box(u, V - 1.6, 0, 1.8, 0.8, 0.76, p.wood); s.box(u, V - 1.6, 0.76, 0.6, 0.4, 0.06, p.lime); s.label("Letters to the city prefect", u, V - 1.6, 2);
  } else if (kind === "betitii") {
    s.box(u0 + 2.4, V - 2.4, 0, 1.8, 1, 0.9, p.wood); for (const k of ROW(9, -0.8, 0.8)) s.box(u0 + 2.4 + k, V - 2.2, 0.9, 0.12, 0.12, 0.7 + (k + 0.8) * 0.5, p.bronze); s.label("Water organ", u0 + 2.4, V - 2.4, 2.8);
    s.box(u0 + 2.4, -V + 2, 0, 1.4, 0.7, 0.5, p.bronze); s.label("Bronze tablets from the towns he served", u0 + 2.4, -V + 2, 2);
  } else if (kind === "lucinae") {
    s.box(U - 3, 0, 0, 1.2, 1, 0.95, p.wood); s.box(U - 3, 0, 0.95, 0.4, 0.4, 0.2, p.gilt); s.label("Wooden table for the bread and the cup", U - 3, 0, 2.2);
    for (const v of EACH) for (const k of ROW(1, u0 + 2.1, u0 + 2.1)) s.bench(k, v * (V * 0.42), 0.5, V * 0.6, 0.46); s.box(mid, 0, 0.6, 0.3, 0.3, 0.5, p.gilt); s.label("Basin for baptism", mid, 0, 1.8);
  } else if (kind === "fulvii") {
    for (const [i, v] of ROW(6, -V + 2, V - 2).entries()) { s.box(U - 1.4, v, 0, 0.7, 1, 2, p.wood); s.box(U - 1.8, v, 1.2, 0.2, 0.5, 0.6, i % 2 ? p.marble : p.stucco); } s.label("Wax masks of the ancestors", U - 1.6, V - 3, 3);
    s.rack(u0 + 2.4, V - 1.2, 3); s.box(u0 + 2.4, -V + 1.4, 0, 2.2, 0.8, 0.8, p.marble); s.box(u0 + 2.4, -V + 1.4, 0.8, 0.4, 0.4, 0.5, p.gilt); s.label("Silver on the show table", u0 + 2.4, -V + 1.4, 2.2);
  } else if (kind === "nummiorum") {
    for (const v of EACH) { stibadium(s, u, v * (V * 0.6), Math.min(2, V * 0.18), 180); s.brazier(u0 + 1.2, v * (V * 0.34), 1.5); } s.label("Two couches for eighteen guests", u, V * 0.6, 2.2);
    s.box(U - 1.4, 0, 0, 0.8, 3, 0.95, p.marble); for (const k of [-1, 0, 1]) s.box(U - 1.4, k * 0.8, 0.95, 0.34, 0.34, 0.34, p.gilt);
  } else {
    s.box(u, V * 0.5, 0, 2.6, 1.1, 0.78, p.wood); for (const k of [-0.8, 0, 0.8]) s.box(u + k, V * 0.5, 0.78, 0.4, 0.3, 0.1, p.gilt); s.bench(u, V * 0.5 + 1.2, 2.2, 0.4); s.box(U - 1.4, V - 1.6, 0, 1.2, 0.9, 1, p.iron); s.label("Money chest of the estate", U - 1.4, V - 1.6, 2); s.rack(u, -V + 1.2, 4); s.label("Accounts of the olive farms in Baetica", u, -V + 1.2, 3);
  }
}

/** Where the people of a house stand in its garden (m from the middle): nothing grows there. */
const STANDS: Partial<Record<QuirinalDomus, readonly (readonly [u: number, v: number])[]>> = {
  valentini: [[-6.7, -5]], betitii: [[-8.9, -6.4], [-7.9, -6.4]], fulvii: [[-11.3, -13.5], [-10.3, -13.5]], nummiorum: [[-7.1, -4.4], [-6.1, -4.4]],
};
/** The garden of a house: gravel walks that cross at the fountain, four beds behind low box, laurels and roses in them. */
function gardenCourt(s: Scene, u0: number, u1: number, w: number, stands: readonly (readonly [number, number])[] = []): void {
  const { p } = s, mid = (u0 + u1) / 2, walk = 1.1, bed = (u1 - u0) / 2 - walk - 0.5, deep = w - walk - 0.9;
  s.slab(u0, u1, -w, w, 0.04, p.coccio, 0.03);
  if (bed < 0.9 || deep < 0.9) return;
  for (const a of EACH) for (const b of EACH) {
    const cu = mid + a * (walk + 0.9 + (bed - 0.4) / 2), cv = b * (walk + 0.5 + deep / 2), half = (bed - 0.4) / 2, h = deep / 2;
    s.box(cu, cv, 0.02, half * 2, h * 2, 0.06, "#6b5138");
    for (const e of EACH) { s.box(cu, cv + e * h, 0.05, half * 2 + 0.3, 0.3, 0.38, "#4f7340"); s.box(cu + e * half, cv, 0.05, 0.3, h * 2, 0.38, "#4f7340"); }
    // Rows of roses, violets and acanthus, a clipped laurel in the middle of the bed.
    ROW(Math.max(2, Math.floor(half * 2 / 0.75)), cu - half + 0.5, cu + half - 0.5).forEach((u, i) => ROW(Math.max(2, Math.floor(h * 2 / 0.75)), cv - h + 0.5, cv + h - 0.5).forEach((v, j) => {
      if (Math.hypot(u - cu, v - cv) < 0.6 || stands.some(([x, z]) => Math.hypot(u - x, v - z) < 0.75)) return;
      const tall = 0.2 + ((i * 7 + j * 5) % 4) * 0.07;
      s.box(u, v, 0.14, 0.34, 0.34, tall, (i + j) % 3 ? "#5f8248" : "#6f9254", (i * 3 + j) * 0.6); s.box(u, v, 0.14 + tall, 0.2, 0.2, 0.09, ["#b8404a", "#8d6fa8", "#e6d9c0"][(i * 2 + j + (a > 0 ? 1 : 0)) % 3]!, i + j);
    }));
    if (stands.some(([x, z]) => Math.hypot(cu - x, cv - z) < 1.1)) continue;
    s.box(cu, cv, 0.1, 0.13, 0.13, 1.2, p.wood); s.box(cu, cv, 1.1, 0.95, 0.95, 0.5, "#4a6b3a", 0.4); s.box(cu, cv, 1.55, 0.8, 0.8, 0.45, "#557a43", 1.1); s.box(cu, cv, 1.95, 0.5, 0.5, 0.35, "#5f8748", 0.2);
  }
  for (const b of EACH) s.bench(mid, b * (w - 0.45), 1.8, 0.45);
}

/** The plan of each house: vestibule, two shops or rooms on the street, side rooms, court with fountain, hall. */
export const quirinalDomusFixtures = (kind: QuirinalDomus) => (frame: PlaceFrame): FloorFixtures[] => {
  const s = openScene(frame, "east"), { p } = s, h = HOUSES[kind], U = s.halfU, V = s.halfV, wall = p[h.wall];
  const x0 = -U + Math.min(8, U * 0.42), x1 = U - Math.min(9, U * 0.46), side = Math.min(5, V * 0.34), cv = V - side, mid = (x0 + x1) / 2, shops = kind === "lucinae" || kind === "vectii" ? 2 : kind === "valentini" || kind === "fulvii" ? 1 : 0;
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.floor, 0.04); s.slab(x1, U - 0.5, -V + 0.6, V - 0.6, 0.03, p[h.hall], 0.03);
  const each = (V - 2.6) / Math.max(1, shops), gaps = shops ? EACH.flatMap((k) => Array.from({ length: shops }, (_, i): [number, number] => [k * (2.6 + (i + 0.5) * each), Math.min(2.4, each * 0.6)])) : [];
  wallWithDoors(s, "v", -U + 0.4, -V + 0.4, V - 0.4, [[0, 1.9], ...gaps], 0.6, 3.4, wall); wallWithDoors(s, "v", U - 0.4, -V + 0.4, V - 0.4, [], 0.6, 3.4, wall);
  for (const e of EACH) {
    wallWithDoors(s, "u", e * (V - 0.4), -U + 0.4, U - 0.4, [], 0.6, 3.4, wall); wallWithDoors(s, "u", e * 1.9, -U + 0.4, x0, [[x0 - 1.4, 1.2]], 0.35, 3.1, wall);
    if (x1 - x0 > 5) wallWithDoors(s, "u", e * cv, x0, x1, [[mid, 1.6]], 0.35, 3, wall);
  }
  wallWithDoors(s, "v", x0, -V + 0.4, V - 0.4, [[0, 2.4]], 0.4, 3.2, wall); wallWithDoors(s, "v", x1, -V + 0.4, V - 0.4, [[0, 3.2]], 0.4, 3.4, wall);
  // Painted panels on a dark socle round the hall and the street rooms.
  const panel = (u: number, v: number, along: boolean, c: Material): void => { s.box(u, v, 0.05, along ? 1.7 : 0.08, along ? 0.08 : 1.7, 0.6, p.granite); s.box(u, v, 0.7, along ? 1.5 : 0.1, along ? 0.1 : 1.5, 1.9, c); };
  for (const e of EACH) { ROW(Math.max(2, Math.floor((U - x1) / 2)), x1 + 1.2, U - 1.4).forEach((u, i) => panel(u, e * (V - 0.75), true, h.panels[i % 2]!)); ROW(Math.max(2, Math.floor(V / 2.2)), 2.6, V - 1.6).forEach((v, i) => panel(U - 0.75, e * v, false, h.panels[i % 2]!)); }
  // The hall: the owner's seat before the back wall and what only this house has.
  if (kind !== "lucinae" && kind !== "nummiorum") { s.box(U - 1.8, 0, 0.05, 1.8, 2.6, 0.24, p.marble); s.box(U - 1.8, 0, 0.29, 0.9, 1, 0.5, p.wood); s.box(U - 1.4, 0, 0.79, 0.14, 1, 0.8, p.wood); s.box(U - 1.8, 0, 0.79, 0.8, 0.9, 0.1, p.cloth); }
  s.label(h.owner, U - 1.8, 0, 2.6); s.label(h.hallName, x1 + 2, 0, 3.4); finds(s, kind, x1, U, V, mid);
  // Garden court.
  if (x1 - x0 > 5) {
    gardenCourt(s, x0 + 0.3, x1 - 0.3, cv - 1.9, STANDS[kind]); const n = Math.max(3, Math.round((x1 - x0) / 3) + 1);
    for (const e of EACH) { for (const u of ROW(n, x0 + 0.7, x1 - 0.7)) s.column(u, e * (cv - 1.6), 0.04, 0.2, 3, kind === "fulvii" ? "ionic" : "corinthian", p.marble, p.trav); }
    s.pool(mid - 1.5, mid + 1.5, -1, 1, p.marble, p.water, 0.4); s.label("Garden court", mid, 0, 1.6);
    // Side rooms: kitchen and store on one side, bedroom and study on the other.
    const k = cv + side / 2;
    s.box(x0 + 1.8, V - 1.2, 0, 2.6, 0.8, 0.9, p.brick); s.box(x0 + 1.4, V - 1.2, 0.9, 0.5, 0.4, 0.12, p.flame); for (const u of ROW(3, x1 - 2.4, x1 - 0.9)) s.jar(u, V - 1.2, 0.26, 0.9); s.label("Kitchen", x0 + 1.8, V - 1.4, 2);
    couch(s, x0 + 1.7, -k); s.box(x1 - 1.4, -V + 1.1, 0, 1.6, 0.5, 1.9, p.wood); s.box(x1 - 1.6, -V + 2.5, 0, 1.2, 0.6, 0.76, p.wood); s.label("Bedroom", x0 + 1.7, -k, 2); s.label("Study with book rolls", x1 - 1.4, -V + 1.1, 2.6);
  }
  // Street rooms: shops with a counter, or a porter and a waiting room.
  for (const e of EACH) {
    const v = e * (V * 0.5 + 1);
    if (shops) { s.counter(-U + 2.6, v, Math.min(3, V * 0.4), Math.PI / 2); s.rack(x0 - 0.9, v, Math.min(3.4, V * 0.5), Math.PI / 2); s.label(e > 0 ? "Oil and wine shop" : "Bread and lamps shop", -U + 2.6, v, 2.2); }
    else { s.bench(-U + 2, v, 3, 0.5, 0.46, Math.PI / 2); roundTable(s, x0 - 1.6, v); s.label(e > 0 ? "Waiting clients" : "Porter's lodge", -U + 2, v, 2); }
    s.brazier(x0 - 0.9, e * (V - 1.4), 1.2); s.brazier(x1 + 0.9, e * 2.4, 1.4);
  }
  // The household shrine in the vestibule.
  h.lares.forEach((name, i) => { s.statue(x0 - 0.8, i ? 1.35 : -1.35, { heightM: 0.75, pose: i ? "draped" : "standing", attribute: "patera", body: p.bronze, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, yawDeg: 180 }); s.label(name, x0 - 0.8, i ? 1.35 : -1.35, 2.2); });
  if (kind === "nummiorum" || kind === "fulvii") god(s, kind === "fulvii" ? "Hercules" : "Bacchus", mid, kind === "fulvii" ? -2.4 : 2.4, 1.6, kind === "fulvii" ? 90 : -90, { pose: "athlete" });
  return s.faces();
};
