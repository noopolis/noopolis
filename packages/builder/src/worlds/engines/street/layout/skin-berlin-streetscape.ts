import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { pavingGround } from "./street-paving.ts";

const MANSARD_TILE = ["#b65d43", "#a74f3a", "#c46b4c", "#9a4b38"] as const;
const CORNICE = "#f4ecdc";
const FLAGSTONE = "#d8d2c5";
const MOSAIC = "#a8a194";
const COBBLE = "#b4ac9d";
const BVG_DARK = "#2e3236";
const BVG_GREEN = "#1f6b45";
export const BERLIN_ROAD = "#697176";
export const BERLIN_SIDE_LANE = "#8e887d";
export const BERLIN_SPREE_WATER = "#578e96";
export const BERLIN_FLAGSTONE = FLAGSTONE;
export const BERLIN_BVG_YELLOW = "#f0c419";
const BVG_YELLOW = BERLIN_BVG_YELLOW;
export const BERLIN_IRON = "#354643";
const IRON = BERLIN_IRON;
export const BERLIN_LINDEN_FOLIAGE = ["#5c8d52", "#6c9e5d", "#4f7e49", "#78a665", "#5f935a"] as const;

/** Draws a warm BVG-yellow Berlin transit/Kiez info totem. */
export function berlinBvgTotem(m: CitySolids, x: number, y: number, z: number): void {
  m.box(x, y, z, 0.24, 0.08, 0.24, BVG_DARK);
  m.box(x, y + 0.08, z, 0.12, 1.38, 0.12, BVG_YELLOW);
  m.box(x, y + 1.05, z, 0.34, 0.42, 0.14, BVG_YELLOW);
  m.box(x, y + 1.12, z, 0.24, 0.24, 0.16, "#f7f3e8");
  m.box(x, y + 1.46, z, 0.36, 0.1, 0.16, BVG_DARK);
}

/** Wide Berlin block sidewalk surface: Berliner Gehwegplatten flagstones framed by mosaic cobbles. */
export function berlinBlockSurface(m: CitySolids, x: number, z: number, w: number, d: number): void {
  pavingGround(m, x, z, w - 0.48, d - 0.5, 0.274, MOSAIC);
  pavingGround(m, x, z, w - 1.18, d - 1.18, 0.277, FLAGSTONE);
}

/** Berlin civic forecourt with Berliner Gehwegplatten and a warm BVG-yellow stop totem. */
export function berlinCivicPlot(m: CitySolids, civicX: number, z: number, side: number): void {
  const plotZ = z + side * 4.7;
  m.ground(civicX, plotZ, 8.66, 6.55, 0.302, MOSAIC);
  pavingGround(m, civicX, plotZ, 8.36, 6.26, 0.305, FLAGSTONE);
  pavingGround(m, civicX, z + side * 2.15, 3.8, 1.35, 0.308, COBBLE);
  berlinBvgTotem(m, civicX - 3.65, 0.308, z + side * 1.78);
}

/** Berlin residential plot with Berliner Gehwegplatten front apron and leafy Hinterhof courtyard. */
export function berlinResidentialPlot(
  m: CitySolids,
  xx: number,
  z: number,
  side: number,
  hasHouse: boolean,
  index: number,
): void {
  const plotZ = z + side * 4.65;
  m.ground(xx, plotZ, 4.75, 6.58, 0.301, MOSAIC);
  pavingGround(m, xx, plotZ, 4.55, 6.38, 0.303, FLAGSTONE);
  if (hasHouse) {
    // Berliner Gehwegplatten front walkway + leafy Hinterhof courtyard behind the Altbau.
    pavingGround(m, xx, z + side * 2.18, 4.24, 1.44, 0.306, COBBLE);
    const hofZ = z + side * 6.18;
    m.ground(xx, hofZ, 4.02, 1.72, 0.305, COBBLE);
    m.ground(xx, hofZ, 3.45, 1.32, 0.308, "#6a915b");
    m.box(xx, 0.31, z + side * 6.82, 3.6, 0.26, 0.08, IRON);
    return;
  }
  // Empty plot: classic Berlin Hinterhof courtyard garden with granite cobbles and leafy tree.
  pavingGround(m, xx, plotZ, 4.26, 6.06, 0.305, COBBLE);
  const hofZ = z + side * 4.55;
  m.ground(xx, hofZ, 3.06, 3.06, 0.308, MOSAIC);
  m.ground(xx, hofZ, 2.76, 2.76, 0.311, "#6b935d");
  pavingGround(m, xx, hofZ, 0.56, 2.76, 0.314, FLAGSTONE);
  pavingGround(m, xx, hofZ, 2.76, 0.56, 0.314, FLAGSTONE);
  if (index % 2 === 0) {
    m.box(xx, 0.314, hofZ, 0.22, 1.05, 0.22, "#7e6850");
    m.crown(xx, 1.02, hofZ, 0.96, 1.65, "#78a466");
  }
}

/** Granite-kerbed Berlin boulevard tree pit with mosaic cobble surround. */
export function berlinTreePit(m: CitySolids, x: number, base: number, z: number, size: number): void {
  const s = Math.min(size, 1.08);
  m.box(x, base, z, 0.9 * s, 0.026, 0.9 * s, MOSAIC);
  m.box(x, base + 0.004, z, 0.68 * s, 0.027, 0.68 * s, "#5f574b");
}

/** Spree-style dressed stone embankment with granite ashlar coping, dark green railings and BVG accents. */
export function berlinCanalQuay(
  m: CitySolids,
  ch: number,
  half: number,
  b: number,
  t: number,
  crossZ: readonly number[],
  dockZs: readonly number[],
): void {
  const cz = (b + t) / 2, span = t - b;
  for (const side of [-1, 1] as const) {
    m.box(ch + side * (half + 0.08), 0.05, cz, 0.98, 0.25, span, "#9a9386");
    pavingGround(m, ch + side * (half + 0.14), cz, 0.8, span, 0.302, FLAGSTONE);
    m.box(ch + side * (half - 0.45), 0.065, cz, 0.22, 0.25, span, "#827c71");
    m.ground(ch + side * (half - 0.45), cz, 0.2, span, 0.316, "#cbc5b8");
    const bx = ch + side * (half - 0.31);
    for (let z = b + 1.4; z < t - 1.2; z += 3.2) {
      if (crossZ.some((bz) => Math.abs(z - bz) < 2.35)) continue;
      if (dockZs.some((dz) => Math.abs(z - dz) < 1.25)) continue;
      m.box(bx, 0.31, z, 0.1, 0.56, 0.1, IRON);
      m.box(bx, 0.87, z, 0.12, 0.05, 0.12, "#4c5f5b");
    }
  }
  const firstBridge = crossZ[1] ?? crossZ[0];
  if (firstBridge !== undefined) berlinBvgTotem(m, ch + half + 0.25, 0.305, firstBridge + 2.4);
}

/** Classic Berlin green-grey swan-neck gas-style street lantern with warm golden glow. */
export function drawBerlinLamp(
  mesh: CitySolids,
  base: readonly [number, number, number],
  scale: number,
  nx: number,
  nz: number,
): void {
  const [x, y, z] = base;
  const box = (height: number, offset: number, w: number, h: number, d: number, ink: Material) =>
    mesh.box(
      x + offset * scale * nx,
      y + height * scale,
      z + offset * scale * nz,
      (nx ? d : w) * scale,
      h * scale,
      (nx ? w : d) * scale,
      ink,
    );
  // Fluted cast-iron base, green-grey post, arched swan-neck arm and hexagonal gas lantern.
  box(0, 0, 0.28, 0.36, 0.28, IRON);
  box(0.36, 0, 0.16, 0.18, 0.16, "#465955");
  box(0.54, 0, 0.1, 1.98, 0.1, IRON);
  box(2.44, 0.28, 0.09, 0.11, 0.62, IRON);
  box(2.52, 0.64, 0.09, 0.1, 0.34, "#465955");
  box(2.38, 0.84, 0.28, 0.12, 0.28, "#2e3c39");
  box(2.14, 0.84, 0.22, 0.26, 0.22, illuminated("#ffe29a"));
  box(2.08, 0.84, 0.18, 0.06, 0.18, IRON);
}

/** Berlin BAMAG U7 Gas-Aufsatzleuchte: sage-iron post, lyre fork, warm 4-mantle teardrop globe and green enamel hood. */
export function drawBerlinGasLantern(
  mesh: CitySolids,
  base: readonly [number, number, number],
  scale: number,
): void {
  const [x, y, z] = base;
  const s = (v: number): number => v * scale;
  const POST = "#68735e", HOOD = "#6e8c6b", IRON_BASE = "#3a4b46";
  mesh.box(x, y, z, s(0.24), s(0.32), s(0.24), IRON_BASE);
  mesh.box(x, y + s(0.32), z, s(0.11), s(1.72), s(0.11), POST);
  mesh.box(x, y + s(2.04), z, s(0.24), s(0.08), s(0.08), POST);
  mesh.box(x, y + s(2.12), z, s(0.22), s(0.28), s(0.22), illuminated("#ffd982"));
  mesh.box(x, y + s(2.40), z, s(0.42), s(0.09), s(0.42), HOOD);
  mesh.box(x, y + s(2.49), z, s(0.22), s(0.08), s(0.22), HOOD);
}

/** Iconic German BVG yellow round Haltestelle (H) stop pole with timetable box. */
export function drawBerlinHaltestelle(m: CitySolids, px: number, pz: number): void {
  m.box(px, -0.02, pz, 0.22, 0.06, 0.22, BVG_DARK);
  m.box(px, 0, pz, 0.06, 1.82, 0.06, BVG_YELLOW);
  // Octagonal/round yellow H-disc framed in dark green with bold green H emblem.
  m.box(px, 1.48, pz, 0.34, 0.34, 0.06, BVG_GREEN);
  m.box(px, 1.51, pz, 0.28, 0.28, 0.072, BVG_YELLOW);
  for (const side of [-1, 1]) {
    const zf = pz + side * 0.039;
    m.box(px - 0.055, 1.56, zf, 0.034, 0.17, 0.008, BVG_GREEN);
    m.box(px + 0.055, 1.56, zf, 0.034, 0.17, 0.008, BVG_GREEN);
    m.box(px, 1.63, zf, 0.12, 0.032, 0.008, BVG_GREEN);
  }
  // Yellow BVG timetable case mid-pole.
  m.box(px, 0.82, pz, 0.22, 0.34, 0.05, BVG_YELLOW);
  for (const side of [-1, 1]) m.box(px, 0.85, pz + side * 0.028, 0.16, 0.24, 0.008, "#f7f3e8");
}

/** Berlin granite-pier and dark-green steel-railing canal bridge. */
export function berlinCanalBridge(m: CitySolids, ch: number, z: number, b: number, channelWidth: number, road: string): void {
  const span = channelWidth + 1.32;
  const northHalf = Math.min(1.8, z - b - 0.03), southHalf = 1.8;
  m.box(ch, 0.085, z + (southHalf - northHalf) / 2, span, 0.25, northHalf + southHalf, "#bdb6a8");
  pavingGround(m, ch, z, span + 0.04, 2.16, 0.345, road);
  const railSpan = span - 0.14;
  const posts = Math.max(4, Math.round(railSpan / 1.35));
  for (const rz of [z - northHalf + 0.06, z + southHalf - 0.06]) {
    m.box(ch, 0.335, rz, railSpan, 0.07, 0.11, "#9f998d");
    m.box(ch, 0.77, rz, railSpan, 0.046, 0.048, IRON);
    m.box(ch, 0.58, rz, railSpan, 0.028, 0.028, "#4c5d5a");
    for (let i = 0; i <= posts; i++) {
      const px = ch - railSpan / 2 + (i * railSpan) / posts;
      const end = i === 0 || i === posts;
      m.box(px, end ? 0.335 : 0.39, rz, end ? 0.11 : 0.044, end ? 0.5 : 0.39, end ? 0.11 : 0.044, end ? "#c8c2b4" : IRON);
    }
  }
}

/** Berlin Kiezpark pavilion with terracotta mansard roof and BVG-yellow Kiez board. */
export function berlinParkPavilion(m: CitySolids, gx: number, gz: number): void {
  m.box(gx, 0.32, gz, 3.32, 0.19, 2.76, FLAGSTONE);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) m.box(gx + a * 1.29, 0.5, gz + b * 1.04, 0.13, 1.59, 0.13, IRON);
  }
  m.roof(gx, 2.06, gz, 3.65, 0.88, 3.16, MANSARD_TILE[0], CORNICE, 1.15);
  berlinBvgTotem(m, gx - 1.95, 0.32, gz + 1.15);
}
