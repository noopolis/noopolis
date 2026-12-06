// Tokyo backdrop architectural dressing: tiled and panelled wall palettes by zone, pitched kawara roofs with
// white ridge mortar on older wooden backstreet houses, rooftop parapets, water tanks (koka-suiso), AC banks,
// penthouses, rooftop billboards, exterior slab ledges, steel balconies with hanging laundry, external stairs,
// shopfronts (awnings, noren, konbini, lit windows) and stacked tate-kanban signs.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import { FacadeStyle, type FacadeStyleId } from "../../../shared/three/facade-shader.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { cityStreetscape, classifyCityBuilding, type CityBuildingProfile } from "../layout/city-streetscape.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { drawTokyoKanban, drawTokyoRooftopBillboard, drawTokyoShopfront } from "./city-backdrop-neon.ts";

export interface ExposedEdge {
  index: number;
  a: Point2;
  b: Point2;
  length: number;
}

export interface TokyoShellView {
  building: MapBuilding;
  floor: number;
  top: number;
  capped?: boolean;
  seed: number;
  area: number;
  gable?: { ux: number; uz: number; vc: number; half: number; eave: number; rise: number };
}

const palette = (...hexes: string[]): Rgb[] => hexes.map(rgb);
const pick = (colors: readonly Rgb[], seed: number): Rgb => colors[seed % colors.length]!;

const TYO_OFFICE_GLASS = palette("#475c6c", "#586f7f", "#687e8c", "#3f5362", "#708592");
const TYO_OFFICE_STONE = palette("#cfc9be", "#c2bbb0", "#dad4c9", "#b3aca0");
const TYO_ZAKKYO_TILE = palette("#e7e3da", "#dad5ca", "#cfc4b2", "#c3beb4", "#b4b6b4", "#a3a6a4", "#9d705c", "#53575d");
const TYO_MANSHON_TILE = palette("#e3dfd5", "#d6cfc0", "#c7c5be", "#b6b8b5", "#cdc1ab", "#a8a59e");
const TYO_WOOD_WALL = palette("#4a3e33", "#5c4d3f", "#3e352d", "#6a5948", "#d7ceb9");
const TYO_CIVIC = palette("#bdb5a6", "#c8c0b1", "#9a9b97", "#e2ddd2");
const TYO_SHRINE = palette("#5b4a3d", "#433930", "#a23c30");
const TYO_WORKS = palette("#84898c", "#6c7175", "#7b8083");
const TYO_STATION = palette("#a44633");
const TYO_KAWARA = palette("#363a3e", "#43484d", "#2e3236", "#4d5256");
const TYO_FLAT_ROOF = palette("#777c81", "#696e73", "#84888d", "#5e6368");

const PARAPET_LIGHT = rgb("#c4c7ca");
const PARAPET_MID = rgb("#9ba0a6");
const CONCRETE_BAND = rgb("#b8bcc0");
const BALCONY_SLAB = rgb("#c8ccd0");
const STEEL_DARK = rgb("#32373d");
const TANK_BODY = rgb("#dfe4e8");
const AC_BODY = rgb("#e7eaed");
const PENTHOUSE = rgb("#c9cdd1");
const RIDGE_MORTAR = rgb("#cfd3d6");
const LAUNDRY_COLORS: readonly Rgb[] = [
  rgb("#f4f6f8"), rgb("#8fc4e8"), rgb("#eb9484"), rgb("#f2dc7e"), rgb("#c8d6e0"),
];

/** District- and archetype-aware wall colour for a zakkyo-dressed city building. */
export function zakkyoWallColor(cityId: string, building: MapBuilding, seed: number): Rgb {
  const p = classifyCityBuilding(cityId, building);
  const corporate = cityStreetscape(cityId)?.corporateDistricts?.includes(p.district) ?? false;
  switch (p.kind) {
    case "station": return pick(TYO_STATION, seed);
    case "shrine": return pick(TYO_SHRINE, seed);
    case "works": return pick(TYO_WORKS, seed);
    case "civic": return pick(TYO_CIVIC, seed);
    case "office-tower":
      return corporate && seed % 3 === 0 ? pick(TYO_OFFICE_STONE, seed >>> 2) : pick(TYO_OFFICE_GLASS, seed >>> 2);
    case "wooden-house": return pick(TYO_WOOD_WALL, seed >>> 3);
    case "manshon": return pick(TYO_MANSHON_TILE, seed >>> 3);
    case "commercial":
      return seed % 4 === 0 ? pick(TYO_OFFICE_STONE, seed >>> 2) : pick(TYO_ZAKKYO_TILE, seed >>> 3);
    case "pencil-zakkyo": return pick(TYO_ZAKKYO_TILE, seed >>> 3);
  }
}

/** Roof colour for a zakkyo-dressed city building (dark kawara tile when pitched, concrete grey when flat). */
export function zakkyoRoofColor(_building: MapBuilding, seed: number, pitched: boolean): Rgb {
  return pitched ? pick(TYO_KAWARA, seed >>> 5) : pick(TYO_FLAT_ROOF, seed >>> 5);
}

/** Whether a building gets a pitched tiled roof according to its streetscape profile. */
export function zakkyoPitchedRoof(cityId: string, building: MapBuilding): boolean {
  if (building.roof === "gabled" || building.roof === "hipped") return true;
  return classifyCityBuilding(cityId, building).pitchedRoof;
}

/** Modern curtain-wall / punched facade style by building archetype (zero 4-pane mullions on modern blocks). */
export function modernFacadeStyle(cityId: string, building: MapBuilding): FacadeStyleId {
  const p = classifyCityBuilding(cityId, building);
  switch (p.kind) {
    case "wooden-house": return FacadeStyle.house;
    case "shrine": return FacadeStyle.church;
    case "works": return FacadeStyle.works;
    default: return FacadeStyle.curtain;
  }
}

/** Five-face shaded box (top + 4 sides = 30 verts) for rooftop tanks, penthouses and AC units. */
function box(
  sink: BackdropSink,
  cx: number, cz: number,
  ux: number, uz: number, nx: number, nz: number,
  halfW: number, halfD: number, y0: number, y1: number,
  color: Rgb,
): void {
  const p = (u: number, n: number, y: number): [number, number, number] => [cx + ux * u + nx * n, y, cz + uz * u + nz * n];
  sink.quad(p(-halfW, -halfD, y1), p(halfW, -halfD, y1), p(halfW, halfD, y1), p(-halfW, halfD, y1), color, 1);
  sink.quad(p(-halfW, halfD, y0), p(halfW, halfD, y0), p(halfW, halfD, y1), p(-halfW, halfD, y1), color, wallLight(nx, nz));
  sink.quad(p(halfW, -halfD, y0), p(-halfW, -halfD, y0), p(-halfW, -halfD, y1), p(halfW, -halfD, y1), color, wallLight(-nx, -nz));
  sink.quad(p(halfW, halfD, y0), p(halfW, -halfD, y0), p(halfW, -halfD, y1), p(halfW, halfD, y1), color, wallLight(ux, uz));
  sink.quad(p(-halfW, -halfD, y0), p(-halfW, halfD, y0), p(-halfW, halfD, y1), p(-halfW, -halfD, y1), color, wallLight(-ux, -uz));
}

/** Crisp projecting horizontal slab bands (2 quads per band = 12 verts) on panelled Japanese facades. */
function drawFacadeBands(sink: BackdropSink, a: Point2, b: Point2, floor: number, top: number, len: number): void {
  if (len < 2.0 || top - floor < 3.6) return;
  const dx = b[0] - a[0], dz = b[1] - a[1], nx = dz / len, nz = -dx / len;
  const out = 0.06, light = wallLight(nx, nz);
  const ax = a[0] + nx * out, az = a[1] + nz * out, bx = b[0] + nx * out, bz = b[1] + nz * out;
  const step = top - floor > 8 ? 2.6 : 1.3;
  for (let y = floor + 1.64, n = 0; y < top - 0.5 && n < 3; y += step, n++) {
    sink.quad([ax, y, az], [bx, y, bz], [bx, y + 0.09, bz], [ax, y + 0.09, az], CONCRETE_BAND, light);
  }
}

/** Lean projecting Japanese balconies (beranda) with steel rails and hanging laundry (~24 verts/floor). */
function drawBalconiesWithLaundry(
  sink: BackdropSink,
  a: Point2, b: Point2, floor: number, top: number, len: number, seed: number, showLaundry: boolean,
): void {
  if (len < 2.0 || top - floor < 3.0) return;
  const dx = b[0] - a[0], dz = b[1] - a[1], ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
  const h = hashOf(seed), balW = Math.min(len - 0.36, Math.max(1.4, len * 0.78));
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, depth = 0.36, light = wallLight(nx, nz);
  const hw = balW / 2;
  const x0 = cx - ux * hw, z0 = cz - uz * hw, x1 = cx + ux * hw, z1 = cz + uz * hw;
  const fx0 = x0 + nx * depth, fz0 = z0 + nz * depth, fx1 = x1 + nx * depth, fz1 = z1 + nz * depth;

  for (let y = floor + 1.62, f = 0; y < top - 0.55 && f < 4; y += 1.3, f++) {
    // Slab top + front face.
    sink.quad([x0, y + 0.08, z0], [x1, y + 0.08, z1], [fx1, y + 0.08, fz1], [fx0, y + 0.08, fz0], BALCONY_SLAB, 1);
    sink.quad([fx0, y, fz0], [fx1, y, fz1], [fx1, y + 0.08, fz1], [fx0, y + 0.08, fz0], BALCONY_SLAB, light);
    // Steel balustrade bar and lower grille panel.
    sink.quad([fx0, y + 0.30, fz0], [fx1, y + 0.30, fz1], [fx1, y + 0.39, fz1], [fx0, y + 0.39, fz0], STEEL_DARK, light);
    // Hanging laundry (crisp coloured shirts/towels draped clearly over balcony rails).
    if (showLaundry && ((h >>> (f + 1)) & 1) === 0) {
      const lx0 = cx - ux * 0.30 + nx * (depth + 0.02), lz0 = cz - uz * 0.30 + nz * (depth + 0.02);
      const col1 = LAUNDRY_COLORS[(h + f * 3) % LAUNDRY_COLORS.length]!;
      const col2 = LAUNDRY_COLORS[(h + f * 3 + 2) % LAUNDRY_COLORS.length]!;
      sink.quad([lx0, y + 0.10, lz0], [lx0 + ux * 0.28, y + 0.10, lz0 + uz * 0.28],
        [lx0 + ux * 0.28, y + 0.38, lz0 + uz * 0.28], [lx0, y + 0.38, lz0], col1, light);
      const lx1 = cx + ux * 0.08 + nx * (depth + 0.02), lz1 = cz + uz * 0.08 + nz * (depth + 0.02);
      sink.quad([lx1, y + 0.12, lz1], [lx1 + ux * 0.26, y + 0.12, lz1 + uz * 0.26],
        [lx1 + ux * 0.26, y + 0.37, lz1 + uz * 0.26], [lx1, y + 0.37, lz1], col2, light);
    }
  }
}

/** Lean exterior open-air steel emergency staircase (soto-kaidan) along a side wall. */
function drawExteriorStairs(sink: BackdropSink, a: Point2, b: Point2, floor: number, top: number, len: number): void {
  if (len < 2.2 || top - floor < 3.6) return;
  const dx = b[0] - a[0], dz = b[1] - a[1], ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
  const hw = Math.min(0.8, len * 0.26), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
  const depth = 0.34, topY = Math.min(top - 0.2, floor + 8.5), light = wallLight(nx, nz);

  for (const side of [-1, 1] as const) {
    const px = cx + ux * side * hw + nx * depth, pz = cz + uz * side * hw + nz * depth;
    sink.quad([px - ux * 0.03, floor, pz - uz * 0.03], [px + ux * 0.03, floor, pz + uz * 0.03],
      [px + ux * 0.03, topY, pz + uz * 0.03], [px - ux * 0.03, topY, pz - uz * 0.03], STEEL_DARK, light);
  }
  for (let y = floor + 1.3, f = 0; y < topY - 0.3 && f < 5; y += 1.3, f++) {
    const dir = f % 2 === 0 ? 1 : -1;
    const x0 = cx - ux * dir * hw + nx * (depth * 0.8), z0 = cz - uz * dir * hw + nz * (depth * 0.8);
    const x1 = cx + ux * dir * hw + nx * (depth * 0.8), z1 = cz + uz * dir * hw + nz * (depth * 0.8);
    sink.quad([x0, y - 1.24, z0], [x1, y, z1], [x1, y + 0.11, z1], [x0, y - 1.13, z0], STEEL_DARK, light);
    sink.quad([cx - ux * hw + nx * depth, y, cz - uz * hw + nz * depth],
      [cx + ux * hw + nx * depth, y, cz + uz * hw + nz * depth],
      [cx + ux * hw + nx * depth, y + 0.10, cz + uz * hw + nz * depth],
      [cx - ux * hw + nx * depth, y + 0.10, cz - uz * hw + nz * depth], BALCONY_SLAB, light);
  }
}

/** Fast O(n) footprint frame aligned to the longest outer edge (avoids O(n^2) orientedBox per building). */
function roofFrame(outer: readonly Point2[]): { ux: number; uz: number; vx: number; vz: number; wU: number; wV: number } {
  let ux = 1, uz = 0, best2 = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], d2 = dx * dx + dz * dz;
    if (d2 > best2) { best2 = d2; ux = dx; uz = dz; }
  }
  const len = Math.sqrt(best2) || 1;
  ux /= len; uz /= len;
  const vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of outer) {
    const u = x * ux + z * uz, v = x * vx + z * vz;
    if (u < u0) u0 = u; if (u > u1) u1 = u;
    if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return { ux, uz, vx, vz, wU: u1 - u0, wV: v1 - v0 };
}

/** Draws rooftop parapets, penthouse bulkhead, elevated water tank (koka-suiso) and AC compressor units. */
function drawRooftopClutter(sink: BackdropSink, shell: TokyoShellView, profile: CityBuildingProfile): void {
  const outer = shell.building.rings[0] ?? [];
  if (outer.length < 3) return;
  const roofY = shell.top, h = hashOf(shell.seed + 71);

  // 1. Perimeter roof parapet rim on medium/large buildings (skips tiny lot edges to keep vertex counts lean).
  if (shell.area >= 10) {
    const parapetH = profile.kind === "office-tower" ? 0.30 : 0.20;
    const parapetCol = (h & 1) === 0 ? PARAPET_LIGHT : PARAPET_MID;
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 1.0) continue;
      sink.quad([a[0], roofY, a[1]], [b[0], roofY, b[1]], [b[0], roofY + parapetH, b[1]], [a[0], roofY + parapetH, a[1]],
        parapetCol, wallLight(dz / len, -dx / len));
    }
  }

  if (shell.area < 5.0) return;
  const { ux, uz, vx, vz, wU, wV } = roofFrame(outer);
  if (wU < 1.8 || wV < 1.8) return;
  const [cx, cz] = shell.building.centre;
  const fits = (x: number, z: number): boolean => inFootprint([x, z], shell.building.rings);

  if (profile.kind === "office-tower") {
    if (!fits(cx, cz)) return;
    const mw = Math.min(wU * 0.44, 6.2), md = Math.min(wV * 0.44, 5.2), mh = Math.min(1.35, 0.72 + (h % 3) * 0.24);
    box(sink, cx, cz, ux, uz, vx, vz, mw / 2, md / 2, roofY, roofY + mh, rgb("#5d656d"));
    box(sink, cx + ux * (mw * 0.18), cz + uz * (mw * 0.18), ux, uz, vx, vz, mw * 0.18, md * 0.22, roofY + mh, roofY + mh + 0.36, rgb("#858d94"));
    return;
  }

  const compact = shell.area < 12;
  // 2. Stair/elevator penthouse bulkhead (toya), scaled generously on large commercial roofs.
  if ((!compact || (h & 1) === 0) && wU >= 2.6 && wV >= 2.2) {
    const pw = Math.min(4.2, wU * 0.30), pd = Math.min(3.2, wV * 0.28), ph = 0.72 + ((h >>> 2) % 3) * 0.22;
    const px = cx - ux * (wU * 0.18) - vx * (wV * 0.14), pz = cz - uz * (wU * 0.18) - vz * (wV * 0.14);
    if (fits(px, pz)) box(sink, px, pz, ux, uz, vx, vz, pw / 2, pd / 2, roofY, roofY + ph, PENTHOUSE);
  }

  // 3. Elevated FRP rooftop water tank (koka-suiso) on crossed trestle frame.
  if ((compact ? (h & 1) === 1 : (h >>> 4) % 3 !== 0) && wU >= 2.1 && wV >= 1.9) {
    const tx = cx + ux * (wU * 0.20) - vx * (wV * 0.14), tz = cz + uz * (wU * 0.20) - vz * (wV * 0.14);
    if (fits(tx, tz)) {
      const ts = Math.min(0.62, Math.max(0.32, wV * 0.14)), legH = 0.32;
      sink.quad([tx - ux * ts * 0.7, roofY, tz - uz * ts * 0.7], [tx + ux * ts * 0.7, roofY, tz + uz * ts * 0.7],
        [tx + ux * ts * 0.7, roofY + legH, tz + uz * ts * 0.7], [tx - ux * ts * 0.7, roofY + legH, tz - uz * ts * 0.7], STEEL_DARK, 0.75);
      sink.quad([tx - vx * ts * 0.7, roofY, tz - vz * ts * 0.7], [tx + vx * ts * 0.7, roofY, tz + vz * ts * 0.7],
        [tx + vx * ts * 0.7, roofY + legH, tz + vz * ts * 0.7], [tx - vx * ts * 0.7, roofY + legH, tz - vz * ts * 0.7], STEEL_DARK, 0.75);
      box(sink, tx, tz, ux, uz, vx, vz, ts, ts, roofY + legH, roofY + legH + ts * 1.4, TANK_BODY);
    }
  }

  // 4. Rooftop AC outdoor compressor banks / chillers (scaled to large commercial roofs too).
  if ((h >>> 7) % (compact ? 2 : 5) !== 0) {
    const large = wU > 8.0 && wV > 6.0;
    const count = large ? 2 : 1;
    const step = large ? 1.35 : 0.60;
    const halfU = large ? 0.42 : 0.22, halfV = large ? 0.30 : 0.15, hAC = large ? 0.44 : 0.28;
    const baseU = cx + vx * (wV * 0.20), baseV = cz + vz * (wV * 0.20);
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * step;
      const ax = baseU + ux * off, az = baseV + uz * off;
      if (fits(ax, az)) box(sink, ax, az, ux, uz, vx, vz, halfU, halfV, roofY, roofY + hAC, AC_BODY);
    }
  }
}

/** Silver-white ceramic ridge mortar cap along the gable peak of a wooden kawara-roofed house. */
function drawKawaraRidge(sink: BackdropSink, shell: TokyoShellView): void {
  const g = shell.gable, outer = shell.building.rings[0] ?? [];
  if (!g || outer.length < 3) return;
  let u0 = Infinity, u1 = -Infinity;
  for (const [x, z] of outer) {
    const u = x * g.ux + z * g.uz;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
  }
  const len = u1 - u0;
  if (len < 0.5) return;
  const um = (u0 + u1) / 2, rx = um * g.ux - g.vc * g.uz, rz = um * g.uz + g.vc * g.ux, top = g.eave + g.rise;
  box(sink, rx, rz, g.ux, g.uz, -g.uz, g.ux, Math.max(0.2, len / 2 - 0.12), 0.06, top - 0.02, top + 0.08, RIDGE_MORTAR);
}

/** Dresses one building with zakkyo facade relief, stacked signs, shopfronts, balconies and rooftop equipment. */
export function drawZakkyoBuildingDetails(
  sink: BackdropSink,
  facades: FacadeSink,
  cityId: string,
  shell: TokyoShellView,
  exposed: readonly ExposedEdge[],
  redEdges: ReadonlySet<number> | undefined,
): void {
  const profile = classifyCityBuilding(cityId, shell.building);
  const h = hashOf(shell.seed + 19);

  if (shell.gable) drawKawaraRidge(sink, shell);
  else if (!shell.capped && profile.kind !== "station" && profile.kind !== "shrine") drawRooftopClutter(sink, shell, profile);

  if (!exposed.length || profile.kind === "station" || profile.kind === "shrine" || profile.kind === "works") return;

  const sorted = [...exposed].sort((x, y) => {
    const xr = redEdges?.has(x.index) ? 1 : 0, yr = redEdges?.has(y.index) ? 1 : 0;
    return yr - xr || y.length - x.length;
  });
  const primary = sorted[0]!, secondary = sorted[1];

  // Rooftop neon billboard on prominent commercial/zakkyo buildings (never on viaduct-capped arch shops).
  if (!shell.gable && !shell.capped && (profile.kind === "pencil-zakkyo" || profile.kind === "commercial") &&
      shell.top - shell.floor >= 4.0 && primary.length >= 2.2) {
    const onNight = !!redEdges?.has(primary.index);
    const chance = onNight ? 3 : profile.commercialZone ? 5 : 0;
    if (chance > 0 && h % chance === 0) {
      drawTokyoRooftopBillboard(sink, facades, primary.a, primary.b, shell.top, shell.seed + 303, onNight);
    }
  }

  // Primary street wall: slab ledges, shopfront, stacked tate-kanban signs or residential balconies.
  const pRed = !!redEdges?.has(primary.index);
  const pSeed = shell.building.index * 31 + primary.index;
  if (profile.kind === "pencil-zakkyo" || profile.kind === "manshon" || profile.kind === "commercial") {
    drawFacadeBands(sink, primary.a, primary.b, shell.floor, shell.top, primary.length);
  }
  if (profile.kind === "pencil-zakkyo" || profile.kind === "commercial" || profile.kind === "wooden-house" ||
      (profile.kind === "office-tower" && pRed)) {
    drawTokyoShopfront(sink, facades, primary.a, primary.b, shell.floor, shell.top, profile, pSeed, pRed);
  }
  if ((profile.kind === "pencil-zakkyo" || profile.kind === "commercial") && (pRed || profile.commercialZone || pSeed % 3 !== 0)) {
    drawTokyoKanban(sink, facades, primary.a, primary.b, shell.floor, shell.top, profile, pSeed, pRed);
  }
  if (profile.kind === "manshon") {
    drawBalconiesWithLaundry(sink, primary.a, primary.b, shell.floor, shell.top, primary.length, pSeed, true);
  }

  // Secondary street wall: corner night signs, mixed-use balconies or exterior steel stairs.
  if (secondary) {
    const sRed = !!redEdges?.has(secondary.index);
    const sSeed = shell.building.index * 31 + secondary.index;
    if (sRed && (profile.kind === "pencil-zakkyo" || profile.kind === "commercial")) {
      drawTokyoShopfront(sink, facades, secondary.a, secondary.b, shell.floor, shell.top, profile, sSeed, true);
      drawTokyoKanban(sink, facades, secondary.a, secondary.b, shell.floor, shell.top, profile, sSeed, true);
    } else if (profile.kind === "pencil-zakkyo" && !pRed && (h >>> 4) % 3 === 0) {
      drawBalconiesWithLaundry(sink, secondary.a, secondary.b, shell.floor, shell.top, secondary.length, sSeed, !profile.commercialZone);
    } else if ((profile.kind === "pencil-zakkyo" || profile.kind === "manshon") && (h >>> 5) % 5 === 0) {
      drawExteriorStairs(sink, secondary.a, secondary.b, shell.floor, shell.top, secondary.length);
    }
  }
}
