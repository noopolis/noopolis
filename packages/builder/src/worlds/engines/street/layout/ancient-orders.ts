// Generic classical orders, column rows and ribbed pediment roofs (CitySolids, layout layer: no three.js, no city names).
// Shared across ancient Mediterranean cities; callers pass all material colours through AncientLook.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { facing, landmarkFrame, lathe, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { AncientOrder } from "./ancient-order-type.ts";
import { drawStyledColumn } from "./ancient-column-draw.ts";
import { columnLook, noteColumn } from "./ancient-column-style.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export type { AncientOrder } from "./ancient-order-type.ts";

export interface AncientLook {
  wall: string;
  brick: string;
  stone: string;
  marble: string;
  trim: string;
  roof: string;
  roofRib: string;
  timber: string;
  shutter: string;
  dark: string;
  gold: string;
  sand: string;
  water: string;
  lamp?: string;
  foliage?: string;
}

export interface AncientPedimentOptions {
  roof: Material;
  rib: Material;
  gable: Material;
  tympanum: Material;
  gold?: Material;
  acroteria?: boolean;
  eaveOverhang?: number;
  gableOverhang?: number;
  /** Run the gable ridge along the footprint's shorter axis (for wide shallow pronaos porticoes like the Pantheon). */
  ridgeAlongShort?: boolean;
}

const m2u = (metres: number): number => metres / CITY_UNIT;

/** Axis-aligned rectangle inside a landmark frame's local (u, v) coordinates. */
export function subRect(f: LandmarkFrame, u0: number, u1: number, v0: number, v1: number): Point2[] {
  return [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
}

/** Tapered classical column with round 10-sided shaft, flared echinus/bell capital and abacus. */
export function ancientColumn(
  m: CitySolids,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  order: AncientOrder,
  shaft: Material,
  capColor: Material = shaft,
  yaw = 0,
): void {
  noteColumn(order);
  const look = columnLook(order);
  if (look) return drawStyledColumn(m, x, y, z, r, h, order, look, shaft, capColor, yaw, CITY_UNIT);
  const capH = order === "corinthian" ? Math.min(r * 1.55, h * 0.14) : Math.min(r * 1.1, h * 0.11);
  const abH = order === "corinthian" ? capH * 0.32 : capH * 0.42;
  const topY = y + h;
  const neckY = topY - capH;
  const capTop = topY - abH;
  const footR = order === "doric" ? r * 1.02 : r * 1.08;
  const bellR = r * (order === "corinthian" ? 1.24 : order === "ionic" ? 1.1 : 1.12);
  const profile: [number, number][] = [[footR, y], [r * 0.83, neckY], [bellR, capTop]];
  lathe(m, x, z, profile, 10, shaft);
  const abW = order === "ionic" ? r * 2.45 : order === "corinthian" ? r * 2.4 : r * 2.22;
  m.box(x, capTop, z, abW, abH, order === "ionic" ? r * 1.82 : abW, capColor, yaw);
}

/** Evenly spaced row of freestanding classical columns from world point a to b. */
export function ancientColumnRow(
  m: CitySolids,
  a: Point2,
  b: Point2,
  count: number,
  y: number,
  h: number,
  r: number,
  order: AncientOrder,
  shaft: Material,
  capColor: Material = shaft,
  yaw?: number,
): void {
  const n = Math.max(2, count);
  const angle = yaw ?? Math.atan2(b[1] - a[1], b[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    ancientColumn(m, a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, r, h, order, shaft, capColor, angle);
  }
}

/**
 * Low-pitched classical pedimented roof with overhanging eaves, raised cover-tile ribs (imbrices/kalypteres),
 * ridge spine, overhanging raking cornices, recessed shaded tympanum and optional acroteria.
 */
export function ancientPedimentRoof(
  m: CitySolids,
  ring: readonly Point2[],
  eave: number,
  rise: number,
  opts: AncientPedimentOptions,
): number {
  const raw = landmarkFrame(ring);
  const f = opts.ridgeAlongShort
    ? {
      cx: raw.cx, cz: raw.cz,
      u: raw.v, v: [-raw.u[0], -raw.u[1]] as Point2,
      halfU: raw.halfV, halfV: raw.halfU,
      yaw: raw.yaw + Math.PI / 2,
      at: (u: number, v: number): Point2 => [raw.cx + raw.v[0] * u - raw.u[0] * v, raw.cz + raw.v[1] * u - raw.u[1] * v],
    }
    : raw;
  const eaveOver = opts.eaveOverhang ?? Math.min(m2u(0.75), f.halfV * 0.12);
  const gableOver = opts.gableOverhang ?? Math.min(m2u(0.6), f.halfU * 0.08);
  const recess = Math.min(m2u(0.65), f.halfU * 0.08);
  const hs = f.halfU + gableOver, ht = f.halfV + eaveOver;
  const rakingH = Math.min(m2u(0.4), rise * 0.17);
  const p3 = (u: number, v: number, y: number): Point3 => {
    const [x, z] = f.at(u, v);
    return [x, y, z];
  };
  const slopeLen = Math.hypot(ht, rise) || 1;
  for (const side of [-1, 1] as const) {
    const light = facing([f.v[0] * side * (rise / slopeLen), f.v[1] * side * (rise / slopeLen)]);
    m.face([p3(-hs, side * ht, eave), p3(hs, side * ht, eave), p3(hs, 0, eave + rise), p3(-hs, 0, eave + rise)], opts.roof, 0.88 + 0.12 * light);
    m.face([p3(-hs, side * ht, eave - m2u(0.24)), p3(hs, side * ht, eave - m2u(0.24)), p3(hs, side * ht, eave + m2u(0.1)), p3(-hs, side * ht, eave + m2u(0.1))], opts.gable, light);
  }
  const ribCount = Math.min(22, Math.max(5, Math.round((hs * 2) / m2u(2.6))));
  const ribW = Math.min(m2u(0.22), (hs * 2) / (ribCount * 4));
  const ribLift = m2u(0.12);
  for (let i = 1; i < ribCount; i++) {
    const su = -hs + (i / ribCount) * (hs * 2);
    for (const side of [-1, 1] as const) {
      m.face(
        [p3(su - ribW, side * ht, eave + ribLift), p3(su + ribW, side * ht, eave + ribLift),
          p3(su + ribW, 0, eave + rise + ribLift), p3(su - ribW, 0, eave + rise + ribLift)],
        opts.rib,
        side > 0 ? 0.96 : 0.84,
      );
    }
  }
  m.box(f.cx, eave + rise - m2u(0.04), f.cz, hs * 2, m2u(0.3), m2u(0.42), opts.rib, f.yaw);
  for (const sign of [-1, 1] as const) {
    const outerU = sign * hs, tympU = sign * (f.halfU - recess);
    const tympV = Math.max(f.halfV * 0.65, f.halfV - m2u(0.55));
    const tympTop = eave + Math.max(0.18, rise - rakingH * 1.15);
    const light = facing([f.u[0] * sign, f.u[1] * sign]);
    m.face([p3(tympU, -f.halfV, eave), p3(tympU, f.halfV, eave), p3(tympU, 0, eave + rise)], opts.gable, light * 0.92);
    m.face([p3(outerU, -ht, eave), p3(outerU, ht, eave), p3(tympU, f.halfV, eave), p3(tympU, -f.halfV, eave)], opts.gable, 0.94);
    m.face([p3(tympU + sign * 0.03, -tympV, eave + 0.04), p3(tympU + sign * 0.03, tympV, eave + 0.04), p3(tympU + sign * 0.03, 0, tympTop)], opts.tympanum, light * 0.78);
    for (const side of [-1, 1] as const) {
      const eOut = p3(outerU, side * ht, eave), aOut = p3(outerU, 0, eave + rise);
      const eIn = p3(tympU, side * ht, eave), aIn = p3(tympU, 0, eave + rise);
      const eTop = p3(outerU, side * ht, eave + rakingH), aTop = p3(outerU, 0, eave + rise + rakingH);
      const eInTop = p3(tympU, side * ht, eave + rakingH), aInTop = p3(tympU, 0, eave + rise + rakingH);
      m.face([eOut, aOut, aTop, eTop], opts.gable, light);
      m.face([eIn, eOut, aOut, aIn], opts.tympanum, 0.65);
      m.face([eTop, aTop, aInTop, eInTop], opts.gable, 0.98);
    }
    if (opts.acroteria && opts.gold) {
      const apexH = Math.min(m2u(2.0), rise * 0.48);
      const [ax, az] = f.at(outerU - sign * m2u(0.2), 0);
      m.box(ax, eave + rise + rakingH, az, m2u(0.75), apexH, m2u(0.95), opts.gold, f.yaw);
      for (const side of [-1, 1] as const) {
        const [cx, cz] = f.at(outerU - sign * m2u(0.2), side * (ht - m2u(0.3)));
        m.box(cx, eave + rakingH, cz, m2u(0.45), apexH * 0.55, m2u(0.5), opts.gold, f.yaw);
      }
    }
  }
  return eave + rise + rakingH + (opts.acroteria ? Math.min(m2u(2.0), rise * 0.48) : 0);
}
