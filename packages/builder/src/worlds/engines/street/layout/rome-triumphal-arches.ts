// The marble arches of AD 320 Rome, after the one that still stands whole: the Arch of Constantine beside the Colosseum
// (three bays, eight giallo antico columns on carved pedestals, roundels on porphyry, a carved frieze, Dacians and relief
// panels round the dedication on the attic). The Arcus Novus and the Arch of Claudius over the Via Lata, known from their
// carved pieces, share its parts round one bay. Measures in metres. Pure CitySolids.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { drawStyledColumn } from "./ancient-column-draw.ts";
import { ancientQuadriga, standingStatue } from "./ancient-statue-kit.ts";
import { landmarkBaseY, landmarkFrame, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { LETTER_ROWS, letteringWidth } from "./landmark-lettering.ts";
import { archThrough, blocksOn, m, romePaints, type Block, type RomePaints } from "./rome-esquiline-b-kit.ts";
import { ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const ARCH_CONSTANTINE_TOP = m(24.5);
export const VIA_LATA_ARCH_TOP = m(19);

/** Coloured stone in one piece, a column or a field, where the finish named for it lays slabs of many colours. */
const ONE_BLOCK = { giallo: ancientPaint("whiteMarble", "#dcbf85"), porphyry: ancientPaint("whiteMarble", ROME_STONES.porphyry) } as const;

type Side = -1 | 1;
const SIDES: readonly Side[] = [-1, 1];

interface Arch { s: CitySolids; f: LandmarkFrame; y0: number; block: Block; p: RomePaints; body: Material; trim: Material; shade: Material }

function archOf(s: CitySolids, map: CityMap, b: MapBuilding, body?: Material): Arch {
  const f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b), p = romePaints();
  return { s, f, y0, block: blocksOn(s, f, y0), p, body: body ?? p.marble, trim: ancientPaint("whiteMarble", ROME_MARBLE_LOOK.trim), shade: ancientPaint("whiteMarble", "#9d9383") };
}

/** The turn of a figure that looks out from face `v`. */
const outward = (a: Arch, v: Side): number => Math.atan2(a.f.v[1] * v, a.f.v[0] * v);

/** How far under y0 a footing goes at the corners of a pier, so that none hangs over the falling street. */
function footing(map: CityMap, a: Arch, u0: number, u1: number, halfV: number): number {
  if (!map.hasTerrain) return 0;
  const corners = [u0, u1].flatMap((u) => SIDES.map((v) => a.f.at(m(u), m(v * halfV))));
  return Math.max(0, ...corners.map(([x, z]) => (a.y0 - GROUND_Y - map.groundOffset(x, z)) * CITY_UNIT)) + 0.5;
}

/** A small piece of carving on face `v`: only what the street sees of it, its front from `faceV` out by `deep` and its two sides
 *  (or, with `under`, its lower edge). */
function chip(a: Arch, v: Side, faceV: number, u: number, h: number, wide: number, deep: number, high: number, paint: Material, under = false): void {
  const p = (e: number, out: number, y: number): Point3 => {
    const [x, z] = a.f.at(m(u + (e * wide) / 2), m(v * (faceV + out)));
    return [x, a.y0 + m(h + y), z];
  };
  a.s.face([p(-1, deep, 0), p(1, deep, 0), p(1, deep, high), p(-1, deep, high)], paint, 1);
  if (under) a.s.face([p(-1, 0, 0), p(1, 0, 0), p(1, deep, 0), p(-1, deep, 0)], paint, 0.7);
  else for (const e of SIDES) a.s.face([p(e, 0, 0), p(e, deep, 0), p(e, deep, high), p(e, 0, high)], paint, 0.8);
}

/** A pier from the ground to `topM`, with a base course and, at `imposts`, the moulding its arch springs from. */
function pier(map: CityMap, a: Arch, u0: number, u1: number, halfV: number, topM: number, imposts: readonly number[]): void {
  const low = footing(map, a, u0, u1, halfV), mid = (u0 + u1) / 2, wide = u1 - u0;
  a.block(mid, 0, -low, wide, halfV * 2, low + topM, a.body);
  a.block(mid, 0, 0.05, wide + 0.06, halfV * 2 + 0.24, 0.4, a.trim);
  for (const h of imposts) a.block(mid, 0, h - 0.42, wide + 0.1, halfV * 2 + 0.2, 0.42, a.trim);
}

/** A flat panel sunk in a raised frame on face `v`. */
function panel(a: Arch, v: Side, faceV: number, u: number, h: number, wide: number, high: number, ground: Material): void {
  carving(a, v, faceV + 0.05, u, 1, [[-wide / 2, h], [wide / 2, h], [wide / 2, h + high], [-wide / 2, h + high]], ground, 0.94);
  for (const e of SIDES) {
    chip(a, v, faceV, u + e * (wide / 2 + 0.07), h - 0.14, 0.14, 0.2, high + 0.28, a.trim);
    chip(a, v, faceV, u, e < 0 ? h - 0.14 : h + high, wide, 0.2, 0.14, a.trim, true);
  }
}

/** Small carved figures in a row, half out of a sunk and weathered ground: soldiers, captives and citizens of a frieze. */
function carvedRow(a: Arch, v: Side, faceV: number, u0: number, u1: number, h: number, high: number): void {
  const n = Math.max(2, Math.floor((u1 - u0) / (high * 0.52)));
  carving(a, v, faceV + 0.04, 0, 1, [[u0, h - 0.06], [u1, h - 0.06], [u1, h + high * 1.06], [u0, h + high * 1.06]], a.shade, 0.95);
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / n, k = Math.min(high, ((u1 - u0) / n) * 3.6) * (0.86 + 0.12 * ((i * 7) % 5) / 4), lean = (((i * 5) % 3) - 1) * 0.05 * high;
    chip(a, v, faceV, u, h, k * 0.24, 0.12, k * 0.5, i % 3 ? a.trim : a.body);
    chip(a, v, faceV, u + lean / 2, h + k * 0.46, k * 0.3, 0.16, k * 0.34, a.body);
    chip(a, v, faceV, u + lean, h + k * 0.82, k * 0.16, 0.16, k * 0.17, a.trim);
    if (i % 2) chip(a, v, faceV, u + k * 0.22, h + k * 0.5, k * 0.2, 0.1, k * 0.24, a.shade);
  }
}

/** Figures nearly in the round before a panel: an emperor among soldiers, a sacrifice, a captive. */
function carvedGroup(a: Arch, v: Side, faceV: number, u: number, h: number, wide: number, high: number, turn: number): void {
  const poses = ["orator", "armed", "draped", "standing"] as const, n = Math.max(2, Math.round(wide / 0.75)), yaw = outward(a, v);
  for (let i = 0; i < n; i++) standingStatue(a.s, {
    at: a.f.at(m(u + ((i + 0.5) / n - 0.5) * wide), m(v * (faceV + 0.02))), y: a.y0 + m(h), yaw,
    heightM: high * (0.84 + 0.08 * ((i + turn) % 3) / 2), pose: poses[(i + turn) % poses.length]!, body: i % 2 ? a.trim : a.body, drapery: a.trim,
  });
}

/** A round relief in a moulded rim: two figures over a low altar. */
function roundel(a: Arch, v: Side, faceV: number, u: number, h: number, r: number): void {
  const ring = (radius: number, out: number, light: number, paint: Material): void => {
    const points = Array.from({ length: 16 }, (_, i): Point3 => {
      const t = (i * Math.PI) / 8, [x, z] = a.f.at(m(u + radius * Math.cos(t)), m(v * (faceV + out)));
      return [x, a.y0 + m(h + radius * Math.sin(t)), z];
    });
    a.s.face(points, paint, light);
  };
  ring(r, 0.1, 0.94, a.trim);
  ring(r * 0.86, 0.12, 0.95, a.shade);
  for (const [du, k] of [[-0.42, 0.95], [0.05, 0.8], [0.46, 1]] as const) {
    const foot = h - r * 0.55, tall = r * 1.2 * k;
    chip(a, v, faceV, u + du * r, foot, r * 0.24, 0.23, tall * 0.55, a.trim);
    chip(a, v, faceV, u + du * r * 0.95, foot + tall * 0.5, r * 0.32, 0.27, tall * 0.34, a.body);
    chip(a, v, faceV, u + du * r * 0.9, foot + tall * 0.84, r * 0.17, 0.28, tall * 0.16, a.trim);
  }
  chip(a, v, faceV, u, h - r * 0.62, r * 1.2, 0.20, r * 0.1, a.trim);
}

/** Bronze capitals let into the attic, one flat face a stroke, read from the street on side `v`. */
function dedication(a: Arch, v: Side, faceV: number, topM: number, lines: readonly string[], pixelM: number, ink: Material): void {
  const n: Point2 = [a.f.v[0] * v, a.f.v[1] * v], u: Point2 = [n[1], -n[0]], from = a.f.at(0, m(v * (faceV + 0.04))), px = m(pixelM);
  lines.forEach((text, line) => {
    let along = (-letteringWidth(text) * px) / 2;
    const low = a.y0 + m(topM - line * pixelM * 10.5) - 7 * px;
    for (const char of text) {
      LETTER_ROWS[char]?.forEach((bits, row) => {
        for (let c = 0; c < 5; c++) {
          if (!((bits >> (4 - c)) & 1)) continue;
          const start = c;
          while (c < 4 && (bits >> (3 - c)) & 1) c++;
          const at = (t: number, y: number): Point3 => [from[0] + u[0] * (along + t * px), low + y * px, from[1] + u[1] * (along + t * px)];
          a.s.face([at(start, 6 - row), at(c + 1, 6 - row), at(c + 1, 7 - row), at(start, 7 - row)], ink);
        }
      });
      along += (LETTER_ROWS[char] ? 6 : 4) * px;
    }
  });
}

/** A column standing free before the pier: a carved pedestal, a Corinthian shaft, its own piece of the beam above it,
 *  and on that a statue. */
function standingColumn(map: CityMap, a: Arch, v: Side, faceV: number, u: number, o: { out: number; pedestalM: number; topM: number; r: number; shaft: Material; statue?: Material }): void {
  const at = v * (faceV + o.out), [x, z] = a.f.at(m(u), m(at)), wide = o.r * 2.9;
  const low = map.hasTerrain ? Math.max(0, (a.y0 - GROUND_Y - map.groundOffset(x, z)) * CITY_UNIT) + 0.5 : 0;
  a.block(u, at, -low, wide, wide, low + o.pedestalM, a.body);
  a.block(u, at, 0, wide + 0.18, wide + 0.18, 0.32, a.trim);
  a.block(u, at, o.pedestalM - 0.24, wide + 0.18, wide + 0.18, 0.24, a.trim);
  carvedRow(a, v, faceV + o.out + wide / 2 - 0.02, u - wide * 0.36, u + wide * 0.36, 0.42, o.pedestalM - 0.85);
  a.block(u, at, o.pedestalM, o.r * 2.6, o.r * 2.6, 0.22, a.trim);
  const high = o.topM - o.pedestalM - 0.22;
  drawStyledColumn(a.s, x, a.y0 + m(o.pedestalM + 0.22), z, m(o.r), m(high), "corinthian", { ratio: high / (2 * o.r), base: true, flutes: o.r > 0.4 ? 16 : 0, plain: 0 }, o.shaft, a.trim, a.f.yaw, CITY_UNIT);
  // The beam breaks forward over the column.
  a.block(u, v * (faceV + (o.out + o.r) / 2), o.topM, o.r * 2.7, o.out + o.r * 1.6, 0.95, a.body);
  a.block(u, v * (faceV + (o.out + o.r) / 2), o.topM + 0.95, o.r * 3.3, o.out + o.r * 2.3, 0.4, a.trim);
  if (!o.statue) return;
  a.block(u, at - v * 0.1, o.topM + 1.35, o.r * 2.3, o.r * 2.3, 0.9, a.trim);
  standingStatue(a.s, { at: a.f.at(m(u), m(at - v * 0.1)), y: a.y0 + m(o.topM + 2.25), yaw: outward(a, v), heightM: 2.9, pose: "draped", body: o.statue, drapery: o.statue });
}

/** The beam along both faces: architrave, frieze and a projecting cornice over a row of teeth. */
function beam(a: Arch, halfU: number, halfV: number, h: number): void {
  a.block(0, 0, h, halfU * 2 + 0.16, halfV * 2 + 0.16, 0.95, a.body);
  a.block(0, 0, h + 0.36, halfU * 2 + 0.26, halfV * 2 + 0.26, 0.1, a.trim);
  a.block(0, 0, h + 0.95, halfU * 2 + 0.75, halfV * 2 + 0.75, 0.4, a.trim);
  const n = Math.floor((halfU * 2) / 0.6);
  for (const v of SIDES) for (let i = 0; i <= n; i++) chip(a, v, halfV, -halfU + (i * halfU * 2) / n, h + 0.76, 0.24, 0.33, 0.19, a.trim, true);
}

/** A flat carved shape on face `v`: points in metres from the middle of an arch, mirrored on its far side by `e`. */
function carving(a: Arch, v: Side, planeV: number, u: number, e: Side, points: readonly Point2[], paint: Material, light: number): void {
  a.s.face(points.map(([du, h]): Point3 => {
    const [x, z] = a.f.at(m(u + e * du), m(v * planeV));
    return [x, a.y0 + m(h), z];
  }), paint, light);
}

/** Winged victories flying along the curve in the corners over an arch, a trophy in hand, and its carved keystone. */
function victories(a: Arch, v: Side, faceV: number, u: number, halfM: number, springM: number): void {
  const k = halfM / 3, on = (deg: number, out: number): Point2 => {
    const t = (deg * Math.PI) / 180, r = halfM + 0.72 + out * k;
    return [r * Math.cos(t), springM + r * Math.sin(t)];
  };
  a.block(u, v * (faceV + 0.16), springM + halfM - 0.1, 0.3 + 0.32 * k, 0.42, 0.5 + 0.65 * k, a.trim);
  for (const e of SIDES) {
    const shape = (out: number, paint: Material, light: number, ...points: Point2[]): void => carving(a, v, faceV + out, u, e, points, paint, light);
    shape(0.1, a.shade, 0.92, on(52, 0.5), on(63, 0.6), on(60, 1.5), on(50, 1.95), on(43, 1.75), on(46, 1.1));
    shape(0.14, a.trim, 0.98, on(24, 0.05), on(28, 0.5), on(42, 0.72), on(55, 0.66), on(56, 0.12), on(40, 0.02));
    shape(0.18, a.body, 1, on(30, 0.12), on(44, 0.5), on(57, 0.6), on(65, 0.55), on(65, 0.2), on(52, 0.14));
    shape(0.2, a.trim, 1, on(66, 0.3), on(66.5, 0.55), on(69, 0.68), on(71.5, 0.56), on(71.5, 0.32), on(69, 0.2));
    shape(0.2, a.trim, 0.94, on(62, 0.56), on(74, 0.9), on(76, 1.35), on(74, 1.36), on(71.5, 1), on(60, 0.7));
  }
}

/** Arch of Constantine (dedicated AD 315): 25.7 by 7.4 m and 21 m tall, three bays (6.5 and 3.4 m wide). */
export function drawArchOfConstantine(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const a = archOf(s, map, b), { block, p } = a, U = a.f.halfU * CITY_UNIT, V = a.f.halfV * CITY_UNIT;
  const main = 13.4, middle = U * 0.24, side = U * 0.14, sideAt = U * 0.58, springs = { middle: 11.45 - middle, side: 7.4 - side };
  const pavonazzetto = ancientPaint("whiteMarble", "#cbbfc4");
  for (const e of SIDES) {
    for (const [from, to] of [[middle, sideAt - side], [sideAt + side, U]] as const) pier(map, a, Math.min(e * from, e * to), Math.max(e * from, e * to), V, main, from === middle ? [springs.side, springs.middle] : [springs.side]);
    archThrough(s, a.f, a.y0, e * sideAt, side, springs.side, main, V * 2, a.body, a.trim, { ring: 0.45 });
  }
  archThrough(s, a.f, a.y0, 0, middle, springs.middle, main, V * 2, a.body, a.trim, { ring: 0.7 });
  beam(a, U, V, main);
  // The attic: four fields between the Dacians, the dedication in the middle, a crowning cornice.
  const atticFoot = main + 1.35, atticTop = 21;
  block(0, 0, atticFoot, U * 1.95, V * 1.86, atticTop - atticFoot - 0.6, a.body);
  block(0, 0, atticFoot, U * 1.97, V * 1.92, 0.55, a.trim);
  block(0, 0, atticTop - 0.6, U * 2.02, V * 2.02, 0.6, a.trim);
  const face = V * 0.93, columnsAt = [U * 0.34, U * 0.86];
  for (const v of SIDES) {
    for (const e of SIDES) {
      for (const at of columnsAt) standingColumn(map, a, v, V, e * at, { out: 0.62, pedestalM: 3.2, topM: main, r: 0.44, shaft: ONE_BLOCK.giallo, statue: pavonazzetto });
      victories(a, v, V, e * sideAt, side, springs.side - 0.15);
      carvedRow(a, v, V, e * sideAt - side - 0.75, e * sideAt + side + 0.75, 8.75, 1.05);
      // Two roundels of Hadrian's hunts over each side bay, on a field of porphyry.
      panel(a, v, V, e * sideAt, 10.15, side * 2 + 2.05, 2.6, ONE_BLOCK.porphyry);
      for (const d of SIDES) {
        roundel(a, v, V + 0.02, e * sideAt + d * 1.37, 11.45, 1.18);
        const u = e * U * 0.6 + d * 1.45;
        panel(a, v, face, u, atticFoot + 1, 2.3, 3.5, a.shade);
        carvedGroup(a, v, face, u, atticFoot + 1.05, 2, 3.3, (v + d + e + 3) | 0);
      }
    }
    victories(a, v, V, 0, middle, springs.middle);
    panel(a, v, face, 0, atticFoot + 0.95, U * 0.56, 3.6, a.body);
    dedication(a, v, face + 0.03, atticFoot + 4.25, ["IMP CAES FL CONSTANTINO", "MAXIMO P F AVGVSTO SPQR", "INSTINCTV DIVINITATIS", "MENTIS MAGNITVDINE", "ARCVM TRIVMPHIS", "INSIGNEM DICAVIT"], 0.05, p.bronze);
  }
  const [x, z] = a.f.at(0, 0);
  ancientQuadriga(s, [x, z], a.y0 + m(atticTop), a.f.yaw + Math.PI / 2, 1.25, p.gilt);
  return a.y0 + ARCH_CONSTANTINE_TOP;
}

/** The arches over the Via Lata: Diocletian's Arcus Novus (AD 293) under a gilt chariot, and the Arch of Claudius
 *  (AD 51 to 52), a decorated bay of the Aqua Virgo with its channel on top. */
export function drawViaLataArch(s: CitySolids, map: CityMap, b: MapBuilding, aqueduct = false): number {
  const a = archOf(s, map, b), { block, p } = a, U = a.f.halfU * CITY_UNIT, V = a.f.halfV * CITY_UNIT * 0.88;
  const main = 10.2, half = U * 0.34, spring = 9.1 - half, out = 0.4, atticFoot = main + 1.35, atticTop = 14.7;
  for (const e of SIDES) pier(map, a, Math.min(e * half, e * U), Math.max(e * half, e * U), V, main, [spring]);
  archThrough(s, a.f, a.y0, 0, half, spring, main, V * 2, a.body, a.trim, { ring: 0.55 });
  beam(a, U, V, main);
  block(0, 0, atticFoot, U * 1.95, V * 1.86, atticTop - atticFoot - 0.45, a.body);
  block(0, 0, atticTop - 0.45, U * 2.02, V * 2.02, 0.45, a.trim);
  for (const v of SIDES) {
    victories(a, v, V, 0, half, spring);
    for (const e of SIDES) {
      for (const at of [0.53, 0.92]) standingColumn(map, a, v, V, e * U * at, { out, pedestalM: 2.3, topM: main, r: 0.31, shaft: aqueduct ? p.trav : ONE_BLOCK.giallo });
      const u = e * U * 0.725;
      panel(a, v, V, u, 3.1, 1.6, 3, a.shade);
      carvedGroup(a, v, V, u, 3.15, 1.5, 2.8, aqueduct ? 1 : e + 1);
      panel(a, v, V, u, 7.2, 1.6, 1.6, a.shade);
      carvedRow(a, v, V, u - 0.75, u + 0.75, 7.3, 1.4);
      chip(a, v, V * 0.93, e * U * 0.7, atticFoot + 0.4, U * 0.5, 0.06, 1.75, a.shade);
      carvedRow(a, v, V * 0.93 + 0.06, e * U * 0.7 - U * 0.22, e * U * 0.7 + U * 0.22, atticFoot + 0.5, 1.5);
    }
    dedication(a, v, V * 0.93 + 0.02, atticFoot + 2.2, aqueduct ? ["TI CLAVDIO CAESARI", "AVGVSTO GERMANICO", "SPQR REGES BRITAN"] : ["DIOCLETIANO ET", "MAXIMIANO AVGG", "VOTIS X ET XX"], 0.05, p.bronze);
  }
  const [x, z] = a.f.at(0, 0);
  if (!aqueduct) return ancientQuadriga(s, [x, z], a.y0 + m(atticTop), a.f.yaw + Math.PI / 2, 1.35, p.gilt);
  // The covered channel of the Aqua Virgo runs on over the arch.
  block(0, 0, atticTop, U * 2.06, 2.6, 1.7, p.trav);
  block(0, 0, atticTop + 1.7, U * 2.06, 3, 0.25, p.trav);
  return a.y0 + m(atticTop + 2.1);
}
