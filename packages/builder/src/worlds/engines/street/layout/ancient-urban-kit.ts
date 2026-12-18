// Classical urban architecture for place buildings: Attic oikos/ergasterion (c. 400 BC) and Roman insula/domus (AD 320).
// Layout layer: pure CitySolids, zero three.js, zero DOM.
import {
  illuminated, type CitySolids, type Material, earClip, inFootprint, keyhole, orientedBox, ringArea,
} from "../../../shared/layout/index.ts";
import { ancientColumn, ancientDomedHall, ancientPodiumTemple, ancientTholosTemple, type AncientLook } from "./ancient-building-kit.ts";
import { facing, retainingPlinth } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ancientFinishes } from "./ancient-finishes.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { drawRidgeRoof, ridgeOver } from "./city-map-roofs.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export type AncientDomesticStyle = "attic" | "roman";
export const ancientDomesticStyle = (city: string): AncientDomesticStyle => (city === "athens" ? "attic" : "roman");

const m2u = (metres: number): number => metres / CITY_UNIT;
const OUT = 0.024;
const STOREY = 1.18;
const GROUND_STOREY = 1.55;
const INSULA_MIN_H = 4.2;

function hash(seed: number, a: number, b: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 73856093) ^ Math.imul(a + 37, 19349663) ^ Math.imul(b + 13, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

/** Builds an AncientLook palette from a city's resolved wall, roof and trim colours. */
export function ancientLookFromColors(wall: string, roof: string, trim: string): AncientLook {
  return {
    wall, brick: "#b66848", stone: "#b9ae98", marble: "#ede5d6", trim, roof, roofRib: "#8c422a",
    timber: "#6e4b30", shutter: "#5a3c26", dark: "#261c15", gold: "#cfa042", sand: "#cbb896", water: "#5a8e8c", foliage: "#5f7b4b",
  };
}

function quadOn(
  m: CitySolids, at: Point2, u: Point2, n: Point2, out: number,
  x0: number, x1: number, y0: number, y1: number, paint: Material,
): void {
  const p = (x: number, y: number): Point3 => [at[0] + u[0] * x + n[0] * out, y, at[1] + u[1] * x + n[1] * out];
  m.face([p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], paint);
}

function archedOpening(
  m: CitySolids, at: Point2, u: Point2, n: Point2, y0: number, y1: number, hw: number,
  trim: Material, glass: Material, shutter: Material | undefined,
): void {
  const f = 0.055;
  const drawArch = (w: number, bot: number, top: number, out: number, paint: Material): void => {
    const spring = Math.max(bot + 0.05, top - w);
    const p = (x: number, y: number): Point3 => [at[0] + u[0] * x + n[0] * out, y, at[1] + u[1] * x + n[1] * out];
    const pts: Point3[] = [p(-w, bot), p(w, bot), p(w, spring)];
    for (let s = 1; s < 4; s++) { const a = (s / 4) * (Math.PI / 2); pts.push(p(w * Math.cos(a), spring + w * Math.sin(a))); }
    pts.push(p(0, top));
    for (let s = 3; s > 0; s--) { const a = (s / 4) * (Math.PI / 2); pts.push(p(-w * Math.cos(a), spring + w * Math.sin(a))); }
    pts.push(p(-w, spring));
    m.face(pts, paint);
  };
  drawArch(hw, y0, y1, OUT, trim);
  drawArch(Math.max(0.06, hw - f), y0 + f * 0.5, y1 - f, OUT + 0.01, glass);
  if (shutter) {
    const sw = Math.max(0.06, hw - f);
    quadOn(m, at, u, n, OUT + 0.016, -sw, -sw * 0.25, y0 + 0.04, y1 - hw * 0.65, shutter);
    quadOn(m, at, u, n, OUT + 0.016, sw * 0.25, sw, y0 + 0.04, y1 - hw * 0.65, shutter);
  }
}

/** Trabeated (post-and-lintel) shop or workshop opening for Classical Athens ergasteria and flat-lintel Roman tabernae. */
function trabeatedOpening(
  m: CitySolids, at: Point2, u: Point2, n: Point2, y0: number, y1: number, hw: number,
  frame: Material, lintel: Material, inside: Material, shutter: Material | undefined,
): void {
  const f = 0.05;
  quadOn(m, at, u, n, OUT, -hw, hw, y0, y1, frame);
  quadOn(m, at, u, n, OUT + 0.008, -hw + f, hw - f, y0 + 0.02, y1 - f, inside);
  quadOn(m, at, u, n, OUT + 0.016, -hw - 0.06, hw + 0.06, y1 - 0.02, y1 + 0.07, lintel);
  if (shutter) {
    const sw = Math.max(0.06, hw - f);
    quadOn(m, at, u, n, OUT + 0.014, -sw, -sw * 0.3, y0 + 0.04, y1 - f, shutter);
  }
}

function shutteredWindow(
  m: CitySolids, at: Point2, u: Point2, n: Point2, y0: number, y1: number, hw: number,
  trim: Material, glass: Material, shutter: Material, closed: boolean,
): void {
  const f = 0.045;
  quadOn(m, at, u, n, OUT, -hw, hw, y0, y1, trim);
  quadOn(m, at, u, n, OUT + 0.008, -hw + f, hw - f, y0 + f, y1 - f, closed ? shutter : glass);
  quadOn(m, at, u, n, OUT + 0.014, -hw - 0.05, hw + 0.05, y0 - 0.06, y0, trim);
  quadOn(m, at, u, n, OUT + 0.014, -hw - 0.04, hw + 0.04, y1, y1 + 0.055, trim);
  if (!closed) {
    const sw = Math.min(hw * 0.85, 0.14);
    quadOn(m, at, u, n, OUT + 0.012, -hw - sw, -hw - 0.01, y0 + 0.02, y1 - 0.02, shutter);
    quadOn(m, at, u, n, OUT + 0.012, hw + 0.01, hw + sw, y0 + 0.02, y1 - 0.02, shutter);
  }
}

/** Projecting 3D balcony (maenianum) with travertine corbel brackets and timber railing along a Roman insula facade. */
function drawMaenianum(
  m: CitySolids, a: Point2, b: Point2, n: Point2, y: number,
  timber: Material, shutter: Material, corbel: Material,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1.6) return;
  const ux = dx / len, uz = dz / len, yaw = Math.atan2(uz, ux);
  const w = Math.min(len - 0.5, Math.max(1.1, len * 0.72));
  const depth = 0.34;
  const cx = (a[0] + b[0]) / 2 + n[0] * (depth * 0.5), cz = (a[1] + b[1]) / 2 + n[1] * (depth * 0.5);
  m.box(cx, y, cz, w, 0.09, depth, timber, yaw);
  const railX = (a[0] + b[0]) / 2 + n[0] * (depth - 0.03), railZ = (a[1] + b[1]) / 2 + n[1] * (depth - 0.03);
  m.box(railX, y + 0.32, railZ, w, 0.06, 0.05, shutter, yaw);
  const posts = Math.max(2, Math.round(w / 0.65) + 1);
  for (let i = 0; i < posts; i++) {
    const t = -w * 0.46 + (i / (posts - 1)) * w * 0.92;
    m.box(railX + ux * t, y + 0.08, railZ + uz * t, 0.055, 0.28, 0.055, timber, yaw);
    if (i === 0 || i === posts - 1 || i % 2 === 0) {
      m.box(cx + ux * t, y - 0.14, cz + uz * t, 0.08, 0.14, depth * 0.88, corbel, yaw);
    }
  }
}

/** Projecting terracotta-tiled shopfront hood above Roman ground-floor tabernae. */
function drawTabernaAwning(
  m: CitySolids, a: Point2, b: Point2, n: Point2, y: number, roof: Material, timber: Material,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1.5) return;
  const ux = dx / len, uz = dz / len, pad = Math.min(0.28, len * 0.1);
  const ax = a[0] + ux * pad, az = a[1] + uz * pad, bx = b[0] - ux * pad, bz = b[1] - uz * pad;
  const depth = 0.36;
  const p0: Point3 = [ax, y + 0.12, az], p1: Point3 = [bx, y + 0.12, bz];
  const p2: Point3 = [bx + n[0] * depth, y, bz + n[1] * depth], p3: Point3 = [ax + n[0] * depth, y, az + n[1] * depth];
  m.face([p0, p1, p2, p3], roof, 0.92);
  m.face([p3, p2, [p2[0], y - 0.06, p2[2]], [p3[0], y - 0.06, p3[2]]], timber, facing(n));
}

/** Classical Athenian stone herm pillar tucked flush against the wall beside an oikos doorway. */
function drawHermPillar(m: CitySolids, at: Point2, n: Point2, y: number, stone: Material, marble: Material): void {
  const hx = at[0] + n[0] * 0.13, hz = at[1] + n[1] * 0.13;
  const yaw = Math.atan2(n[1], n[0]);
  m.box(hx, y, hz, 0.18, 0.08, 0.18, stone, yaw);
  m.box(hx, y + 0.08, hz, 0.12, 0.56, 0.11, marble, yaw);
  m.box(hx, y + 0.64, hz, 0.14, 0.14, 0.13, marble, yaw);
}

/** Courtyard interior: Attic aule (packed earth/limestone, north pastas porch, wellhead, altar) or Roman peristyle. */
function drawCourtyard(
  m: CitySolids, hole: readonly Point2[], floorY: number, eaveY: number,
  look: AncientLook, isHouse: boolean, style: AncientDomesticStyle,
): void {
  const area = hole.length >= 3 ? Math.abs(ringArea(hole)) : 0;
  if (area < 4) return;
  let cx = 0, cz = 0;
  for (const [x, z] of hole) { cx += x / hole.length; cz += z / hole.length; }
  const colH = Math.min(m2u(3.6), Math.max(m2u(2.1), (eaveY - floorY) * 0.62));
  const inset = Math.min(0.65, Math.sqrt(area) * 0.14);
  const inner: Point2[] = hole.map(([x, z]) => {
    const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
    return [x + (dx / d) * inset, z + (dz / d) * inset];
  });
  const courtPaint = style === "attic" ? look.sand : (isHouse ? look.stone : look.sand);
  for (const [a, b, c] of earClip(hole)) m.face([[a[0], floorY + 0.03, a[1]], [b[0], floorY + 0.03, b[1]], [c[0], floorY + 0.03, c[1]]], courtPaint, 0.96);
  if (style === "attic") {
    if (isHouse && area > 6) {
      m.box(cx, floorY + 0.04, cz, 0.42, 0.28, 0.34, look.stone, 0);
      m.box(cx, floorY + 0.32, cz, 0.48, 0.06, 0.4, look.marble, 0);
      const wx = cx + Math.min(0.75, Math.sqrt(area) * 0.16), wz = cz + Math.min(0.45, Math.sqrt(area) * 0.1);
      m.box(wx, floorY + 0.04, wz, 0.36, 0.26, 0.36, look.stone, 0);
      m.box(wx, floorY + 0.26, wz, 0.24, 0.05, 0.24, look.dark, 0);
    }
    let northIdx = 0, minZ = Infinity;
    for (let i = 0; i < inner.length; i++) {
      const midZ = (inner[i]![1] + inner[(i + 1) % inner.length]![1]) * 0.5;
      if (midZ < minZ) { minZ = midZ; northIdx = i; }
    }
    const a = inner[northIdx]!, b = inner[(northIdx + 1) % inner.length]!, oa = hole[northIdx]!, ob = hole[(northIdx + 1) % hole.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len >= 0.7) {
      const yaw = Math.atan2(dz, dx), cols = Math.max(2, Math.min(5, Math.round(len / m2u(2.6)) + 1));
      for (let k = 0; k < cols; k++) {
        const t = k / (cols - 1), px = a[0] + dx * t, pz = a[1] + dz * t;
        m.box(px, floorY + 0.04, pz, 0.16, 0.1, 0.16, look.stone, yaw);
        m.box(px, floorY + 0.14, pz, 0.11, colH - 0.14, 0.11, look.timber, yaw);
      }
      m.box((a[0] + b[0]) / 2, floorY + colH, (a[1] + b[1]) / 2, len, 0.14, 0.18, look.timber, yaw);
      m.face([[oa[0], floorY + colH + 0.52, oa[1]], [ob[0], floorY + colH + 0.52, ob[1]],
        [b[0], floorY + colH + 0.14, b[1]], [a[0], floorY + colH + 0.14, a[1]]], look.roof, 0.92);
    }
    return;
  }
  const colR = Math.min(m2u(0.24), Math.max(m2u(0.14), Math.sqrt(area) * 0.025));
  if (isHouse && area > 9) {
    const garden: Point2[] = inner.map(([x, z]) => [cx + (x - cx) * 0.72, cz + (z - cz) * 0.72]);
    for (const [a, b, c] of earClip(garden)) m.face([[a[0], floorY + 0.06, a[1]], [b[0], floorY + 0.06, b[1]], [c[0], floorY + 0.06, c[1]]], look.foliage ?? "#5f7b4b", 0.95);
    const poolR = Math.min(1.1, Math.sqrt(area) * 0.16);
    m.box(cx, floorY + 0.06, cz, poolR * 2.15, 0.12, poolR * 1.55, look.marble, 0);
    m.box(cx, floorY + 0.14, cz, poolR * 1.75, 0.06, poolR * 1.15, look.water, 0);
  }
  for (let i = 0; i < inner.length; i++) {
    const a = inner[i]!, b = inner[(i + 1) % inner.length]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.7) continue;
    const yaw = Math.atan2(dz, dx), cols = Math.max(2, Math.min(7, Math.round(len / m2u(2.8)) + 1));
    for (let k = 0; k < cols; k++) ancientColumn(m, a[0] + dx * (k / (cols - 1)), floorY + 0.05, a[1] + dz * (k / (cols - 1)), colR, colH, "tuscan", look.marble, look.trim, yaw);
    m.box((a[0] + b[0]) / 2, floorY + 0.05 + colH, (a[1] + b[1]) / 2, len, 0.18, colR * 2.2, look.marble, yaw);
    const oa = hole[i]!, ob = hole[(i + 1) % hole.length]!;
    m.face([[oa[0], floorY + colH + 0.65, oa[1]], [ob[0], floorY + colH + 0.65, ob[1]],
      [b[0], floorY + colH + 0.22, b[1]], [a[0], floorY + colH + 0.22, a[1]]], look.roof, 0.92);
  }
}

/** Inward-sloping terracotta roof around a courtyard building's outer perimeter and court rim. */
function drawCourtyardRoof(m: CitySolids, rings: readonly (readonly Point2[])[], eave: number, top: number, roof: Material, trim: Material): void {
  const poly = keyhole(rings);
  for (const [a, c, d] of earClip(poly)) {
    m.face([[a[0], top, a[1]], [c[0], top, c[1]], [d[0], top, d[1]]], roof, 0.95);
  }
  const outer = rings[0] ?? [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    m.face([[a[0], eave, a[1]], [b[0], eave, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]], trim, 0.9);
  }
}

function drawClassicalFacade(
  m: CitySolids, map: CityMap, b: MapBuilding, piece: MapBuilding, eave: number,
  look: AncientLook, levels: readonly number[] | undefined, seed: number, style: AncientDomesticStyle, door?: Point2,
): void {
  const lift = map.hasTerrain ? GROUND_Y : 0;
  const base = piece.base + lift;
  const height = eave - base;
  const campanian = ancientFinishes(map.city)?.profile === 3;
  const isCourtyard = piece.rings.length > 1;
  const isDomus = isCourtyard && b.use === "house";
  const isInsula = style === "roman" && !isCourtyard && (b.use === "house" || b.use === "shop") && height >= INSULA_MIN_H;
  const own = new Set([b.index, piece.index, ...(b.parts ?? [])]);
  const neighbourTop = (p: Point2): number => Math.max(0, ...map.buildingsNear(p[0], p[1])
    .filter((o) => !o.outline && !own.has(o.index) && !(o.partOf !== undefined && own.has(o.partOf)) && inFootprint(p, o.rings))
    .map((o) => o.top + lift));

  const floor0 = base + 0.04;
  const storeys: number[] = levels && levels.length > 1 ? [...levels] : [floor0];
  if (storeys.length <= 1) {
    let y = floor0 + GROUND_STOREY;
    while (y < eave - 0.2) { storeys.push(y); y += STOREY; }
    storeys.push(eave);
  }
  let hermPlaced = false;
  const outer = piece.rings[0] ?? [];
  outer.forEach((a, i) => {
    const c = outer[(i + 1) % outer.length]!;
    const length = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (length < 0.8) return;
    const ux = (c[0] - a[0]) / length, uz = (c[1] - a[1]) / length;
    const mid: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    let nx = uz, nz = -ux;
    const ahead = inFootprint([mid[0] + nx * 0.15, mid[1] + nz * 0.15], b.rings);
    const behind = inFootprint([mid[0] - nx * 0.15, mid[1] - nz * 0.15], b.rings);
    if (ahead && behind) return;
    if (ahead) [nx, nz] = [-nx, -nz];
    const partyMid = neighbourTop([mid[0] + nx * 0.25, mid[1] + nz * 0.25]);
    if (partyMid >= eave - 0.2) return;

    const u: Point2 = [ux, uz], n: Point2 = [nx, nz];
    if (style === "attic") {
      // Limestone rubble socle protecting mudbrick wall foot + timber eave fascia.
      if (partyMid < base + 0.25) quadOn(m, mid, u, n, OUT, -length * 0.5, length * 0.5, base, Math.min(eave, base + 0.30), look.stone);
      quadOn(m, mid, u, n, OUT + 0.01, -length * 0.5, length * 0.5, eave - 0.10, eave, look.timber);
      if (isDomus && !hermPlaced && door && Math.hypot(mid[0] - door[0], mid[1] - door[1]) < length * 0.65 && length >= 1.8) {
        const hx = door[0] + ux * 0.52, hz = door[1] + uz * 0.52;
        if (Math.hypot(hx - mid[0], hz - mid[1]) < length * 0.45) {
          drawHermPillar(m, [hx, hz], n, base, look.stone, look.marble);
          hermPlaced = true;
        }
      }
    } else {
      if (base + GROUND_STOREY < eave - 0.3 && partyMid < base + GROUND_STOREY) {
        quadOn(m, mid, u, n, OUT, -length * 0.5, length * 0.5, base + GROUND_STOREY - 0.06, base + GROUND_STOREY + 0.06, look.trim);
      }
      quadOn(m, mid, u, n, OUT + 0.01, -length * 0.5, length * 0.5, eave - 0.14, eave, look.trim);
      if (isInsula && length >= 1.8 && partyMid < base + 0.5) {
        if (hash(seed, i, 71) < 0.72) drawMaenianum(m, a, c, n, base + GROUND_STOREY + 0.02, look.timber, look.shutter, look.trim);
        if (height > 6.2 && hash(seed, i, 73) < 0.45) drawMaenianum(m, a, c, n, base + GROUND_STOREY + STOREY + 0.02, look.timber, look.shutter, look.trim);
        if (hash(seed, i, 79) < 0.6) drawTabernaAwning(m, a, c, n, base + GROUND_STOREY - 0.22, look.roof, look.timber);
      }
    }

    const bayW = b.use === "works" ? 1.3 : 1.1;
    const bays = Math.max(1, Math.round(length / bayW)), bay = length / bays;
    for (let col = 0; col < bays; col++) {
      const at: Point2 = [a[0] + ux * ((col + 0.5) * bay), a[1] + uz * ((col + 0.5) * bay)];
      const party = neighbourTop([at[0] + nx * 0.25, at[1] + nz * 0.25]);
      for (let k = 0; k + 1 < storeys.length; k++) {
        const y0 = storeys[k]!, h = Math.min(storeys[k + 1]! - y0, eave - y0);
        if (y0 < party + 0.05 || y0 + h > eave + 0.05 || h < 0.45) continue;
        if (k === 0 && door && Math.hypot(at[0] - door[0], at[1] - door[1]) < 0.75) continue;
        const r = hash(seed, i * 31 + col, k);
        if (campanian) {
          if (k === 0 && b.use === "shop") {
            trabeatedOpening(m, at, u, n, y0, y0 + Math.min(1.18, h * .85), Math.min(.50, .45 * bay),
              look.stone, look.timber, look.dark, r < .28 ? look.shutter : undefined);
          } else if (k > 0 && r < .54) {
            const hw = Math.min(.15, .17 * bay);
            trabeatedOpening(m, at, u, n, y0 + h * .42, y0 + h * .67, hw, look.timber, look.timber, look.dark, undefined);
          }
          continue;
        }
        if (isDomus || (style === "attic" && b.use === "house")) {
          if (k === 0) continue;
          if (r > 0.36) continue;
          const hw = Math.min(0.14, 0.18 * bay);
          shutteredWindow(m, at, u, n, y0 + h * 0.44, y0 + h * 0.84, hw, style === "attic" ? look.timber : look.trim, look.dark, look.shutter, r < 0.16);
          continue;
        }
        if (k === 0 && (b.use === "house" || b.use === "shop")) {
          const hw = Math.min(0.42, 0.39 * bay);
          const lit = hash(seed, col + i * 64, 9) < 0.68;
          const glass = lit ? illuminated(look.dark) : look.dark;
          if (style === "attic") {
            trabeatedOpening(m, at, u, n, y0, y0 + h * 0.76, hw * 0.85, look.stone, look.timber, glass, r < 0.4 ? look.shutter : undefined);
          } else {
            const tabTop = y0 + h * 0.68;
            if (r < 0.55) archedOpening(m, at, u, n, y0, tabTop, hw, look.trim, glass, r < 0.32 ? look.shutter : undefined);
            else trabeatedOpening(m, at, u, n, y0, tabTop, hw, look.trim, look.timber, glass, r < 0.8 ? look.shutter : undefined);
            // Roman pergula mezzanine window directly above the taberna lintel (Insula dell'Ara Coeli / Ostia).
            if (h >= 1.25) {
              shutteredWindow(m, at, u, n, tabTop + 0.10, Math.min(y0 + h - 0.06, tabTop + 0.36), hw * 0.62, look.trim, look.dark, look.shutter, r < 0.4);
            }
          }
          continue;
        }
        if (r > 0.78) continue;
        const hw = b.use === "works" ? Math.min(0.14, 0.18 * bay) : Math.min(0.18, 0.22 * bay);
        const lit = hash(seed, col + i * 64, k) < 0.32;
        const glass = lit ? illuminated(look.dark) : look.dark;
        shutteredWindow(m, at, u, n, y0 + h * 0.26, y0 + h * 0.82, hw, style === "attic" ? look.timber : look.trim, glass, look.shutter, r < 0.28);
      }
    }
  });
}

/** Draws a classical-masonry place building (temple, domed hall, Attic oikos/ergasterion, Roman domus/insula). */
export function drawAncientPlaceBuilding(
  m: CitySolids, map: CityMap, b: MapBuilding, id: string,
  wall: string, roof: string, trim: string, seed: number, levels?: readonly number[], door?: Point2,
): number {
  const style = ancientDomesticStyle(map.city);
  const look = ancientLookFromColors(wall, roof, trim);
  m.tag(id);
  if (b.use === "church") {
    return b.roof === "dome" ? ancientTholosTemple(m, map, b, look) : ancientPodiumTemple(m, map, b, look).top;
  }
  if (b.use === "civic" && b.roof === "dome") {
    return ancientDomedHall(m, map, b, look);
  }
  const lift = map.hasTerrain ? GROUND_Y : 0;
  const pieces = b.parts?.length ? b.parts.map((index) => map.buildings[index]!) : [b];
  let top = b.top + lift;
  for (const piece of pieces) {
    const outer = piece.rings[0] ?? [];
    if (outer.length < 3) continue;
    const base = piece.base + lift, pTop = piece.top + lift;
    const height = pTop - base;
    const pitched = piece.rings.length === 1 && piece.roof !== "flat" && ringArea(outer) < 650 && height > 1.8;
    const rise = pitched ? Math.min(1.25, (orientedBox(outer).hi[1] - orientedBox(outer).lo[1]) * 0.2) : 0;
    const eave = pTop - rise;
    retainingPlinth(m, map, outer, base, look.stone);
    for (const ring of piece.rings) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
        m.face([[ax, base, az], [bx, base, bz], [bx, eave, bz], [ax, eave, az]], wall);
      }
    }
    if (rise > 0.15) {
      for (const [a, c, d] of earClip(outer)) m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], [d[0], eave, d[1]]], wall);
      drawRidgeRoof(m, piece.rings, ridgeOver(outer, eave, rise), wall, roof, trim);
    } else if (piece.rings.length > 1) {
      drawCourtyardRoof(m, piece.rings, Math.max(base + 0.4, pTop - 0.16), pTop, roof, style === "attic" ? look.timber : trim);
    } else {
      for (const [a, c, d] of earClip(outer)) {
        m.face([[a[0], pTop, a[1]], [c[0], pTop, c[1]], [d[0], pTop, d[1]]], roof);
      }
    }
    if (piece.rings.length > 1) {
      for (let r = 1; r < piece.rings.length; r++) {
        drawCourtyard(m, piece.rings[r]!, base, eave, look, b.use === "house", style);
      }
    }
    drawClassicalFacade(m, map, b, piece, eave, look, levels, seed, style, door);
    top = Math.max(top, pTop);
  }
  return top;
}
