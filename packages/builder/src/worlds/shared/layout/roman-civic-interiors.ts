// Classical Roman interiors for civic, commercial, religious, bath and workplace rooms on real footprints.
// Pure layout geometry (zero three.js, zero city names, zero modern office desks, monitors or appliances).
import type { MeshSink } from "./city-solids.ts";
import { along } from "./hall-interiors.ts";
import type { InteriorPlace, InteriorSeat, PlanRoom } from "./interior-types.ts";
import { FLOOR, type Area, type PlanFurnished } from "./plan-furnish-home.ts";
import { romanWorkstation } from "./roman-interiors.ts";

const MARBLE = "#eae2d2", STONE = "#d4c7b0", TRIM = "#dfd5c0", WOOD = "#8e5f40", TIMBER = "#6b4832";
const TERRACOTTA = "#b8714e", GOLD = "#d2a246", WATER_COOL = "#689a98", WATER_WARM = "#7ba698", WATER_HOT = "#8fa899";
const SAND = "#d8c298", LINEN = "#ece0be", CRIMSON = "#96463b";

export interface RomanDeskGrid {
  xs: number[];
  rows: number[];
  aisles: number[];
}

function amphora(m: MeshSink, x: number, z: number, scale = 1): void {
  m.box(x, FLOOR, z, 0.24 * scale, 0.22 * scale, 0.24 * scale, TERRACOTTA);
  m.box(x, FLOOR + 0.22 * scale, z, 0.34 * scale, 0.32 * scale, 0.34 * scale, TERRACOTTA);
  m.box(x, FLOOR + 0.54 * scale, z, 0.16 * scale, 0.18 * scale, 0.16 * scale, TERRACOTTA);
}

function brazier(m: MeshSink, x: number, z: number): void {
  m.box(x, FLOOR, z, 0.38, 0.58, 0.38, "#6a5948");
  m.box(x, FLOOR + 0.58, z, 0.52, 0.16, 0.52, "#7d6954");
  m.oval(x, FLOOR + 0.75, z, 0.2, 0.2, "#d87a44", 10);
}

function column(m: MeshSink, x: number, z: number, height = 2.1): void {
  m.box(x, FLOOR, z, 0.44, 0.16, 0.44, STONE);
  m.box(x, FLOOR + 0.16, z, 0.3, height, 0.3, MARBLE);
  m.box(x, FLOOR + 0.16 + height, z, 0.44, 0.14, 0.44, TRIM);
}

function romanBathRoom({ m, w, d, back, front }: Area, name: string): void {
  const key = name.toLowerCase();
  const water = key.includes("caldarium") ? WATER_HOT : key.includes("tepidarium") ? WATER_WARM : WATER_COOL;
  m.ground(0, 0, Math.max(0.6, w - 0.16), Math.max(0.6, d - 0.16), FLOOR + 0.008, MARBLE);
  const deep = Math.max(1.2, front - back);
  const pw = Math.max(1.1, Math.min(w - 1.4, 5.2)), pd = Math.max(1.0, Math.min(deep - 1.1, 3.6));
  const cz = back + deep * 0.5;
  m.box(0, FLOOR, cz, pw, 0.26, pd, MARBLE);
  m.ground(0, cz, Math.max(0.5, pw - 0.38), Math.max(0.5, pd - 0.38), FLOOR + 0.27, water);
  if (w >= 4.2 && deep >= 3.4) {
    for (const sx of [-1, 1] as const) {
      column(m, sx * (w / 2 - 0.42), back + 0.42, 1.9);
    }
  }
  const benchLen = Math.min(w - 1.2, 2.8);
  if (benchLen >= 1.0) m.box(0, FLOOR, back + 0.36, benchLen, 0.42, 0.44, STONE);
  amphora(m, -w / 2 + 0.45, front - 0.35, 0.9);
  if (key.includes("caldarium") || key.includes("tepidarium")) brazier(m, w / 2 - 0.48, back + 0.52);
}

function romanPalaestra({ m, w, back, front }: Area): void {
  const deep = Math.max(1.4, front - back), cz = back + deep * 0.5;
  m.ground(0, cz, Math.max(0.8, w - 0.6), Math.max(0.8, deep - 0.4), FLOOR + 0.01, SAND);
  for (const x of along(-w / 2 + 0.6, w / 2 - 0.6, 2.6)) column(m, x, back + 0.38, 1.9);
  if (w >= 3.2) m.box(0, FLOOR, front - 0.35, Math.min(2.4, w - 1.4), 0.42, 0.42, STONE);
  amphora(m, -w / 2 + 0.48, back + 0.85, 1.05);
  amphora(m, w / 2 - 0.48, back + 0.85, 0.9);
}

function romanThermopolium({ m, w, back, front }: Area): void {
  const run = Math.max(1.2, Math.min(w - 0.9, 3.4));
  const z = back + 0.68;
  m.box(0, FLOOR, z, run, 0.78, 0.68, STONE);
  m.box(0, FLOOR + 0.78, z, run + 0.08, 0.08, 0.74, MARBLE);
  const pots = Math.max(2, Math.min(4, Math.floor(run / 0.78)));
  for (let i = 0; i < pots; i++) {
    const px = -run * 0.34 + (pots > 1 ? (run * 0.68 * i) / (pots - 1) : 0);
    m.oval(px, FLOOR + 0.87, z, 0.18, 0.18, TERRACOTTA, 10);
    m.oval(px, FLOOR + 0.88, z, 0.13, 0.13, "#6d452d", 10);
  }
  if (front - z > 1.3) {
    for (const x of along(-run * 0.38, run * 0.38, 0.95)) {
      m.box(x, FLOOR, z + 0.92, 0.42, 0.44, 0.42, WOOD);
    }
  }
  amphora(m, -w / 2 + 0.4, front - 0.35, 1.0);
  amphora(m, w / 2 - 0.4, back + 0.4, 0.95);
}

function romanArchive({ m, w, back, front }: Area): void {
  const xs = along(-w / 2 + 0.95, w / 2 - 0.95, 1.85);
  for (const x of xs.length ? xs : [0]) {
    m.box(x, FLOOR, back + 0.34, 1.45, 1.48, 0.46, TIMBER);
    for (const y of [0.36, 0.76, 1.14]) {
      m.box(x, FLOOR + y, back + 0.38, 1.28, 0.18, 0.34, LINEN);
    }
  }
  if (front - back >= 2.4) {
    const tz = Math.min(back + 1.85, front - 0.55);
    m.box(0, FLOOR, tz, Math.min(1.7, w - 1.1), 0.72, 0.76, WOOD);
    m.box(-0.28, FLOOR + 0.72, tz, 0.42, 0.08, 0.24, LINEN);
    m.box(0.32, FLOOR + 0.72, tz, 0.34, 0.05, 0.38, "#c2925c");
  }
}

function romanTaberna({ m, w, back, front }: Area, isStore: boolean): void {
  if (isStore) {
    for (const z of along(back + 0.48, front - 0.6, 1.45)) {
      for (const x of along(-w / 2 + 0.65, w / 2 - 0.65, 1.25)) {
        amphora(m, x, z, 1.0);
      }
    }
    if (w >= 2.2) m.box(w / 2 - 0.55, FLOOR, front - 0.42, 0.78, 0.52, 0.54, WOOD);
    return;
  }
  const run = Math.max(1.1, Math.min(w - 1.0, 3.0)), z = back + 0.72;
  m.box(0, FLOOR, z, run, 0.76, 0.64, WOOD);
  m.box(0, FLOOR + 0.76, z, run + 0.08, 0.08, 0.7, TRIM);
  m.box(-run * 0.24, FLOOR + 0.84, z, 0.58, 0.14, 0.44, CRIMSON);
  m.box(run * 0.22, FLOOR + 0.84, z, 0.48, 0.12, 0.4, "#d8b46c");
  amphora(m, -w / 2 + 0.42, front - 0.38, 1.0);
  amphora(m, w / 2 - 0.42, front - 0.38, 0.85);
}

function romanTribunal({ m, w, back, front }: Area): void {
  const daisW = Math.max(1.4, Math.min(w - 1.0, 4.4));
  m.box(0, FLOOR, back + 0.52, daisW, 0.42, 0.86, MARBLE);
  m.box(0, FLOOR + 0.42, back + 0.52, 0.64, 0.48, 0.56, WOOD);
  if (w >= 3.6) {
    column(m, -daisW / 2 - 0.25, back + 0.52, 2.0);
    column(m, daisW / 2 + 0.25, back + 0.52, 2.0);
  }
  brazier(m, -Math.min(w / 2 - 0.5, 1.4), back + 1.45);
  for (const bz of along(back + 2.1, front - 0.45, 1.45)) {
    const bw = Math.max(0.8, Math.min(2.1, w / 2 - 0.85));
    for (const side of [-1, 1] as const) {
      m.box(side * (0.45 + bw / 2), FLOOR, bz, bw, 0.42, 0.44, WOOD);
    }
  }
}

function romanSanctuary({ m, w, back, front }: Area): void {
  m.box(0, FLOOR, back + 0.62, Math.min(1.8, w - 0.9), 0.68, 0.82, MARBLE);
  m.box(0, FLOOR + 0.68, back + 0.62, 0.56, 1.32, 0.56, GOLD);
  const altZ = Math.min(back + 1.9, front - 0.45);
  m.box(0, FLOOR, altZ, 0.86, 0.72, 0.72, STONE);
  m.box(0, FLOOR + 0.72, altZ, 0.98, 0.1, 0.84, MARBLE);
  brazier(m, 0, altZ);
  if (w >= 3.4) {
    for (const side of [-1, 1] as const) {
      column(m, side * (w / 2 - 0.45), back + 0.55, 2.0);
      amphora(m, side * (w / 2 - 0.5), front - 0.42, 0.95);
    }
  }
}

function romanReception({ m, w, back, front }: Area): void {
  const z = back + 0.85;
  m.box(0, FLOOR, z, Math.min(2.4, w - 1.0), 0.78, 0.62, STONE);
  m.box(0, FLOOR + 0.78, z, Math.min(2.5, w - 0.9), 0.08, 0.68, MARBLE);
  brazier(m, -Math.min(w / 2 - 0.48, 1.5), z);
  amphora(m, Math.min(w / 2 - 0.48, 1.5), z, 1.0);
  if (front - z > 1.5 && w >= 3.0) {
    for (const side of [-1, 1] as const) {
      m.box(side * (w / 2 - 0.42), FLOOR, (z + front) / 2, 0.46, 0.42, Math.min(1.8, front - z - 0.6), STONE);
    }
  }
}

function romanBreakroom({ m, w, back, front }: Area): void {
  const deep = Math.max(1.4, front - back), cz = back + deep * 0.5;
  m.box(0, FLOOR, cz, 0.95, 0.48, 0.82, TRIM);
  m.box(0, FLOOR + 0.48, cz, 1.02, 0.08, 0.88, MARBLE);
  if (w >= 3.0) {
    for (const side of [-1, 1] as const) {
      m.box(side * 1.08, FLOOR, cz, 0.56, 0.36, Math.min(1.5, deep - 0.6), WOOD);
      m.box(side * 1.08, FLOOR + 0.36, cz, 0.5, 0.12, Math.min(1.42, deep - 0.68), CRIMSON);
    }
  }
  brazier(m, -w / 2 + 0.45, back + 0.45);
  amphora(m, w / 2 - 0.45, back + 0.45, 0.95);
}

function romanWorkshopRoom({ m, w, back, front }: Area, name: string): void {
  const key = name.toLowerCase();
  const deep = Math.max(1.6, front - back), cz = back + deep * 0.5;
  if (key.includes("marble") || key.includes("crane") || key.includes("marmor") || key.includes("quay") || key.includes("porphyry")) {
    // Stonecutters' trestle, rough porphyry/giallo/marble blocks and chisels (zero modern desks).
    const blocks = ["#ebe3d4", "#d8b266", "#743640", "#827f78"] as const;
    const xs = along(-w / 2 + 1.1, w / 2 - 1.1, 2.2).slice(0, 3);
    xs.forEach((x, i) => {
      m.box(x, FLOOR, cz, 1.1, 0.72 + (i % 2) * 0.18, 0.85, blocks[i % blocks.length]!);
      m.box(x, FLOOR + 0.72 + (i % 2) * 0.18, cz + 0.25, 0.34, 0.08, 0.12, TIMBER);
    });
    if (w >= 3.0) m.box(-w / 2 + 0.65, FLOOR, back + 0.45, 0.9, 0.76, 0.52, WOOD);
    return;
  }
  if (key.includes("fullon") || key.includes("rins") || key.includes("tread") || key.includes("press")) {
    // Stepped terracotta rinsing tubs and wooden wool drying frame.
    for (const x of along(-w / 2 + 0.9, w / 2 - 0.9, 1.6).slice(0, 3)) {
      m.box(x, FLOOR, cz, 1.05, 0.56, 0.98, TERRACOTTA);
      m.ground(x, cz, 0.78, 0.72, FLOOR + 0.57, WATER_COOL);
    }
    if (w >= 2.6) m.box(0, FLOOR, back + 0.35, Math.min(2.2, w - 1.0), 1.25, 0.18, LINEN);
    return;
  }
  if (key.includes("stable") || key.includes("chariot") || key.includes("green") || key.includes("red")) {
    // Stone horse trough and timber stall divider.
    m.box(0, FLOOR, back + 0.48, Math.min(2.2, w - 1.0), 0.65, 0.58, STONE);
    m.ground(0, back + 0.48, Math.min(1.8, w - 1.4), 0.36, FLOOR + 0.66, WATER_COOL);
    amphora(m, w / 2 - 0.45, front - 0.4, 0.95);
    return;
  }
  // General Roman artisan workshop: single timber craft bench, amphorae and stone tool chest.
  m.box(0, FLOOR, back + 0.65, Math.min(2.2, w - 1.0), 0.78, 0.72, WOOD);
  amphora(m, -w / 2 + 0.45, front - 0.4, 0.95);
  amphora(m, w / 2 - 0.45, front - 0.4, 0.85);
}

function romanDesks(area: Area, place: InteriorPlace, room: PlanRoom, grid: RomanDeskGrid): InteriorSeat[] {
  const { m, w, back } = area;
  const { xs, rows } = grid;
  const use = place.use || "archive";
  const seats: InteriorSeat[] = [];
  // Only draw workstations for assigned people plus at most 2 spare stations (never pack a hall with rows of desks).
  const maxStations = Math.max(room.people.length, Math.min(2, xs.length * rows.length));
  let k = 0;
  for (const z of rows) {
    if (k >= maxStations) break;
    xs.forEach((x, j) => {
      if (k >= maxStations) return;
      const p = room.people[k++];
      if (!p) {
        romanWorkstation(m, x, z, use);
        return;
      }
      m.tag(p.id);
      const pose = romanWorkstation(m, x, z, use, p.role);
      m.tag(place.id);
      seats.push({ p, x, z: z - 0.74, at: [x, 0, z - 0.74], aisleX: grid.aisles[j]!, ...pose });
    });
  }
  if (w >= 3.2) amphora(m, w / 2 - 0.42, back + 0.42, 0.9);
  return seats;
}

/** Furnishes any non-home room in a classical Roman city with authentic period furnishings (zero modern desks/monitors). */
export function furnishRomanPlanRoom(
  area: Area,
  place: InteriorPlace,
  room: PlanRoom,
  grid: RomanDeskGrid,
): PlanFurnished {
  const name = room.name ?? "";
  const key = name.toLowerCase();
  const seats: InteriorSeat[] = [];
  if (key.includes("rotunda of all gods") || key.includes("treadwheel crane quay") || key.includes("marmorarii carving shed")) {
    // Bespoke cutaway landmark fixtures own the floor; seat assigned attendants quietly without spawning desks or pews.
    room.people.forEach((p, i) => {
      const sx = (i - (room.people.length - 1) / 2) * 0.9;
      seats.push({ p, x: sx, z: 0, at: [sx, 0, 0], aisleX: sx, station: name });
    });
    return { label: room.name, seats, beds: [] };
  }
  if (room.type === "bath" || /caldarium|tepidarium|frigidarium|natatio|balneum/.test(key)) {
    romanBathRoom(area, name);
  } else if (key.includes("palaestra")) {
    romanPalaestra(area);
  } else if (room.type === "chapel" || key.includes("cella") || key.includes("sanctuary")) {
    romanSanctuary(area);
    room.people.forEach((p, i) => {
      const sx = (i - (room.people.length - 1) / 2) * 0.85;
      seats.push({ p, x: sx, z: area.front - 0.4, at: [sx, 0, area.front - 0.4], aisleX: sx, station: "Sanctuary Altar" });
    });
  } else if (room.type === "works" || room.type === "workshop" || place.use === "workshop" || place.use === "textiles") {
    romanWorkshopRoom(area, name);
    room.people.forEach((p, i) => {
      const sx = (i - (room.people.length - 1) / 2) * 0.95;
      seats.push({ p, x: sx, z: area.front - 0.45, at: [sx, 0, area.front - 0.45], aisleX: sx, station: name });
    });
  } else if (room.type === "council") {
    romanTribunal(area);
    if (room.people.length) seats.push(...romanDesks(area, place, room, grid));
  } else if (room.type === "tribunal" || room.type === "meeting") {
    romanTribunal(area);
    if (room.people.length) seats.push(...romanDesks(area, place, room, grid));
  } else if (room.type === "reception" || room.type === "passage") {
    romanReception(area);
  } else if (room.type === "breakroom") {
    romanBreakroom(area);
  } else if (room.type === "archive" || /archive|bibliotheca|rolls|tablets/.test(key)) {
    romanArchive(area);
  } else if (room.type === "cafe" || /thermopolium|popina|tavern/.test(key)) {
    romanThermopolium(area);
  } else if (room.type === "storage" || room.type === "shop-floor" || room.type === "grocery" || room.type === "clinic" || room.type === "gym" || room.type === "cinema" || room.type === "ops") {
    const isStore = room.type === "storage" && !/taberna|shop|macellum|argentaria/.test(key);
    romanTaberna(area, isStore);
  } else {
    seats.push(...romanDesks(area, place, room, grid));
  }
  return { label: room.name, seats, beds: [] };
}
