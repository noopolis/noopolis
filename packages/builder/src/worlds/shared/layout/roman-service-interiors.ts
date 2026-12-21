// AD 79 Roman domestic-cell, hospitality, bath-service, hydraulic, defense, spectacle, guild and storage furnishers.
// Pure layout geometry (zero three.js, zero interior-kit fixtures, zero modern desks or appliances).
// Excavated masonry/stone fittings are marked [excavated]; perished timber fittings are marked [reconstructed].
import type { Person } from "@noopolis/model";
import { along } from "./hall-interiors.ts";
import type { InteriorSeat } from "./interior-types.ts";
import { FLOOR, type Area } from "./plan-furnish-home.ts";
import {
  ROMAN_PALETTE as C, romanAmphora, romanBrazier, romanColumn, romanOfficina, seatRomanWorkers,
} from "./roman-workplace-interiors.ts";
import { FACE_BACK, FACE_DOOR } from "./venue-kit.ts";

/** Roman thermae bath room (frigidarium/tepidarium/caldarium): [excavated] marble pool, benches, brazier. */
export function romanBathRoom(area: Area, name: string, people: readonly Person[]): InteriorSeat[] {
  const { m, w, d, back, front } = area;
  const key = name.toLowerCase();
  const water = key.includes("caldarium") ? C.waterHot : key.includes("tepidarium") ? C.waterWarm : C.waterCool;
  m.ground(0, 0, Math.max(0.6, w - 0.16), Math.max(0.6, d - 0.16), FLOOR + 0.008, C.marble);
  const deep = Math.max(1.2, front - back);
  const pw = Math.max(1.1, Math.min(w - 1.4, 5.2)), pd = Math.max(1.0, Math.min(deep - 1.1, 3.6));
  const cz = back + deep * 0.5;
  // [excavated] Marble-lined immersion pool (alveus / frigidarium basin).
  m.box(0, FLOOR, cz, pw, 0.26, pd, C.marble);
  m.ground(0, cz, Math.max(0.5, pw - 0.38), Math.max(0.5, pd - 0.38), FLOOR + 0.27, water);
  if (w >= 4.2 && deep >= 3.4) {
    for (const sx of [-1, 1] as const) romanColumn(m, sx * (w / 2 - 0.42), back + 0.42, 1.9);
  }
  const benchLen = Math.min(w - 1.2, 2.8);
  if (benchLen >= 1.0) m.box(0, FLOOR, back + 0.36, benchLen, 0.42, 0.44, C.stone);
  romanAmphora(m, -w / 2 + 0.45, front - 0.35, 0.9);
  if (key.includes("caldarium") || key.includes("tepidarium")) romanBrazier(m, w / 2 - 0.48, back + 0.52);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.32, cz + pd / 2 + 0.35)]], FACE_DOOR, "Thermae");
}

/** Palaestra / gladiator exercise yard: [excavated] packed sand, colonnade & benches; [reconstructed] training posts. */
export function romanPalaestra(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  const deep = Math.max(1.4, front - back), cz = back + deep * 0.5;
  m.ground(0, cz, Math.max(0.8, w - 0.6), Math.max(0.8, deep - 0.4), FLOOR + 0.01, C.sand);
  for (const x of along(-w / 2 + 0.6, w / 2 - 0.6, 2.6)) romanColumn(m, x, back + 0.38, 1.9);
  if (w >= 3.2) m.box(0, FLOOR, front - 0.35, Math.min(2.4, w - 1.4), 0.42, 0.42, C.stone);
  if (w >= 2.6 && deep >= 2.2) {
    for (const px of [-Math.min(w * 0.22, 0.9), Math.min(w * 0.22, 0.9)]) {
      m.box(px, FLOOR, cz, 0.16, 1.35, 0.16, C.timber);
    }
  }
  romanAmphora(m, -w / 2 + 0.48, back + 0.85, 1.05);
  romanAmphora(m, w / 2 - 0.48, back + 0.85, 0.9);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.4, cz + 0.6)]], FACE_DOOR, "Palaestra");
}

/** Lupanar (VII.12.18-20): [excavated] masonry bed platforms with stone headrests; zero erotic art, zero desks. */
export function romanLupanar(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  // [excavated] Built-in tuff masonry bed platforms with integral raised stone headrests + [reconstructed] plain linen.
  const drawBed = (bx: number, bz: number, bw: number, bd: number): void => {
    m.box(bx, FLOOR, bz, bw, 0.46, bd, C.tuff);
    m.box(bx, FLOOR + 0.46, bz + 0.06, bw - 0.08, 0.1, bd - 0.24, C.linen);
    m.box(bx, FLOOR + 0.46, bz - bd / 2 + 0.18, bw - 0.06, 0.2, 0.28, C.tuffLight);
  };
  if (w >= 3.2) {
    const bz = back + Math.min(1.05, deep * 0.45);
    drawBed(-w / 2 + 0.62, bz, 0.95, Math.min(1.85, deep - 0.4));
    drawBed(w / 2 - 0.62, bz, 0.95, Math.min(1.85, deep - 0.4));
  } else {
    drawBed(0, back + Math.min(0.95, deep * 0.44), Math.min(1.45, w - 0.5), Math.min(1.8, deep - 0.4));
  }
  // [reconstructed] Simple wooden stool and bronze lamp stand in corridor.
  m.box(0, FLOOR, front - 0.38, 0.38, 0.42, 0.38, C.wood);
  m.box(-w / 2 + 0.32, FLOOR, back + 0.32, 0.18, 0.92, 0.18, C.bronze);
  return seatRomanWorkers(area, people, [[0, back + deep * 0.55]], FACE_DOOR, "Lupanar corridor");
}

/** Hospitium / inn: [reconstructed] timber dining tables, benches and wooden guest cot; [excavated] hearth & amphorae. */
export function romanHospitium(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  const tz = back + Math.min(1.1, deep * 0.42);
  const tw = Math.min(1.6, w - 1.1);
  m.box(0, FLOOR, tz, tw, 0.72, 0.78, C.wood);
  for (const dz of [-0.62, 0.62]) {
    if (tz + dz > back + 0.18 && tz + dz < front - 0.2) m.box(0, FLOOR, tz + dz, tw * 0.9, 0.42, 0.34, C.timber);
  }
  if (w >= 3.6) {
    // [reconstructed] Simple guest cot (lectus) in side alcove.
    const cx = w / 2 - 0.65;
    m.box(cx, FLOOR, back + 0.92, 0.9, 0.42, Math.min(1.65, deep - 0.35), C.wood);
    m.box(cx, FLOOR + 0.42, back + 0.92, 0.82, 0.12, Math.min(1.55, deep - 0.45), C.linen);
  }
  romanAmphora(m, -w / 2 + 0.4, back + 0.42, 1.0);
  romanBrazier(m, -w / 2 + 0.48, front - 0.4);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz + 0.95)]], FACE_BACK, "Hospitium hall");
}

/** Castellum Aquae: [excavated] circular waterproof cocciopesto settling basin and three bronze/lead sluice channels. */
export function romanCastellum(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back), cz = back + deep * 0.48;
  const r = Math.max(0.55, Math.min(w * 0.36, deep * 0.38, 1.8));
  m.oval(0, FLOOR + 0.38, cz, r + 0.22, r + 0.22, C.cocciopesto, 14);
  m.oval(0, FLOOR + 0.42, cz, r, r, C.waterCool, 14);
  // [excavated] Lead-sheathed dividing walls and three sluice channels feeding the city water mains.
  for (const off of [-r * 0.48, 0, r * 0.48]) {
    m.box(off, FLOOR + 0.16, cz + r * 0.72, 0.16, 0.34, Math.max(0.45, r * 0.65), C.lead);
  }
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.3, cz + r + 0.45)]], FACE_BACK, "Water sluice");
}

/** Bath service / apodyterium: [excavated] stone benches + brazier + loculi, [reconstructed] oil-flask & towel rack. */
export function romanBathService(area: Area, people: readonly Person[], apodyterium: boolean): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  // [excavated] Perimeter stone/marble bench along back wall.
  m.box(0, FLOOR, back + 0.38, Math.min(w - 0.8, 3.0), 0.44, 0.46, C.stone);
  // [reconstructed] Timber/stone shelf with oil flasks (aryballoi) and folded linen towels (or recessed loculi).
  const rw = Math.min(w - 0.9, 2.4);
  m.box(0, FLOOR + 0.96, back + 0.18, rw, 0.42, 0.28, apodyterium ? C.trim : C.wood);
  for (const rx of along(-rw / 2 + 0.3, rw / 2 - 0.3, 0.5)) {
    m.box(rx, FLOOR + 1.06, back + 0.24, 0.26, 0.18, 0.2, C.linen);
  }
  romanBrazier(m, w / 2 - 0.46, Math.min(front - 0.4, back + deep * 0.55));
  romanAmphora(m, -w / 2 + 0.42, front - 0.36, 0.92);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 0.95)]], FACE_DOOR, "Bath attendant");
}

/** Roman bedroom / cell / quarters: [reconstructed] wooden lectus cot, linen bedding, wooden arca chest; zero desks. */
export function romanCellBedroom(area: Area, people: readonly Person[], dryingLoft: boolean): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  if (dryingLoft) {
    for (const pz of along(back + 0.55, front - 0.5, 1.05).slice(0, 3)) {
      const span = Math.min(w - 0.8, 2.6);
      for (const sx of [-1, 1] as const) m.box(sx * (span / 2), FLOOR, pz, 0.1, 1.35, 0.1, C.timber);
      m.box(0, FLOOR + 1.28, pz, span + 0.12, 0.08, 0.08, C.wood);
      m.box(0, FLOOR + 0.65, pz, span * 0.72, 0.64, 0.08, C.linen);
    }
    return seatRomanWorkers(area, people, [[0, front - 0.38]], FACE_BACK, "Drying loft");
  }
  // [reconstructed] Simple Roman wooden cot (lectus) with linen mattress, bolster and woollen cover.
  const bw = Math.min(1.35, Math.max(0.82, w - 0.6)), bd = Math.min(1.9, Math.max(1.1, deep - 0.4));
  const bx = w >= 2.6 ? -w / 2 + bw / 2 + 0.32 : 0, bz = back + bd / 2 + 0.22;
  for (const dz of [-bd / 2 + 0.12, bd / 2 - 0.12]) m.box(bx, FLOOR, bz + dz, bw, 0.28, 0.12, C.timber);
  m.box(bx, FLOOR + 0.28, bz, bw + 0.06, 0.14, bd, C.wood);
  m.box(bx, FLOOR + 0.42, bz, bw - 0.04, 0.12, bd - 0.08, C.linen);
  m.box(bx, FLOOR + 0.54, bz + bd * 0.1, bw - 0.08, 0.08, bd * 0.55, C.crimson);
  if (w >= 2.6) {
    // [reconstructed] Wooden storage chest (arca) and oil lamp.
    m.box(w / 2 - 0.5, FLOOR, back + 0.46, 0.68, 0.48, 0.46, C.timber);
  }
  romanAmphora(m, w / 2 - 0.38, front - 0.36, 0.8);
  return seatRomanWorkers(area, people, [[w >= 2.6 ? bx + bw / 2 + 0.45 : 0, Math.min(front - 0.32, bz + bd / 2 + 0.3)]], FACE_DOOR, "Quarters");
}

/** Roman non-house kitchen / hearth / barracks mess: [excavated] masonry hearth (focus), [reconstructed] mess table. */
export function romanHearthKitchen(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  // [excavated] Masonry hearth (focus) with firewood niche and bronze cauldron.
  m.box(-Math.min(w * 0.2, 0.65), FLOOR, back + 0.48, Math.min(1.4, w - 0.7), 0.72, 0.84, C.tuff);
  m.box(-Math.min(w * 0.2, 0.65), FLOOR + 0.72, back + 0.48, Math.min(1.44, w - 0.66), 0.06, 0.88, C.terracotta);
  m.oval(-Math.min(w * 0.2, 0.65) - 0.18, FLOOR + 0.79, back + 0.48, 0.22, 0.2, C.ember, 10);
  m.box(-Math.min(w * 0.2, 0.65) + 0.24, FLOOR + 0.78, back + 0.48, 0.32, 0.28, 0.32, C.bronze);
  // [reconstructed] Heavy timber prep/mess table and wooden bench.
  if (deep >= 2.2) {
    const tz = Math.min(front - 0.45, back + deep * 0.64);
    m.box(0, FLOOR, tz, Math.min(1.6, w - 0.9), 0.72, 0.68, C.wood);
  }
  romanAmphora(m, w / 2 - 0.4, back + 0.44, 0.95);
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 1.15)]], FACE_BACK, "Hearth");
}

/** City gate bastion / custodes watch post / wall tower: [excavated] basalt/tuff paving, [reconstructed] guard bench. */
export function romanGateOrWatch(area: Area, people: readonly Person[], isTower: boolean): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  m.ground(0, 0, Math.max(0.6, w - 0.18), Math.max(0.6, area.d - 0.18), FLOOR + 0.008, isTower ? C.tuff : C.basaltLight);
  // [reconstructed] Simple wooden guard bench and bronze brazier (no kiosks, bins or modern counters).
  m.box(0, FLOOR, back + 0.42, Math.min(1.8, w - 0.9), 0.44, 0.44, C.wood);
  romanBrazier(m, -Math.min(w / 2 - 0.42, 1.1), back + 0.52);
  if (isTower) {
    // [excavated] Masonry rampart stair stub.
    m.box(w / 2 - 0.5, FLOOR, back + Math.min(0.85, deep * 0.42), 0.66, 0.76, Math.min(1.2, deep * 0.5), C.tuff);
  } else {
    // [reconstructed] Timber oil-lamp & weapon rack.
    m.box(w / 2 - 0.44, FLOOR, back + 0.46, 0.56, 1.18, 0.36, C.timber);
  }
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 0.95)]], FACE_DOOR, "Watch post");
}

/** Open Roman portico / vomitorium / parodos passage: [excavated] travertine floor, fluted columns & stone bench. */
export function romanPorticoPassage(area: Area, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  m.ground(0, 0, Math.max(0.6, w - 0.16), Math.max(0.6, area.d - 0.16), FLOOR + 0.008, C.trim);
  if (w >= 2.8) {
    for (const cx of along(-w / 2 + 0.55, w / 2 - 0.55, 2.8)) romanColumn(m, cx, back + 0.38, 1.9);
  }
  if (front - back >= 2.0 && w >= 2.4) {
    m.box(0, FLOOR, front - 0.38, Math.min(2.0, w - 1.2), 0.42, 0.42, C.stone);
  }
  return seatRomanWorkers(area, people, [[0, (back + front) / 2]], FACE_DOOR, "Portico");
}

/** Spectacle & assembly rooms: open arena sand/orchestra, theatre postscaenium, amphitheatre spoliarium, exedra. */
export function romanSpectacleRoom(
  area: Area,
  people: readonly Person[],
  mode: "arena" | "postscaenium" | "spoliarium" | "exedra",
): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  if (mode === "arena") {
    m.ground(0, back + deep * 0.5, Math.max(0.6, w - 0.28), Math.max(0.6, deep - 0.2), FLOOR + 0.01, C.sand);
    m.box(0, FLOOR, back + 0.24, Math.max(0.8, w - 0.4), 0.54, 0.32, C.stone);
    return seatRomanWorkers(area, people, [[0, back + deep * 0.55]], FACE_DOOR, "Arena");
  }
  if (mode === "exedra") {
    m.box(0, FLOOR, back + 0.38, Math.min(w - 0.8, 3.2), 0.44, 0.46, C.marble);
    if (w >= 3.0) {
      romanColumn(m, -w / 2 + 0.45, back + 0.45, 1.95);
      romanColumn(m, w / 2 - 0.45, back + 0.45, 1.95);
    }
    return seatRomanWorkers(area, people, [[0, back + deep * 0.55]], FACE_DOOR, "Exedra");
  }
  if (mode === "postscaenium") {
    // [reconstructed] Timber stage prop chests (arcae) and mask rack.
    for (const cx of along(-w / 2 + 0.7, w / 2 - 0.7, 1.35).slice(0, 3)) {
      m.box(cx, FLOOR, back + 0.46, 0.92, 0.54, 0.54, C.wood);
    }
    m.box(0, FLOOR, Math.min(front - 0.42, back + deep * 0.65), Math.min(1.8, w - 1.0), 0.42, 0.42, C.timber);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 1.05)]], FACE_DOOR, "Backstage");
  }
  // spoliarium: [reconstructed] wooden weapon racks & holding benches + [excavated] brazier.
  return romanOfficina(area, people, "armory");
}

/** Guild hall (Eumachia), Mensa Ponderaria weights recess, and Horreum grain store. */
export function romanGuildOrMeasures(
  area: Area,
  people: readonly Person[],
  mode: "guild" | "measures" | "horreum",
): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  if (mode === "measures") {
    // [excavated] Travertine niche, tuff jambs and two-tiered Sarno limestone Mensa Ponderaria (9 lower + 3 upper cavities, CIL X 793).
    m.ground(0, 0, Math.max(0.6, w - 0.16), Math.max(0.6, area.d - 0.16), FLOOR + 0.008, C.trim);
    const mw = Math.min(w - 0.9, 2.7), z = back + 0.66;
    for (const sx of [-1, 1] as const) {
      m.box(sx * (mw * 0.5 + 0.16), FLOOR, z - 0.12, 0.24, 1.65, 0.88, C.tuff);
      m.box(sx * (mw * 0.36), FLOOR, z, 0.22, 0.78, 0.44, C.stone);
    }
    m.box(0, FLOOR + 0.78, z, mw, 0.14, 0.58, C.stone);
    for (let i = 0; i < 9; i++) {
      const cx = -mw * 0.4 + (mw * 0.8 * i) / 8;
      m.oval(cx, FLOOR + 0.93, z, 0.085 - i * 0.003, 0.085 - i * 0.003, C.basalt, 8);
    }
    // [reconstructed] Upper restored 3-cavity slab and bronze balance scale (statera).
    m.box(0, FLOOR + 1.24, z - 0.18, mw * 0.9, 0.12, 0.38, C.marble);
    for (let i = 0; i < 3; i++) {
      m.oval((i - 1) * mw * 0.24, FLOOR + 1.37, z - 0.18, 0.11, 0.11, C.basalt, 8);
    }
    romanAmphora(m, -w / 2 + 0.42, front - 0.36, 0.9);
    if (w >= 3.0) m.box(w / 2 - 0.55, FLOOR, Math.min(front - 0.4, z + 0.8), 0.7, 0.44, 0.42, C.wood);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, z + 0.76)]], FACE_BACK, "Measures inspection");
  }
  if (mode === "guild") {
    // [reconstructed] Cloth inspection tables and folded woollen bales + [excavated] marble columns.
    const tz = back + deep * 0.48;
    for (const tx of along(-w / 2 + 1.0, w / 2 - 1.0, 2.0).slice(0, 2)) {
      m.box(tx, FLOOR, tz, 1.4, 0.76, 0.74, C.wood);
      m.box(tx - 0.28, FLOOR + 0.76, tz, 0.54, 0.18, 0.48, C.linen);
      m.box(tx + 0.28, FLOOR + 0.76, tz, 0.48, 0.16, 0.44, C.crimson);
    }
    if (w >= 3.4) {
      romanColumn(m, -w / 2 + 0.42, back + 0.42, 2.0);
      romanColumn(m, w / 2 - 0.42, back + 0.42, 2.0);
    }
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz + 0.72)]], FACE_BACK, "Cloth inspection");
  }
  // horreum: [excavated] sunken grain dolia + [reconstructed] grain sacks and wooden bins.
  for (const gz of along(back + 0.52, front - 0.55, 1.3).slice(0, 2)) {
    for (const gx of along(-w / 2 + 0.65, w / 2 - 0.65, 1.15).slice(0, 4)) {
      m.box(gx, FLOOR, gz, 0.72, 0.56, 0.64, C.ochre);
    }
  }
  romanAmphora(m, -w / 2 + 0.4, front - 0.35, 1.05);
  return seatRomanWorkers(area, people, [[0, front - 0.42]], FACE_BACK, "Grain store");
}

/** Roman storage / vault / praefurnium / stable / aerarium: zero modern shelving or trunks. */
export function romanStorage(area: Area, people: readonly Person[], key: string): InteriorSeat[] {
  const { m, w, back, front } = area, deep = Math.max(1.2, front - back);
  if (/ruin|open/.test(key)) return [];
  if (/settling|basin|valve|lead\s*pipe|cistern/.test(key)) return romanCastellum(area, people);
  if (/weapon|arm/.test(key)) return romanOfficina(area, people, "armory");
  if (/praefurnium|furnace|hypocaust/.test(key)) {
    // [excavated] Masonry praefurnium furnace and bronze hot-water boiler tank.
    m.box(0, FLOOR, back + 0.55, Math.min(1.5, w - 0.8), 0.86, 0.9, C.brick);
    m.oval(0, FLOOR + 0.88, back + 0.55, 0.44, 0.44, C.bronze, 12);
    m.oval(0, FLOOR + 0.25, back + 1.02, 0.22, 0.16, C.ember, 8);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 1.25)]], FACE_BACK, "Furnace");
  }
  if (/mule|stable|wagon/.test(key)) {
    // [excavated] Stone water trough and timber fodder manger.
    m.box(-Math.min(w * 0.22, 0.6), FLOOR, back + 0.44, 1.1, 0.46, 0.52, C.stone);
    m.ground(-Math.min(w * 0.22, 0.6), back + 0.44, 0.86, 0.32, FLOOR + 0.47, C.waterCool);
    m.box(Math.min(w * 0.24, 0.7), FLOOR, back + 0.44, 0.95, 0.58, 0.48, C.wood);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 1.05)]], FACE_BACK, "Stable");
  }
  if (/aerarium|treasury|strongbox/.test(key)) {
    // [excavated] Bronze-clad iron strongbox (arca) on stone plinth.
    m.box(0, FLOOR, back + 0.62, 1.05, 0.22, 0.78, C.stone);
    m.box(0, FLOOR + 0.22, back + 0.62, 0.88, 0.62, 0.62, C.bronze);
    romanAmphora(m, -w / 2 + 0.42, front - 0.36, 0.9);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, back + 1.2)]], FACE_BACK, "Treasury");
  }
  // [excavated] Terracotta amphorae and [reconstructed] plain wooden storage chest (arca).
  for (const z of along(back + 0.48, front - 0.6, 1.45).slice(0, 3)) {
    for (const x of along(-w / 2 + 0.65, w / 2 - 0.65, 1.25).slice(0, 4)) {
      romanAmphora(m, x, z, 0.95);
    }
  }
  if (w >= 2.2 && deep >= 1.6) m.box(w / 2 - 0.55, FLOOR, front - 0.42, 0.76, 0.5, 0.52, C.wood);
  return seatRomanWorkers(area, people, [[0, front - 0.42]], FACE_BACK, "Store");
}

/** Lightweight portable Roman seating for open-floor monument cutaways (no duplicate tribunals, altars or partitions). */
export function romanOpenStation(area: Area, type: string, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = area;
  const tz = (back + front) * 0.5;
  const span = Math.min(w - 0.9, 1.9);
  if (type === "open-sanctuary") {
    romanBrazier(m, 0, back + 0.48);
    if (w >= 2.4) romanAmphora(m, w / 2 - 0.42, back + 0.46, 0.85);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz)]], FACE_DOOR, "Sanctuary rite");
  }
  if (type === "open-council") {
    // Architectural benches and magistrate dais are built by the landmark fixture; seat members clear in the central aisle edge.
    return seatRomanWorkers(area, people, [[0, front - 0.14]], FACE_DOOR, "Council bench");
  }
  if (type === "open-tribunal") {
    // [reconstructed] Portable wooden scribes' bench inside open hall.
    if (span >= 0.9) m.box(0, FLOOR, tz, span, 0.42, 0.42, C.wood);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz + 0.55)]], FACE_DOOR, "Tribunal bench");
  }
  if (type === "open-watch" || type === "open-civic") {
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.32, tz)]], FACE_DOOR, type === "open-watch" ? "Watch post" : "Civic hall");
  }
  if (type === "open-assembly") {
    if (span >= 0.9) m.box(0, FLOOR, tz, span, 0.42, 0.42, C.wood);
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz + 0.55)]], FACE_DOOR, "Voting assembly");
  }
  if (type === "open-guild" || type === "open-market" || type === "open-horreum") {
    if (span >= 0.9) m.box(0, FLOOR, tz, span, 0.72, 0.64, C.wood);
    romanAmphora(m, -w / 2 + 0.4, tz, 0.9);
    const station = type === "open-guild" ? "Cloth inspection" : type === "open-market" ? "Market stall" : "Grain store";
    return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz + 0.65)]], FACE_BACK, station);
  }
  return seatRomanWorkers(area, people, [[0, Math.min(front - 0.35, tz)]], FACE_BACK, "Measures inspection");
}
