// AD 79 Roman workplace, commercial, domestic-cell, bath-service, hydraulic and spectacle room furnishers.
// Pure layout geometry (zero three.js, zero interior-kit fixtures, zero modern desks or appliances).
// Excavated masonry/stone fittings are marked [excavated]; perished timber fittings are marked [reconstructed].
import type { Person } from "@noopolis/model";
import type { MeshSink } from "./city-solids.ts";
import { along } from "./hall-interiors.ts";
import type { InteriorSeat } from "./interior-types.ts";
import { FLOOR, type Area } from "./plan-furnish-home.ts";
import { FACE_BACK, FACE_DOOR, staffAt } from "./venue-kit.ts";

export const ROMAN_PALETTE = {
  marble: "#eae2d2",
  stone: "#d4c7b0",
  trim: "#dfd5c0",
  tuff: "#a89a84",
  tuffLight: "#bfb39d",
  basalt: "#666058",
  basaltLight: "#7c746a",
  brick: "#ad6244",
  brickDark: "#8f4c34",
  cocciopesto: "#c88e7c",
  wood: "#8e5f40",
  timber: "#6b4832",
  terracotta: "#b8714e",
  terracottaDark: "#6d452d",
  gold: "#d2a246",
  bronze: "#6a5948",
  bronzeTop: "#7d6954",
  ember: "#d87a44",
  waterCool: "#689a98",
  waterWarm: "#7ba698",
  waterHot: "#8fa899",
  sand: "#d8c298",
  linen: "#ece0be",
  crimson: "#96463b",
  ochre: "#d8b46c",
  lead: "#6c7378",
} as const;

const C = ROMAN_PALETTE;

export function romanAmphora(m: MeshSink, x: number, z: number, scale = 1): void {
  m.box(x, FLOOR, z, 0.24 * scale, 0.22 * scale, 0.24 * scale, C.terracotta);
  m.box(x, FLOOR + 0.22 * scale, z, 0.34 * scale, 0.32 * scale, 0.34 * scale, C.terracotta);
  m.box(x, FLOOR + 0.54 * scale, z, 0.16 * scale, 0.18 * scale, 0.16 * scale, C.terracotta);
}

export function romanBrazier(m: MeshSink, x: number, z: number): void {
  m.box(x, FLOOR, z, 0.38, 0.58, 0.38, C.bronze);
  m.box(x, FLOOR + 0.58, z, 0.52, 0.16, 0.52, C.bronzeTop);
  m.oval(x, FLOOR + 0.75, z, 0.2, 0.2, C.ember, 10);
}

export function romanColumn(m: MeshSink, x: number, z: number, height = 2.1): void {
  m.box(x, FLOOR, z, 0.44, 0.16, 0.44, C.stone);
  m.box(x, FLOOR + 0.16, z, 0.3, height, 0.3, C.marble);
  m.box(x, FLOOR + 0.16 + height, z, 0.44, 0.14, 0.44, C.trim);
}

export function seatRomanWorkers(area: Area, people: readonly Person[], spots: readonly [number, number][], heading: number, station: string): InteriorSeat[] {
  if (!people.length) return [];
  return staffAt({ x: 0, w: area.w, front: area.front }, people, spots, heading, station);
}

/** Thermopolium / caupona bar: [excavated] marble-clad masonry dolia counter + lararium, [reconstructed] stools. */
export function romanThermopolium(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  const run = Math.max(1.2, Math.min(w - 0.9, 3.6)), z = back + Math.min(1.05, deep * 0.36);
  // [excavated] Street-facing masonry counter clad in marble fragments (crustae) with painted lower dado.
  m.box(0, FLOOR, z, run, 0.24, 0.68, C.crimson);
  m.box(0, FLOOR + 0.24, z, run, 0.54, 0.68, C.stone);
  m.box(0, FLOOR + 0.78, z, run + 0.08, 0.08, 0.74, C.marble);
  const pots = Math.max(2, Math.min(5, Math.floor(run / 0.7)));
  for (let i = 0; i < pots; i++) {
    const px = -run * 0.36 + (pots > 1 ? (run * 0.72 * i) / (pots - 1) : 0);
    m.oval(px, FLOOR + 0.87, z, 0.18, 0.18, C.terracotta, 10);
    m.oval(px, FLOOR + 0.88, z, 0.13, 0.13, C.terracottaDark, 10);
  }
  // [excavated] L-return hearth/display shelf when the room is wide and deep enough.
  if (w >= 2.8 && deep >= 2.2) {
    const rx = run / 2 - 0.3, rz = z + 0.58;
    m.box(rx, FLOOR, rz, 0.6, 0.78, 0.64, C.stone);
    m.box(rx, FLOOR + 0.78, rz, 0.64, 0.08, 0.68, C.marble);
    m.oval(rx, FLOOR + 0.87, rz, 0.16, 0.16, C.ember, 8);
  }
  // [excavated] Painted rear-wall lararium aedicula niche.
  m.box(0, FLOOR + 0.9, back + 0.14, 0.62, 0.74, 0.18, C.trim);
  m.box(0, FLOOR + 1.0, back + 0.22, 0.44, 0.48, 0.06, C.crimson);
  // [reconstructed] Wooden three-legged stools in front of counter.
  if (front - z > 1.2) {
    for (const x of along(-run * 0.38, run * 0.28, 0.92)) {
      m.box(x, FLOOR, z + 0.9, 0.38, 0.44, 0.38, C.wood);
    }
  }
  romanAmphora(m, -w / 2 + 0.4, front - 0.35, 1.0);
  romanAmphora(m, w / 2 - 0.4, back + 0.4, 0.95);
  return seatRomanWorkers(area, people, [[-0.4, Math.max(back + 0.45, z - 0.65)], [0.4, Math.max(back + 0.45, z - 0.65)]], FACE_DOOR, "Thermopolium counter");
}

/** Taberna / market stall / banker counter: [reconstructed] timber counter & pegmata shelves, [excavated] amphorae. */
export function romanTaberna(
  area: Area,
  people: readonly Person[],
  variant: "shop" | "fish-meat" | "bread" | "banker" = "shop",
): InteriorSeat[] {
  const { m, w, back, front } = area;
  const run = Math.max(1.1, Math.min(w - 1.0, 3.2)), z = back + 0.95;
  if (variant === "fish-meat") {
    // [excavated] Sloping marble fish/meat counter (cetarium) with drainage trough and amphorae.
    m.box(0, FLOOR, z, run, 0.74, 0.72, C.stone);
    m.box(0, FLOOR + 0.74, z, run + 0.08, 0.1, 0.78, C.marble);
    m.box(0, FLOOR + 0.85, z + 0.18, run - 0.24, 0.03, 0.14, C.waterCool);
    romanAmphora(m, -w / 2 + 0.42, front - 0.36, 0.95);
    romanAmphora(m, w / 2 - 0.42, front - 0.36, 0.9);
    return seatRomanWorkers(area, people, [[0, back + 0.45]], FACE_DOOR, "Market counter");
  }
  if (variant === "banker") {
    // [excavated] Marble mensa banker's table with bronze-bound iron strongbox (arca).
    m.box(0, FLOOR, z, Math.min(2.2, run), 0.76, 0.68, C.stone);
    m.box(0, FLOOR + 0.76, z, Math.min(2.3, run + 0.08), 0.08, 0.74, C.marble);
    m.box(-0.32, FLOOR + 0.84, z, 0.34, 0.05, 0.28, C.ochre);
    m.box(Math.min(w / 2 - 0.5, 1.2), FLOOR, back + 0.42, 0.68, 0.56, 0.52, C.bronze);
    return seatRomanWorkers(area, people, [[0, back + 0.45]], FACE_DOOR, "Argentaria counter");
  }
  // [reconstructed] Timber sales counter and wall-mounted wooden pegmata shelving rack (zero kit:stock-shelves/till).
  m.box(0, FLOOR, z, run, 0.74, 0.64, C.wood);
  m.box(0, FLOOR + 0.74, z, run + 0.08, 0.08, 0.7, C.trim);
  if (variant === "bread") {
    for (const bx of along(-run * 0.35, run * 0.35, 0.52)) {
      m.oval(bx, FLOOR + 0.84, z, 0.16, 0.16, C.brick, 10);
    }
  } else {
    m.box(-run * 0.24, FLOOR + 0.82, z, 0.56, 0.14, 0.42, C.crimson);
    m.box(run * 0.22, FLOOR + 0.82, z, 0.46, 0.12, 0.38, C.ochre);
  }
  // [reconstructed] Wall-mounted timber pegmata shelf against back wall holding jars and cloth bolts.
  const shelfW = Math.min(w - 0.8, 2.8);
  m.box(0, FLOOR + 0.95, back + 0.2, shelfW, 0.06, 0.32, C.timber);
  m.box(0, FLOOR + 1.38, back + 0.2, shelfW, 0.06, 0.32, C.timber);
  for (const sx of along(-shelfW / 2 + 0.32, shelfW / 2 - 0.32, 0.58)) {
    m.box(sx, FLOOR + 1.01, back + 0.2, 0.26, 0.26, 0.24, C.terracotta);
    m.box(sx, FLOOR + 1.44, back + 0.2, 0.34, 0.18, 0.24, C.linen);
  }
  romanAmphora(m, -w / 2 + 0.42, front - 0.38, 1.0);
  romanAmphora(m, w / 2 - 0.42, front - 0.38, 0.85);
  return seatRomanWorkers(area, people, [[0, back + 0.48]], FACE_DOOR, "Taberna counter");
}

/** Bakery / pistrinum: [excavated] domed brick oven (furnus) + Vesuvian basalt mills, [reconstructed] kneading table. */
export function romanBakery(area: Area, people: readonly Person[], ovenFocus: boolean): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  // [excavated] Domed brick wood-fired bread oven (furnus) with ash pit and mouth.
  const ovenX = ovenFocus || w < 3.4 ? 0 : w / 2 - 0.95;
  const ovenZ = back + Math.min(0.9, deep * 0.35);
  m.box(ovenX, FLOOR, ovenZ, 1.38, 0.92, 1.24, C.brick);
  m.box(ovenX, FLOOR + 0.05, ovenZ + 0.56, 0.52, 0.34, 0.18, "#46382f");
  m.box(ovenX, FLOOR + 0.62, ovenZ + 0.56, 0.48, 0.28, 0.16, "#362b24");
  m.crown(ovenX, FLOOR + 0.92, ovenZ, 0.72, 0.58, C.brickDark);
  // [excavated] Vesuvian basalt hourglass donkey mills (molae asinariae) on lava paving.
  if (!ovenFocus || w >= 3.4) {
    const millEnd = ovenX > 0 ? ovenX - 1.2 : w / 2 - 0.6;
    const millXs = along(-w / 2 + 0.68, Math.max(-w / 2 + 0.68, millEnd), 1.45).slice(0, 3);
    const mz = Math.min(front - 0.55, back + deep * 0.56);
    for (const mx of millXs) {
      m.box(mx, FLOOR, mz, 0.66, 0.48, 0.66, C.basalt);
      m.box(mx, FLOOR + 0.48, mz, 0.52, 0.24, 0.52, C.basaltLight);
      m.box(mx, FLOOR + 0.72, mz, 0.64, 0.28, 0.64, C.basalt);
      m.box(mx, FLOOR + 0.66, mz, 1.05, 0.08, 0.1, C.timber);
    }
  }
  // [reconstructed] Timber kneading table (mensa) with dough and water jar.
  if (deep >= 2.2) {
    const tx = ovenFocus ? -Math.min(w / 2 - 0.7, 0.85) : 0;
    const tz = Math.min(front - 0.42, ovenZ + 1.25);
    m.box(tx, FLOOR, tz, Math.min(1.5, w - 0.9), 0.74, 0.68, C.wood);
    m.oval(tx, FLOOR + 0.76, tz, 0.32, 0.22, C.linen, 10);
  }
  romanAmphora(m, -w / 2 + 0.4, back + 0.42, 0.95);
  return seatRomanWorkers(area, people, [[ovenX, Math.min(front - 0.35, ovenZ + 0.95)], [-0.4, Math.min(front - 0.35, back + deep * 0.7)]], FACE_BACK, "Baking loaves");
}

/** Fullonica: [excavated] waterproof cocciopesto rinsing vats & treading stalls, [reconstructed] screw cloth press. */
export function romanFullonica(area: Area, people: readonly Person[], frontPress: boolean): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  if (frontPress) {
    // [reconstructed] Vertical wooden screw cloth press (pressorium) and folded woollen tunics.
    const px = -Math.min(w / 4, 0.6), pz = back + 0.75;
    for (const dx of [-0.42, 0.42]) m.box(px + dx, FLOOR, pz, 0.12, 1.55, 0.14, C.timber);
    m.box(px, FLOOR + 1.48, pz, 1.0, 0.14, 0.2, C.wood);
    m.box(px, FLOOR + 0.72, pz, 0.14, 0.82, 0.14, C.timber);
    m.box(px, FLOOR, pz, 0.76, 0.56, 0.62, C.wood);
    m.box(px, FLOOR + 0.56, pz, 0.62, 0.18, 0.48, C.linen);
    const cx = Math.min(w / 4, 0.75);
    m.box(cx, FLOOR, pz, Math.min(1.3, w * 0.4), 0.74, 0.6, C.wood);
    m.box(cx, FLOOR + 0.74, pz, Math.min(1.0, w * 0.32), 0.14, 0.44, C.linen);
    romanAmphora(m, w / 2 - 0.4, front - 0.35, 0.95);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, pz + 0.85)]], FACE_BACK, "Cloth press");
  }
  // [excavated] Stepped masonry rinsing vats (lacus) lined in waterproof pink hydraulic cocciopesto.
  const vatXs = along(-w / 2 + 0.85, w / 2 - 0.85, 1.55).slice(0, 3);
  const vz = back + Math.min(1.0, deep * 0.38);
  vatXs.forEach((vx, idx) => {
    const h = 0.42 + idx * 0.08;
    m.box(vx, FLOOR, vz, 1.24, h, 1.15, C.cocciopesto);
    m.ground(vx, vz, 0.94, 0.86, FLOOR + h + 0.01, C.waterCool);
  });
  // [excavated] Low masonry treading stalls (saltus fullonicus) with sunken terracotta tubs.
  if (deep >= 2.2) {
    const sz = Math.min(front - 0.45, vz + 1.28);
    for (const sx of along(-w / 2 + 0.65, w / 2 - 0.65, 1.1).slice(0, 4)) {
      m.box(sx, FLOOR, sz, 0.84, 0.34, 0.74, C.tuff);
      m.oval(sx, FLOOR + 0.36, sz, 0.24, 0.24, C.terracotta, 10);
      m.oval(sx, FLOOR + 0.37, sz, 0.18, 0.18, C.waterWarm, 10);
    }
  }
  romanAmphora(m, -w / 2 + 0.38, front - 0.35, 0.95);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, vz + 0.95)]], FACE_BACK, "Fulling cloth");
}

/** Oil press / torcularium: [excavated] basalt olive crusher & sunken dolia, [reconstructed] timber lever beam press. */
export function romanOilPress(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  const pz = back + Math.min(0.95, deep * 0.4);
  // [excavated] Twin stone anchor piers and circular press bed + [reconstructed] timber lever beam.
  for (const sx of [-1, 1] as const) m.box(-0.55, FLOOR, pz + sx * 0.32, 0.34, 1.15, 0.28, C.stone);
  m.box(0.15, FLOOR + 0.72, pz, Math.min(2.2, w - 0.8), 0.18, 0.2, C.timber);
  m.oval(0.45, FLOOR + 0.24, pz, 0.48, 0.48, C.basalt, 12);
  // [excavated] Sunken terracotta oil-settling dolia and oil amphorae.
  const dz = Math.min(front - 0.42, pz + 1.05);
  for (const dx of along(-w / 2 + 0.55, w / 2 - 0.55, 0.9).slice(0, 3)) {
    m.oval(dx, FLOOR + 0.28, dz, 0.26, 0.26, C.terracotta, 10);
    m.oval(dx, FLOOR + 0.29, dz, 0.2, 0.2, "#9c8c42", 10);
  }
  romanAmphora(m, -w / 2 + 0.38, back + 0.4, 1.0);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, pz + 0.72)]], FACE_BACK, "Pressing olives");
}

/** Officina / craft workshop (zero steel vices, zero lathes): [reconstructed] timber benches, [excavated] forge hearth. */
export function romanOfficina(
  area: Area,
  people: readonly Person[],
  variant: "craft" | "tannery" | "armory" = "craft",
): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  if (variant === "tannery") {
    const vz = back + deep * 0.45;
    for (const vx of along(-w / 2 + 0.75, w / 2 - 0.75, 1.35).slice(0, 4)) {
      m.box(vx, FLOOR, vz, 1.05, 0.44, 1.05, C.cocciopesto);
      m.oval(vx, FLOOR + 0.45, vz, 0.36, 0.36, "#6a4c3c", 10);
    }
    romanAmphora(m, w / 2 - 0.4, front - 0.35, 0.95);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, vz + 0.85)]], FACE_BACK, "Tanning vats");
  }
  if (variant === "armory") {
    // [reconstructed] Timber weapon racks, training posts and [excavated] stone bench + brazier.
    const rw = Math.min(w - 0.9, 2.8);
    m.box(0, FLOOR, back + 0.3, rw, 1.28, 0.34, C.timber);
    for (const rx of along(-rw / 2 + 0.35, rw / 2 - 0.35, 0.6)) {
      m.oval(rx, FLOOR + 0.72, back + 0.49, 0.2, 0.24, C.crimson, 8);
    }
    m.box(0, FLOOR, Math.min(front - 0.45, back + deep * 0.65), Math.min(2.0, w - 1.0), 0.42, 0.44, C.stone);
    romanBrazier(m, w / 2 - 0.46, back + 0.5);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 1.0)]], FACE_BACK, "Armory rack");
  }
  // [excavated] Masonry brick forge/kiln hearth against back wall.
  m.box(-Math.min(w * 0.25, 0.85), FLOOR, back + 0.48, 1.15, 0.72, 0.84, C.brick);
  m.oval(-Math.min(w * 0.25, 0.85), FLOOR + 0.73, back + 0.48, 0.28, 0.24, C.ember, 10);
  // [reconstructed] Heavy timber craft workbenches (no steel vices, no lathes) and stone basin.
  const bz = Math.min(front - 0.5, back + Math.max(1.25, deep * 0.58));
  for (const bx of along(-w / 2 + 0.95, w / 2 - 0.95, 1.85).slice(0, 3)) {
    for (const side of [-1, 1] as const) m.box(bx + side * 0.5, FLOOR, bz, 0.12, 0.66, 0.58, C.timber);
    m.box(bx, FLOOR + 0.66, bz, 1.32, 0.1, 0.76, C.wood);
  }
  m.box(w / 2 - 0.55, FLOOR, back + 0.48, 0.66, 0.52, 0.58, C.stone);
  m.ground(w / 2 - 0.55, back + 0.48, 0.46, 0.38, FLOOR + 0.53, C.waterCool);
  romanAmphora(m, -w / 2 + 0.4, front - 0.36, 0.95);
  return seatRomanWorkers(area, people, [[0, Math.max(back + 0.55, bz - 0.55)]], FACE_DOOR, "Craft bench");
}

/** [reconstructed] A Roman works yard by its name: stonecutters' blocks, fullers' rinsing tubs, a stable trough or a
 *  craft bench, with its workers standing at the front. */
export function romanWorksYard(area: Area, name: string, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  const key = name.toLowerCase();
  const deep = Math.max(1.6, front - back), cz = back + deep * 0.5;
  if (/marble|crane|marmor|quay|porphyry/.test(key)) {
    // Stonecutters' trestle, rough porphyry, giallo and marble blocks and chisels.
    const blocks = ["#ebe3d4", "#d8b266", "#743640", "#827f78"] as const;
    along(-w / 2 + 1.1, w / 2 - 1.1, 2.2).slice(0, 3).forEach((x, i) => {
      m.box(x, FLOOR, cz, 1.1, 0.72 + (i % 2) * 0.18, 0.85, blocks[i % blocks.length]!);
      m.box(x, FLOOR + 0.72 + (i % 2) * 0.18, cz + 0.25, 0.34, 0.08, 0.12, C.timber);
    });
    if (w >= 3.0) m.box(-w / 2 + 0.65, FLOOR, back + 0.45, 0.9, 0.76, 0.52, C.wood);
  } else if (/fullon|rins|tread|press/.test(key)) {
    // Stepped terracotta rinsing tubs and a wooden wool drying frame.
    for (const x of along(-w / 2 + 0.9, w / 2 - 0.9, 1.6).slice(0, 3)) {
      m.box(x, FLOOR, cz, 1.05, 0.56, 0.98, C.terracotta);
      m.ground(x, cz, 0.78, 0.72, FLOOR + 0.57, C.waterCool);
    }
    if (w >= 2.6) m.box(0, FLOOR, back + 0.35, Math.min(2.2, w - 1.0), 1.25, 0.18, C.linen);
  } else if (/stable|chariot|green|red/.test(key)) {
    // Stone horse trough and timber stall divider.
    m.box(0, FLOOR, back + 0.48, Math.min(2.2, w - 1.0), 0.65, 0.58, C.stone);
    m.ground(0, back + 0.48, Math.min(1.8, w - 1.4), 0.36, FLOOR + 0.66, C.waterCool);
    romanAmphora(m, w / 2 - 0.45, front - 0.4, 0.95);
  } else {
    // A single timber craft bench and amphorae.
    m.box(0, FLOOR, back + 0.65, Math.min(2.2, w - 1.0), 0.78, 0.72, C.wood);
    romanAmphora(m, -w / 2 + 0.45, front - 0.4, 0.95);
    romanAmphora(m, w / 2 - 0.45, front - 0.4, 0.85);
  }
  return people.map((p, i) => {
    const sx = (i - (people.length - 1) / 2) * 0.95;
    return { p, x: sx, z: front - 0.45, at: [sx, 0, front - 0.45], aisleX: sx, station: name };
  });
}
