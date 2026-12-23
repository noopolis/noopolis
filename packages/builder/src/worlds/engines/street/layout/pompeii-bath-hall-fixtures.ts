// Fittings of Pompeian bath halls, placed in the oriented rectangle of an excavated room outline.
// Attested forms (Mau 1899, ch. XXVII to XXIX, Figs. 86 to 95): benches and clothes niches in the apodyterium, the round
// domed frigidarium with four niches, the alveus at one end of the caldarium and the labrum in an apse at the other.
// Sizes and the exact set per room are reconstructed from the room outline.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { drawApodyteriumNiches, drawPraefurniumCore, type WorkBridge } from "./pompeii-work-leisure-kit.ts";
import { rectPoint, ringAreaM2, wallRuns, type Door, type OrientedRect, type Ring } from "./pompeii-bath-hall-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

type Painter = (br: WorkBridge, m: CitySolids, r: OrientedRect, ring?: Ring, doors?: readonly Door[]) => void;
const at = (r: OrientedRect, u: number, v: number): [number, number] => rectPoint(r, u, v);

/** [attested] Benches along both long walls (Mau ch. XXVII) and, where `niches`, the clothes niches above them. They stop
 *  at the doorways, and with `basin` at the cold basin that takes up the middle of the room beside them. */
export const apodyteriumFittings = (niches: boolean, basin = false): Painter => (br, m, r, _ring, doors) => {
  const run = Math.max(1.6, r.longM - 1.5), pool = basin ? coldBasinSpan(r) : undefined;
  for (const side of [-1, 1] as const) for (const [u0, u1] of wallRuns(r, side, run / 2, doors, pool)) {
    const [x, z] = at(r, (u0 + u1) / 2, side * (r.shortM / 2 - 0.45));
    br.box(m, x, z, u1 - u0, 0.42, 0.46, r.yaw, C.travertine, 0.02);
    br.box(m, x, z, u1 - u0, 0.06, 0.52, r.yaw, C.marble, 0.44);
  }
  // The niches' own axis runs the other way along the wall.
  if (niches) drawApodyteriumNiches(br, m, r.cx, r.cz, r.yaw + Math.PI / 2, r.shortM, r.longM, (side, half) => wallRuns(r, side, half, doors).map(([a, b]) => [-b, -a]));
  else for (const side of [-1, 1] as const) for (const [u0, u1] of wallRuns(r, side, run / 2, doors, pool)) {
    // [reconstructed] Forum Baths: no niches (Mau ch. XXVIII), so timber shelves or lockers stand on the wall.
    const [x, z] = at(r, (u0 + u1) / 2, side * (r.shortM / 2 - 0.3));
    br.box(m, x, z, u1 - u0, 0.08, 0.34, r.yaw, C.timber, 1.5);
    br.box(m, x, z, u1 - u0, 0.08, 0.34, r.yaw, C.timber, 1.95);
  }
};

const coldBasinSpan = (r: OrientedRect): readonly [number, number] => {
  const half = Math.min(3.4, r.longM * 0.4) / 2 + 0.15;
  return [r.longM * 0.22 - half, r.longM * 0.22 + half];
};

/** [attested] A basin for cold baths in the dressing room (Central Baths, Mau ch. XXIX; Forum women's room 2, ch. XXVIII). */
export const coldBasinFittings: Painter = (br, m, r) => {
  const [x, z] = at(r, r.longM * 0.22, 0);
  const w = Math.min(3.4, r.longM * 0.4), d = Math.min(2.6, r.shortM * 0.45);
  br.box(m, x, z, w, 0.62, d, r.yaw, C.marble, 0.02);
  br.box(m, x, z, w - 0.5, 0.06, d - 0.5, r.yaw, C.water, 0.58);
};

/** [attested] The round domed frigidarium with its marble-lined basin and four niches (Mau ch. XXVII, XXVIII). */
export const frigidariumFittings = (ring: Ring): Painter => (br, m, r) => {
  const rad = Math.sqrt(ringAreaM2(ring) / Math.PI);
  br.lathe(m, r.cx, r.cz, [[rad * 0.62, 0.02], [rad * 0.62, 0.48], [rad * 0.55, 0.5], [rad * 0.55, 0.12]], 18, C.marble);
  br.lathe(m, r.cx, r.cz, [[rad * 0.54, 0.4], [rad * 0.54, 0.43], [0, 0.43]], 18, C.water);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const [x, z] = at({ ...r, yaw: 0 }, Math.cos(a) * (rad - 0.5), Math.sin(a) * (rad - 0.5));
    br.box(m, x, z, 0.9, 1.7, 0.3, a + Math.PI / 2, C.plaster, 0.02);
  }
};

/** Tepidarium: benches and, where `brazier`, the bronze brazier of Vaccula (Forum Baths, Mau ch. XXVIII). */
export const tepidariumFittings = (opts: { brazier: boolean; basin: boolean }): Painter => (br, m, r, _ring, doors) => {
  for (const side of [-1, 1] as const) for (const [u0, u1] of wallRuns(r, side, Math.max(1.4, r.longM - 1.8) / 2, doors)) {
    const [x, z] = at(r, (u0 + u1) / 2, side * (r.shortM / 2 - 0.5));
    br.box(m, x, z, u1 - u0, 0.42, 0.44, r.yaw, C.travertine, 0.02);
  }
  if (opts.brazier) {
    // [attested] Bronze brazier and benches given by Vaccula, bench feet carved as hooves (Mau ch. XXVIII).
    const [x, z] = at(r, -r.longM * 0.36, 0);
    br.box(m, x, z, 0.8, 0.5, Math.min(2.2, r.shortM - 1.6), r.yaw, C.bronze, 0.02);
    br.box(m, x, z, 0.62, 0.1, Math.min(1.9, r.shortM - 1.9), r.yaw, "#2a211c", 0.5);
  }
  if (opts.basin) {
    // [attested] The large later bath basin at the end of the Stabian men's tepidarium (Mau ch. XXVII).
    const [x, z] = at(r, r.longM * 0.34, 0);
    br.box(m, x, z, r.longM * 0.3, 0.62, r.shortM - 1.2, r.yaw, C.marble, 0.02);
    br.box(m, x, z, r.longM * 0.3 - 0.5, 0.06, r.shortM - 1.7, r.yaw, C.water, 0.58);
  }
  // Wall niches with Atlantes between them (Forum tepidarium, Mau ch. XXVIII), shown as pillars between recesses.
  const count = Math.max(3, Math.floor((r.longM - 2) / 1.4));
  for (const side of [-1, 1] as const) for (let i = 0; i < count; i++) {
    const u = -r.longM / 2 + 1 + (i * (r.longM - 2)) / (count - 1);
    if (!wallRuns(r, side, r.longM / 2, doors).some(([a, b]) => u >= a && u <= b)) continue;
    const [x, z] = at(r, u, side * (r.shortM / 2 - 0.22));
    br.box(m, x, z, 0.34, 1.1, 0.3, r.yaw, C.terracotta, 1.2);
  }
};

/** [attested] Caldarium: alveus at one end, schola with the labrum at the other (Mau ch. XXVII, XXVIII). */
export const caldariumFittings = (opts: { heater: boolean }): Painter => (br, m, r) => {
  const [ax, az] = at(r, -r.longM / 2 + 1.1, 0);
  br.box(m, ax, az, 2.0, 0.58, r.shortM - 1.0, r.yaw, C.marble, 0.02);
  br.box(m, ax, az, 1.4, 0.06, r.shortM - 1.6, r.yaw, C.water, 0.54);
  if (opts.heater) br.lathe(m, ...at(r, -r.longM / 2 + 0.45, 0), [[0.34, 0.6], [0.36, 1.1], [0.3, 1.5], [0, 1.55]], 12, C.bronze);
  const [lx, lz] = at(r, r.longM / 2 - 1.15, 0);
  br.lathe(m, lx, lz, [[0.4, 0.02], [0.22, 0.28], [0.58, 0.9], [0.6, 0.98], [0.52, 0.98], [0.5, 0.92]], 20, C.marble);
  br.oval(m, lx, lz, 0.5, 0.5, C.water, 0.94, 20);
};

/** [attested] Furnace room: three cylindrical tanks for hot, lukewarm and cold water (Mau ch. XXVII, XXVIII). */
export const furnaceFittings: Painter = (br, m, r) => {
  drawPraefurniumCore(br, m, r.cx, r.cz, r.yaw, Math.min(r.longM - 0.8, 4.8), Math.min(r.shortM - 0.6, 3.4), false);
};

/** Pilae of the hollow floor seen where the floor is cut open (Mau ch. XXVII: hollow floors and walls). */
export function openHypocaust(br: WorkBridge, m: CitySolids, r: OrientedRect, mat: Material = C.brickDark): void {
  const cols = Math.max(2, Math.min(6, Math.floor((r.longM - 0.8) / 1.0))), rows = Math.max(2, Math.min(4, Math.floor((r.shortM - 0.8) / 1.0)));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const [x, z] = at(r, -r.longM / 2 + 0.7 + (i * (r.longM - 1.4)) / Math.max(1, cols - 1), -r.shortM / 2 + 0.7 + (j * (r.shortM - 1.4)) / Math.max(1, rows - 1));
    br.box(m, x, z, 0.28, 0.6, 0.28, r.yaw, mat, 0.02);
    br.box(m, x, z, 0.4, 0.05, 0.4, r.yaw, C.terracotta, 0.62);
  }
}

export const FLOOR_FOR: Readonly<Record<string, Material>> = {
  apodyterium: C.marbleShade, womens: "#b87a60", tepidarium: C.plaster, caldarium: C.mosaicLight,
  frigidarium: C.marble, service: C.tuff, plain: C.travertine, shop: C.limestone,
};


