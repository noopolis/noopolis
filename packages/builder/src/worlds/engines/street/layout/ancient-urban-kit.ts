// Generic classical urban architecture (insulae, courtyard domus, horrea, neighborhood temples) for place buildings.
// Layout layer: pure CitySolids, zero three.js, zero DOM, zero city names.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { ancientColumn, ancientDomedHall, ancientPodiumTemple, ancientTholosTemple, type AncientLook } from "./ancient-building-kit.ts";
import { facing, retainingPlinth } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { drawRidgeRoof, ridgeOver } from "./city-map-roofs.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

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
    wall,
    brick: "#b66848",
    stone: "#c6b9a0",
    marble: "#ede5d6",
    trim,
    roof,
    roofRib: "#8c422a",
    timber: "#6e4b30",
    shutter: "#5a3c26",
    dark: "#261c15",
    gold: "#cfa042",
    sand: "#d4be98",
    water: "#5a8e8c",
    foliage: "#5f7b4b",
  };
}

function quadOn(
  m: CitySolids,
  at: Point2,
  u: Point2,
  n: Point2,
  out: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  paint: Material,
): void {
  const p = (x: number, y: number): Point3 => [at[0] + u[0] * x + n[0] * out, y, at[1] + u[1] * x + n[1] * out];
  m.face([p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], paint);
}

function archedOpening(
  m: CitySolids,
  at: Point2,
  u: Point2,
  n: Point2,
  y0: number,
  y1: number,
  hw: number,
  trim: Material,
  glass: Material,
  shutter: Material | undefined,
): void {
  const f = 0.055;
  const drawArch = (w: number, bot: number, top: number, out: number, paint: Material): void => {
    const spring = Math.max(bot + 0.05, top - w);
    const p = (x: number, y: number): Point3 => [at[0] + u[0] * x + n[0] * out, y, at[1] + u[1] * x + n[1] * out];
    const pts: Point3[] = [p(-w, bot), p(w, bot), p(w, spring)];
    for (let s = 1; s < 4; s++) {
      const a = (s / 4) * (Math.PI / 2);
      pts.push(p(w * Math.cos(a), spring + w * Math.sin(a)));
    }
    pts.push(p(0, top));
    for (let s = 3; s > 0; s--) {
      const a = (s / 4) * (Math.PI / 2);
      pts.push(p(-w * Math.cos(a), spring + w * Math.sin(a)));
    }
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

function shutteredWindow(
  m: CitySolids,
  at: Point2,
  u: Point2,
  n: Point2,
  y0: number,
  y1: number,
  hw: number,
  trim: Material,
  glass: Material,
  shutter: Material,
  closed: boolean,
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

/** Projecting 3D timber balcony (maenianum) with corbel brackets and wooden railing along an insula facade. */
function drawMaenianum(
  m: CitySolids,
  a: Point2,
  b: Point2,
  n: Point2,
  y: number,
  timber: Material,
  shutter: Material,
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
      m.box(cx + ux * t, y - 0.14, cz + uz * t, 0.07, 0.14, depth * 0.85, shutter, yaw);
    }
  }
}

/** Projecting timber shopfront hood/awning above ground-floor tabernae. */
function drawTabernaAwning(
  m: CitySolids,
  a: Point2,
  b: Point2,
  n: Point2,
  y: number,
  roof: Material,
  timber: Material,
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

/** Inner peristyle colonnade + courtyard garden / impluvium basin inside a courtyard building's hole. */
function drawCourtyardPeristyle(
  m: CitySolids,
  hole: readonly Point2[],
  floorY: number,
  eaveY: number,
  look: AncientLook,
  isHouse: boolean,
): void {
  if (hole.length < 3) return;
  const area = Math.abs(ringArea(hole));
  if (area < 4) return;
  let cx = 0, cz = 0;
  for (const [x, z] of hole) { cx += x / hole.length; cz += z / hole.length; }
  const colH = Math.min(m2u(3.8), Math.max(m2u(2.2), (eaveY - floorY) * 0.62));
  const colR = Math.min(m2u(0.24), Math.max(m2u(0.14), Math.sqrt(area) * 0.025));
  const inset = Math.min(0.65, Math.sqrt(area) * 0.14);
  const inner: Point2[] = hole.map(([x, z]) => {
    const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
    return [x + (dx / d) * inset, z + (dz / d) * inset];
  });
  for (const [a, b, c] of earClip(hole)) {
    m.face([[a[0], floorY + 0.03, a[1]], [b[0], floorY + 0.03, b[1]], [c[0], floorY + 0.03, c[1]]], isHouse ? look.stone : look.sand, 0.96);
  }
  if (isHouse && area > 9) {
    const garden: Point2[] = inner.map(([x, z]) => [cx + (x - cx) * 0.72, cz + (z - cz) * 0.72]);
    for (const [a, b, c] of earClip(garden)) {
      m.face([[a[0], floorY + 0.06, a[1]], [b[0], floorY + 0.06, b[1]], [c[0], floorY + 0.06, c[1]]], look.foliage ?? "#5f7b4b", 0.95);
    }
    const poolR = Math.min(1.1, Math.sqrt(area) * 0.16);
    m.box(cx, floorY + 0.06, cz, poolR * 2.15, 0.12, poolR * 1.55, look.marble, 0);
    m.box(cx, floorY + 0.14, cz, poolR * 1.75, 0.06, poolR * 1.15, look.water, 0);
  }
  for (let i = 0; i < inner.length; i++) {
    const a = inner[i]!, b = inner[(i + 1) % inner.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.7) continue;
    const yaw = Math.atan2(dz, dx);
    const cols = Math.max(2, Math.min(7, Math.round(len / m2u(2.8)) + 1));
    for (let k = 0; k < cols; k++) {
      const t = k / (cols - 1);
      ancientColumn(m, a[0] + dx * t, floorY + 0.05, a[1] + dz * t, colR, colH, "tuscan", look.marble, look.trim, yaw);
    }
    m.box((a[0] + b[0]) / 2, floorY + 0.05 + colH, (a[1] + b[1]) / 2, len, 0.18, colR * 2.2, look.marble, yaw);
    // Inward-sloping terracotta portico eaves overhanging the courtyard walk.
    const oa = hole[i]!, ob = hole[(i + 1) % hole.length]!;
    m.face(
      [[oa[0], floorY + colH + 0.65, oa[1]], [ob[0], floorY + colH + 0.65, ob[1]],
        [b[0], floorY + colH + 0.22, b[1]], [a[0], floorY + colH + 0.22, a[1]]],
      look.roof,
      0.92,
    );
  }
}

function drawClassicalFacade(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  piece: MapBuilding,
  eave: number,
  look: AncientLook,
  levels: readonly number[] | undefined,
  seed: number,
  door?: Point2,
): void {
  const lift = map.hasTerrain ? GROUND_Y : 0;
  const base = piece.base + lift;
  const height = eave - base;
  const isCourtyard = piece.rings.length > 1;
  const isDomus = isCourtyard && b.use === "house";
  const isInsula = !isCourtyard && (b.use === "house" || b.use === "shop") && height >= INSULA_MIN_H;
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
    // Marcapiano stringcourse above ground tabernae + cornice under eaves.
    if (base + GROUND_STOREY < eave - 0.3 && partyMid < base + GROUND_STOREY) {
      quadOn(m, mid, u, n, OUT, -length * 0.5, length * 0.5, base + GROUND_STOREY - 0.06, base + GROUND_STOREY + 0.06, look.trim);
    }
    quadOn(m, mid, u, n, OUT + 0.01, -length * 0.5, length * 0.5, eave - 0.14, eave, look.trim);
    if (isInsula && length >= 1.8 && partyMid < base + 0.5) {
      if (hash(seed, i, 71) < 0.72) drawMaenianum(m, a, c, n, base + GROUND_STOREY + 0.02, look.timber, look.shutter);
      if (height > 6.2 && hash(seed, i, 73) < 0.45) drawMaenianum(m, a, c, n, base + GROUND_STOREY + STOREY + 0.02, look.timber, look.shutter);
      if (hash(seed, i, 79) < 0.6) drawTabernaAwning(m, a, c, n, base + GROUND_STOREY - 0.22, look.roof, look.timber);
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
        if (isDomus) {
          if (k === 0) continue;
          if (r > 0.36) continue;
          const hw = Math.min(0.15, 0.19 * bay);
          shutteredWindow(m, at, u, n, y0 + h * 0.42, y0 + h * 0.84, hw, look.trim, look.dark, look.shutter, r < 0.16);
          continue;
        }
        if (k === 0 && (b.use === "house" || b.use === "shop")) {
          const hw = Math.min(0.42, 0.39 * bay);
          const lit = hash(seed, col + i * 64, 9) < 0.68;
          const glass = lit ? illuminated(look.dark) : look.dark;
          archedOpening(m, at, u, n, y0, y0 + h * 0.82, hw, look.trim, glass, r < 0.42 ? look.shutter : undefined);
          continue;
        }
        if (r > 0.78) continue;
        const hw = b.use === "works" ? Math.min(0.14, 0.18 * bay) : Math.min(0.18, 0.22 * bay);
        const lit = hash(seed, col + i * 64, k) < 0.32;
        const glass = lit ? illuminated(look.dark) : look.dark;
        shutteredWindow(m, at, u, n, y0 + h * 0.26, y0 + h * 0.82, hw, look.trim, glass, look.shutter, r < 0.28);
      }
    }
  });
}

/** Draws a classical-masonry place building (temple, domed hall, courtyard domus, insula or horreum). */
export function drawAncientPlaceBuilding(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  id: string,
  wall: string,
  roof: string,
  trim: string,
  seed: number,
  levels?: readonly number[],
  door?: Point2,
): number {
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
    } else {
      const poly = piece.rings.length > 1 ? keyhole(piece.rings) : outer;
      for (const [a, c, d] of earClip(poly)) {
        m.face([[a[0], pTop, a[1]], [c[0], pTop, c[1]], [d[0], pTop, d[1]]], roof);
      }
    }
    if (piece.rings.length > 1) {
      for (let r = 1; r < piece.rings.length; r++) {
        drawCourtyardPeristyle(m, piece.rings[r]!, base, eave, look, b.use === "house");
      }
    }
    drawClassicalFacade(m, map, b, piece, eave, look, levels, seed, door);
    top = Math.max(top, pTop);
  }
  return top;
}
