// Pompeii AD 79 bakery (pistrinum) and hospitium/inn interior builders (layout layer: zero three.js).
// Sources: Mau 1899 ch. 47 bakers and ch. 49 inns (PD); Mayeske 1972; Monteix 2016.
import { illuminated, ringArea, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import { course, jar } from "./ancient-shop-kit.ts";
import { boxOf } from "./city-map-plane.ts";
import { drawOilLamp } from "./pompeii-food-trade-kit.ts";
import { fitRoomRect, fitsAt, reportFit, type FitReport } from "./pompeii-food-trade-fit.ts";

type Mat = Parameters<CitySolids["box"]>[6];

const C = {
  brick: "#aa6340",
  brickMid: "#ba6947",
  brickWarm: "#c6784b",
  brickDark: "#96634e",
  lava: "#716862",
  lavaBase: "#958376",
  lavaRim: "#a3988a",
  dark: "#382723",
  wood: "#885034",
  timber: "#73432d",
  oak: "#b58555",
  stone: "#c9b191",
  tuff: "#aa8f73",
  marble: "#f4e3bf",
  linen: "#eee1c6",
  clay: "#b7653d",
  water: "#528987",
  hay: "#e2b474",
  crimson: "#9e3824",
  bronze: "#ae722f",
} as const;

/** Pompeian Vesuvian leucitite hourglass rotary mill (mola asinaria) with wooden yoke beam. */
function drawHourglassMill(m: CitySolids, x: number, z: number, s = 1): void {
  // Cylindrical masonry base plinth (meta pedestal).
  course(m, x, 0, z, 0.56 * s, 0.51 * s, 0.34, C.lavaBase, 12);
  // Conical lower lava stone (meta) and flared hourglass upper hopper (catillus).
  course(m, x, 0.34, z, 0.45 * s, 0.21 * s, 0.56, C.lava, 12);
  course(m, x, 0.9, z, 0.21 * s, 0.48 * s, 0.56, C.lava, 12);
  course(m, x, 1.46, z, 0.48 * s, 0.31 * s, 0.015, C.lavaRim, 12);
  course(m, x, 1.47, z, 0.31 * s, 0.16 * s, -0.4, C.dark, 12);
  // Timber turning harness beam (capstan crossbars for mill donkey).
  m.box(x, 0.78, z, 0.18 * s, 0.14, 1.48 * s, C.timber);
  m.box(x, 0.78, z, 0.92 * s, 0.1, 0.12 * s, C.wood);
}

/** Domed Pompeian brick bread oven (furnus) with ash pit, glowing fire mouth, flue hood and water trough. */
function drawBrickOven(m: CitySolids, x: number, z: number, s: number, detail: boolean, turned = false): void {
  // `turned` rotates the whole oven a quarter turn about its centre (width runs along z) for narrow rooms.
  const bx = (du: number, y: number, dv: number, w: number, h: number, d: number, c: Mat): void =>
    turned ? m.box(x + dv, y, z + du, d, h, w, c) : m.box(x + du, y, z + dv, w, h, d, c);
  const round = (du: number, y: number, dv: number, rw: number, rd: number, h: number, c: Mat): void =>
    course(m, turned ? x + dv : x + du, y, turned ? z + du : z + dv, turned ? rd : rw, turned ? rw : rd, h, c, 12);
  if (!detail) {
    bx(0, 0, 0, 2.24 * s, 1.38, 1.42 * s, C.brick);
    return;
  }
  // Masonry podium with vaulted under-hearth ash pit (cinerarium) and arched glowing fire mouth.
  bx(0, 0, 0, 2.3 * s, 1.38, 1.46 * s, C.brick);
  bx(0, 0.04, -0.72 * s, 0.88 * s, 0.42, 0.1, C.dark);
  bx(0, 0.76, -0.72 * s, 0.94 * s, 0.48, 0.12, C.dark);
  bx(0, 0.78, -0.74 * s, 0.72 * s, 0.16, 0.14, illuminated("#f28f34"));
  // Stepped brick oven dome and square smoke hood (fumarium).
  round(0, 1.38, 0.06 * s, 1.08 * s, 0.76 * s, 0.5, C.brickMid);
  round(0, 1.88, 0.06 * s, 0.76 * s, 0.3 * s, 0.3, C.brickWarm);
  bx(0, 2.16, -0.28 * s, 0.62 * s, 0.42, 0.54 * s, C.brickDark);
  // Side stone water trough (labrum) for wetting dough and oven swabs (fits within 1.65 * s half-width).
  bx(1.36 * s, 0, -0.25 * s, 0.52 * s, 0.62, 0.72 * s, C.stone);
  bx(1.36 * s, 0.54, -0.25 * s, 0.38 * s, 0.1, 0.58 * s, C.water);
  drawOilLamp(m, turned ? x - 0.52 * s : x - 0.86 * s, 1.38, turned ? z - 0.86 * s : z - 0.52 * s);
}

/** Mill centres inside `room`: whole mills only, at the widest turning gap that holds `count`, clear of the oven block. */
function packMills(room: HouseRoom, count: number, oven: { x: number; z: number; hw: number; hd: number } | undefined): { points: Point2[]; s: number } {
  const [l, r, n, f] = boxOf(room.ring);
  let best: { points: Point2[]; s: number } = { points: [], s: 1 };
  for (const s of [1, 0.85, 0.72]) {
    const half = 0.82 * s;
    const cand: Point2[] = [];
    for (let x = l + half; x <= r - half + 1e-6; x += 0.25) {
      for (let z = n + half; z <= f - half + 1e-6; z += 0.25) {
        if (oven && Math.abs(x - oven.x) < oven.hw + 0.62 * s && Math.abs(z - oven.z) < oven.hd + 0.62 * s) continue;
        if (fitsAt(room, x, z, half, half)) cand.push([x, z]);
      }
    }
    const anchor: Point2 = [(l + r) / 2, n + 0.38 * (f - n)];
    cand.sort((a, c) => Math.hypot(a[0] - anchor[0], a[1] - anchor[1]) - Math.hypot(c[0] - anchor[0], c[1] - anchor[1]));
    for (const gap of [2.05, 1.85, 1.68, 1.55, 1.42]) {
      const pts: Point2[] = [];
      for (const c of cand) {
        if (pts.length < count && pts.every(([px, pz]) => Math.hypot(c[0] - px, c[1] - pz) >= gap * s)) pts.push(c);
      }
      if (pts.length > best.points.length) best = { points: pts, s };
      if (pts.length >= count) return { points: pts, s };
    }
  }
  return best;
}

/** Draws a Pompeian pistrinum mill court: domed brick oven + the recorded count (2..4) of lava mills with turning clearance. */
export function drawBakeryCourt(m: CitySolids, room: HouseRoom, millCount: number, detail: boolean, report?: FitReport): void {
  const count = Math.max(2, Math.min(4, millCount));
  // 1. Place the brick oven along the rear half of the mill court (1.14 * s half-depth clears dome radius 1.08 * s).
  let oven: { x: number; z: number; hw: number; hd: number } | undefined;
  let ovenScale = 1;
  for (const s of [1, 0.86, 0.72, 0.6]) {
    const p = fitRoomRect(room, 1.65 * s, 1.14 * s, [0.5, 0.35, 0.65, 0.2, 0.8], [0.88, 0.78, 0.68, 0.94]);
    // A quarter turn keeps the full-size oven in narrow rooms (r6-i5-p15) before the scale is reduced.
    const q = p ? undefined : fitRoomRect(room, 1.14 * s, 1.65 * s, [0.88, 0.78, 0.68, 0.94], [0.5, 0.35, 0.65, 0.2, 0.8]);
    const hit = p ?? q;
    if (!hit) continue;
    oven = { x: hit.x, z: hit.z, hw: hit.hw, hd: hit.hd };
    ovenScale = s;
    drawBrickOven(m, hit.x, hit.z, s, detail, !p);
    break;
  }
  if (!oven) {
    for (const s of [0.85, 0.7, 0.56]) {
      const p = fitRoomRect(room, 1.18 * s, 0.98 * s, [0.5, 0.3, 0.7], [0.85, 0.7, 0.5]);
      if (!p) continue;
      oven = { x: p.x, z: p.z, hw: 1.18 * s, hd: 0.98 * s };
      ovenScale = s;
      m.box(p.x, 0, p.z, 2.1 * s, 1.35, 1.3 * s, C.brick);
      if (detail) {
        course(m, p.x, 1.35, p.z, 0.96 * s, 0.52 * s, 0.48, C.brickMid, 12);
        m.box(p.x, 0.74, p.z - 0.64 * s, 0.62 * s, 0.16, 0.12, illuminated("#f08a38"));
      }
      break;
    }
  }
  reportFit(report, room, "oven", true, 1, oven ? 1 : 0, ovenScale);
  if (!detail) return;

  // 2. The recorded count of rotary lava mills with animal turning clearance around each mill.
  const packed = packMills(room, count, oven);
  for (const [x, z] of packed.points) drawHourglassMill(m, x, z, packed.s);
  reportFit(report, room, "mills", true, count, packed.points.length, packed.s);
  // Flour amphorae in front corner.
  const amp = fitRoomRect(room, 0.24, 0.24, [0.12, 0.88], [0.14, 0.86]);
  if (amp && packed.points.every(([x, z]) => Math.hypot(amp.x - x, amp.z - z) >= 0.9)) jar(m, amp.x, 0, amp.z, 0.18, C.clay);
}

/** Bakery kneading & shaping room: heavy timber mensae, dough rounds, scored panis quadratus loaves & bread peels. */
export function drawKneadingRoom(m: CitySolids, room: HouseRoom): void {
  const placed: Point2[] = [];
  for (const [fx, fz] of [[0.35, 0.45], [0.68, 0.55], [0.5, 0.5]] as const) {
    if (placed.length >= 2) break;
    const p = fitRoomRect(room, 0.96, 0.48, [fx], [fz]);
    if (!p || placed.some(([ux, uz]) => Math.hypot(ux - p.x, uz - p.z) < 1.8)) continue;
    placed.push([p.x, p.z]);
    m.box(p.x, 0, p.z, 1.76, 0.78, 0.82, C.wood);
    m.box(p.x, 0.78, p.z, 1.82, 0.07, 0.88, C.oak);
    // Unbaked pale dough mound + circular scored panis quadratus loaves.
    m.oval(p.x - 0.48, 0.86, p.z, 0.24, 0.18, C.linen, 10);
    for (const dx of [0.05, 0.42]) course(m, p.x + dx, 0.85, p.z, 0.14, 0.12, 0.08, C.brickWarm, 8);
    drawOilLamp(m, p.x - 0.72, 0.85, p.z - 0.26);
  }
  if (!placed.length) {
    const p = fitRoomRect(room, 0.65, 0.36, [0.5, 0.3, 0.7], [0.5, 0.35, 0.65]);
    if (p) {
      m.box(p.x, 0, p.z, 1.2, 0.78, 0.64, C.wood);
      m.box(p.x, 0.78, p.z, 1.24, 0.06, 0.68, C.oak);
      m.oval(p.x - 0.25, 0.85, p.z, 0.2, 0.16, C.linen, 8);
      course(m, p.x + 0.28, 0.84, p.z, 0.13, 0.11, 0.07, C.brickWarm, 8);
    }
  }
  // Wooden bread peel leaning near rear wall + flour dolia.
  const wall = fitRoomRect(room, 0.52, 0.26, [0.85, 0.15, 0.5], [0.88, 0.15]);
  if (wall) {
    jar(m, wall.x - 0.22, 0, wall.z, 0.19, C.clay);
    m.box(wall.x + 0.22, 0, wall.z, 0.06, 1.72, 0.06, C.timber);
    m.box(wall.x + 0.22, 1.56, wall.z, 0.34, 0.28, 0.04, C.oak);
  }
}

/** Bakery or hospitium mule/donkey stable (stabulum): masonry water trough, timber fodder mangers, straw & stall rail. */
export function drawStableRoom(m: CitySolids, room: HouseRoom): void {
  const [l, r, n, f] = boxOf(room.ring);
  const wide = r - l >= f - n;
  // Wall-mounted masonry watering trough (aquarium) filled with water.
  const trough = fitRoomRect(room, wide ? 1.15 : 0.42, wide ? 0.42 : 1.15, [0.22, 0.5, 0.78], [0.88, 0.16, 0.5]);
  if (trough) {
    const tw = wide ? 2.1 : 0.74, td = wide ? 0.74 : 2.1;
    m.box(trough.x, 0, trough.z, tw, 0.68, td, C.stone);
    m.box(trough.x, 0.6, trough.z, tw - 0.22, 0.1, td - 0.22, C.water);
  }
  // Timber fodder manger heaped with golden hay along the opposite wall.
  const manger = fitRoomRect(room, wide ? 1.25 : 0.36, wide ? 0.36 : 1.25, [0.76, 0.5, 0.24], [0.88, 0.16, 0.5]);
  if (manger && (!trough || Math.hypot(manger.x - trough.x, manger.z - trough.z) > 1.2)) {
    const mw = wide ? 2.3 : 0.62, md = wide ? 0.62 : 2.3;
    m.box(manger.x, 0, manger.z, mw, 0.76, md, C.timber);
    m.box(manger.x, 0.76, manger.z, mw - 0.12, 0.2, md - 0.12, C.hay);
  }
  // Timber hitching rail and straw bedding patches across stall floor.
  const rail = fitRoomRect(room, 1.1, 0.45, [0.5, 0.3, 0.7], [0.46, 0.34, 0.6]);
  if (rail) {
    for (const sx of [-0.95, 0, 0.95]) m.box(rail.x + sx, 0, rail.z, 0.1, 1.18, 0.1, C.timber);
    m.box(rail.x, 0.96, rail.z, 2.0, 0.08, 0.08, C.wood);
    m.box(rail.x, 0.02, rail.z + 0.24, 1.75, 0.04, 0.65, C.hay);
    drawOilLamp(m, rail.x - 0.95, 1.18, rail.z);
  }
}

/** Hospitium wagon courtyard: parked Roman two-wheeled wooden plaustrum cart, stone watering basin & travel cargo. */
export function drawWagonYard(m: CitySolids, room: HouseRoom): void {
  // Roman two-wheeled timber freight cart (plaustrum) parked clear of the cart entry.
  const cart = fitRoomRect(room, 1.25, 1.65, [0.55, 0.4, 0.7], [0.52, 0.42, 0.64]);
  if (cart) {
    const { x, z } = cart;
    // Twin wooden wheels, axle, timber cart bed and side slatted rails.
    for (const sx of [-0.88, 0.88]) {
      m.box(x + sx, 0.02, z + 0.15, 0.12, 1.05, 1.05, C.timber);
      m.box(x + sx, 0.36, z + 0.15, 0.16, 0.34, 0.34, C.oak);
    }
    m.box(x, 0.48, z + 0.15, 1.88, 0.12, 0.14, C.timber);
    m.box(x, 0.6, z + 0.15, 1.54, 0.1, 2.1, C.wood);
    for (const sx of [-0.74, 0.74]) m.box(x + sx, 0.7, z + 0.15, 0.08, 0.42, 2.06, C.timber);
    m.box(x, 0.7, z + 1.14, 1.54, 0.42, 0.08, C.timber);
    // Forward twin draft shafts resting on a wooden prop.
    for (const sx of [-0.46, 0.46]) m.box(x + sx, 0.56, z - 1.18, 0.08, 0.09, 0.82, C.timber);
    // Travel cargo: wine amphorae and grain sacks inside the wagon bed.
    jar(m, x - 0.36, 0.7, z + 0.42, 0.15, C.clay);
    jar(m, x + 0.28, 0.7, z + 0.54, 0.14, C.brickWarm);
    m.box(x, 0.7, z - 0.2, 0.86, 0.34, 0.62, C.linen);
  }
  // Stone courtyard mule watering trough + lamp post.
  const basin = fitRoomRect(room, 1.1, 0.48, [0.2, 0.8, 0.5], [0.85, 0.18, 0.5]);
  if (basin && (!cart || Math.hypot(basin.x - cart.x, basin.z - cart.z) > 2.2)) {
    m.box(basin.x, 0, basin.z, 2.0, 0.64, 0.82, C.stone);
    m.box(basin.x, 0.56, basin.z, 1.74, 0.1, 0.56, C.water);
    m.box(basin.x - 0.9, 0, basin.z + 0.32, 0.14, 1.85, 0.14, C.timber);
    drawOilLamp(m, basin.x - 0.9, 1.85, basin.z + 0.32);
  }
}

/** Hospitium guest cubiculum: 1 or 2 wooden lectus cots with linen bedding, travel arca chest and oil lamp. */
export function drawHospitiumGuestRoom(m: CitySolids, room: HouseRoom): void {
  const area = Math.abs(ringArea(room.ring));
  const placed: Point2[] = [];
  const wantBeds = area >= 11 ? 2 : 1;
  for (const [fx, fz] of [[0.22, 0.55], [0.78, 0.55], [0.5, 0.5]] as const) {
    if (placed.length >= wantBeds) break;
    const p = fitRoomRect(room, 0.48, 0.96, [fx], [fz]);
    if (!p || placed.some(([ux, uz]) => Math.hypot(ux - p.x, uz - p.z) < 1.2)) continue;
    placed.push([p.x, p.z]);
    m.box(p.x, 0, p.z, 0.9, 0.38, 1.84, C.wood);
    m.box(p.x, 0.38, p.z, 0.88, 0.14, 1.82, C.linen);
    m.box(p.x, 0.52, p.z + 0.68, 0.78, 0.13, 0.32, C.crimson);
  }
  if (!placed.length) {
    // Compact single guest cot (rotated or scaled for tiny inn cells).
    const p = fitRoomRect(room, 0.82, 0.42, [0.5, 0.3, 0.7], [0.5, 0.3, 0.7]);
    if (p) {
      m.box(p.x, 0, p.z, 1.56, 0.38, 0.78, C.wood);
      m.box(p.x, 0.38, p.z, 1.52, 0.13, 0.74, C.linen);
      m.box(p.x - 0.54, 0.51, p.z, 0.28, 0.12, 0.66, C.crimson);
    }
  }
  const chest = fitRoomRect(room, 0.34, 0.28, [0.5, 0.85, 0.15], [0.16, 0.84]);
  if (chest && placed.every(([ux, uz]) => Math.hypot(ux - chest.x, uz - chest.z) > 0.9)) {
    m.box(chest.x, 0, chest.z, 0.62, 0.46, 0.48, C.timber);
    drawOilLamp(m, chest.x, 0.46, chest.z);
  }
}

/** Masonry Roman latrine bench with circular seat aperture and stone drain channel. */
export function drawLatrineRoom(m: CitySolids, room: HouseRoom): void {
  const p = fitRoomRect(room, 0.46, 0.36, [0.5, 0.3, 0.7], [0.8, 0.5, 0.25]);
  if (!p) return;
  m.box(p.x, 0, p.z, 0.84, 0.44, 0.58, C.tuff);
  m.oval(p.x, 0.45, p.z, 0.17, 0.14, C.dark, 10);
  m.box(p.x, 0.01, p.z - 0.36, 0.78, 0.03, 0.16, C.lavaBase);
}

/** Timber staircase on masonry starter plinth inside surveyed stair rooms (kept under wallCap on cutaway). */
export function drawStairRoom(m: CitySolids, room: HouseRoom, wallCap?: number): void {
  const [l, r, n, f] = boxOf(room.ring);
  const alongZ = f - n >= r - l;
  const p = fitRoomRect(room, alongZ ? 0.42 : 0.88, alongZ ? 0.88 : 0.42, [0.5, 0.3, 0.7], [0.5, 0.3, 0.7]);
  if (!p) return;
  const topH = wallCap !== undefined ? Math.min(2.35, wallCap - 0.45) : 2.65;
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const h = 0.24 + ((topH - 0.24) * (i + 1)) / steps;
    const mat = i < 2 ? C.tuff : C.timber;
    if (alongZ) m.box(p.x, 0, p.z - 0.74 + i * 0.21, 0.76, h, 0.21, mat);
    else m.box(p.x - 0.74 + i * 0.21, 0, p.z, 0.21, h, 0.76, mat);
  }
}
