// Iconic Midtown Manhattan Art Deco skyscrapers drawn at real dimensions inside their OSM footprints:
// Empire State Building (Shreve, Lamb & Harmon, 1931; 443.2 m), Chrysler Building (William Van Alen, 1930; 319 m),
// and 30 Rockefeller Plaza (Raymond Hood, 1933; 260 m).
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { lathe, prism } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

export const nyMetres = (m: number): number => m / CITY_UNIT;

const LIMESTONE = "#d4cbb9";
const LIMESTONE_PALE = "#e2dacb";
const LIMESTONE_DARK = "#b9b09e";
const SPANDREL = "#4d565e";
const GLASS_DARK = "#364654";
const NICKEL_STEEL = "#cfd6dc";
const CHRYSLER_STEEL = "#d9e1e8";
const CHRYSLER_BRICK = "#d8d1c2";
const CHRYSLER_BAND = "#4a5159";
const ROOF_SLATE = "#52585e";
const GOLD_GLOW = illuminated("#ffe8a3");
const WHITE_GLOW = illuminated("#fff6dc");
const RED_BEACON = illuminated("#ff4433");

interface Frame {
  u: Point2;
  v: Point2;
  yaw: number;
  midS: number;
  midT: number;
  lenS: number;
  widT: number;
  at: (s: number, t: number) => Point2;
}

export function landmarkFrame(outer: readonly Point2[]): Frame {
  const { u, v, lo, hi } = orientedBox(outer);
  const midS = (lo[0] + hi[0]) / 2, midT = (lo[1] + hi[1]) / 2;
  const lenS = hi[0] - lo[0], widT = hi[1] - lo[1];
  return {
    u, v, yaw: Math.atan2(u[1], u[0]), midS, midT, lenS, widT,
    at: (s, t) => [u[0] * (midS + s) + v[0] * (midT + t), u[1] * (midS + s) + v[1] * (midT + t)],
  };
}

/** Draws vertical Art Deco window-and-spandrel ribs along both long and short faces of a rectangular tier. */
function artDecoRibs(
  m: CitySolids, f: Frame, sOff: number, tOff: number,
  w: number, d: number, y0: number, y1: number,
  pierColor: Material, stripColor: Material, baysU: number, baysV: number,
): void {
  const h = y1 - y0;
  if (h < 0.2) return;
  for (const side of [-1, 1]) {
    for (let i = 0; i < baysU; i++) {
      const s = sOff + ((i + 0.5) / baysU - 0.5) * (w * 0.86);
      const [x, z] = f.at(s, tOff + side * (d / 2 + 0.04));
      m.box(x, y0, z, Math.max(0.28, (w / baysU) * 0.44), h, 0.14, stripColor, f.yaw);
    }
    for (let i = 0; i < baysV; i++) {
      const t = tOff + ((i + 0.5) / baysV - 0.5) * (d * 0.84);
      const [x, z] = f.at(sOff + side * (w / 2 + 0.04), t);
      m.box(x, y0, z, 0.14, h, Math.max(0.28, (d / baysV) * 0.44), stripColor, f.yaw);
    }
  }
  // Subtle cornice trim cap at top of each setback.
  const [cx, cz] = f.at(sOff, tOff);
  m.box(cx, y1 - 0.25, cz, w + 0.24, 0.28, d + 0.24, pierColor, f.yaw);
}

/** Empire State Building: 5-storey podium, inset light-courts, tiered Art Deco limestone shaft, 86th-floor observatory,
 *  102nd-floor mooring mast and 443.2 m broadcast spire. */
export function drawEmpireState(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const baseH = nyMetres(24);
  prism(m, outer, 0, baseH, LIMESTONE, ROOF_SLATE);
  const [cx, cz] = f.at(0, 0);
  // Base cornice & Fifth Avenue entrance accent.
  m.box(cx, baseH - 0.35, cz, f.lenS * 0.99, 0.4, f.widT * 0.99, LIMESTONE_PALE, f.yaw);

  // Setback tiers at real Empire State proportions (footprint ~129 m x 60 m -> tower ~54 m x 39 m -> crown -> 443.2 m).
  const tiers: readonly [wFrac: number, dFrac: number, y0m: number, y1m: number, baysU: number, baysV: number][] = [
    [0.86, 0.88, 24, 86, 11, 6],
    [0.64, 0.72, 86, 265, 9, 5],
    [0.48, 0.58, 265, 310, 7, 4],
    [0.36, 0.46, 310, 355, 5, 4],
    [0.26, 0.35, 355, 381, 4, 3],
  ];
  for (const [wf, df, y0m, y1m, bu, bv] of tiers) {
    const w = f.lenS * wf, d = f.widT * df, y0 = nyMetres(y0m), y1 = nyMetres(y1m);
    m.box(cx, y0, cz, w, y1 - y0, d, LIMESTONE, f.yaw);
    artDecoRibs(m, f, 0, 0, w, d, y0 + 0.2, y1 - 0.3, LIMESTONE_PALE, SPANDREL, bu, bv);
  }

  // Flanking lower Art Deco setback wings along the 33rd/34th Street broad sides.
  for (const side of [-1, 1]) {
    const [wx, wz] = f.at(side * f.lenS * 0.36, 0);
    m.box(wx, nyMetres(24), wz, f.lenS * 0.14, nyMetres(104), f.widT * 0.62, LIMESTONE_DARK, f.yaw);
    m.box(wx, nyMetres(128), wz, f.lenS * 0.145, 0.35, f.widT * 0.63, LIMESTONE_PALE, f.yaw);
  }

  // Illuminated 86th-floor observatory collar and 102nd-floor nickel-steel mooring mast.
  const obsY = nyMetres(381), mastTop = nyMetres(416), spireTop = nyMetres(443.2);
  m.box(cx, obsY, cz, f.lenS * 0.27, nyMetres(3.5), f.widT * 0.36, WHITE_GLOW, f.yaw);
  lathe(m, cx, cz, [
    [nyMetres(10.5), obsY + nyMetres(3.5)],
    [nyMetres(9.5), nyMetres(402)],
    [nyMetres(7.2), nyMetres(408)],
    [nyMetres(6.2), mastTop],
    [nyMetres(2.2), mastTop + nyMetres(3)],
    [nyMetres(0.8), nyMetres(435)],
    [nyMetres(0.35), spireTop],
  ], 12, NICKEL_STEEL);
  // Illuminated crown ring at the mooring mast observatory.
  lathe(m, cx, cz, [
    [nyMetres(7.6), nyMetres(404)],
    [nyMetres(7.6), nyMetres(408)],
  ], 12, GOLD_GLOW);
  // Aviation red summit beacon.
  m.box(cx, spireTop - 0.4, cz, 0.5, 0.6, 0.5, RED_BEACON);
  return spireTop;
}

/** Chrysler Building: Art Deco brick-and-stone shaft, gargoyle corners, 7-tier stainless-steel sunburst crown
 *  with glowing triangular windows and needle spire to 319 m. */
export function drawChryslerBuilding(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const baseH = nyMetres(52), [cx, cz] = f.at(0, 0);
  prism(m, outer, 0, baseH, CHRYSLER_BRICK, ROOF_SLATE);

  const tiers: readonly [wFrac: number, dFrac: number, y0m: number, y1m: number, bays: number][] = [
    [0.78, 0.78, 52, 118, 7],
    [0.58, 0.58, 118, 197, 5],
    [0.44, 0.44, 197, 212, 4],
  ];
  for (const [wf, df, y0m, y1m, bays] of tiers) {
    const w = f.lenS * wf, d = f.widT * df, y0 = nyMetres(y0m), y1 = nyMetres(y1m);
    m.box(cx, y0, cz, w, y1 - y0, d, CHRYSLER_BRICK, f.yaw);
    artDecoRibs(m, f, 0, 0, w, d, y0 + 0.2, y1 - 0.25, LIMESTONE_PALE, CHRYSLER_BAND, bays, bays);
  }

  // Iconic horizontal dark-and-white automotive brick bands near the upper setback.
  for (const hm of [122, 190, 206]) {
    const w = f.lenS * (hm < 150 ? 0.60 : 0.46), d = f.widT * (hm < 150 ? 0.60 : 0.46);
    m.box(cx, nyMetres(hm), cz, w, nyMetres(2.2), d, CHRYSLER_BAND, f.yaw);
  }

  // Eagle gargoyle projections at the 61st-floor corners (~197 m).
  const gargY = nyMetres(197), halfW = f.lenS * 0.29, halfD = f.widT * 0.29;
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      const [gx, gz] = f.at(su * halfW * 1.08, sv * halfD * 1.08);
      m.box(gx, gargY, gz, nyMetres(4.2), nyMetres(2.4), nyMetres(4.2), CHRYSLER_STEEL, f.yaw + Math.PI / 4);
    }
  }

  // 7-tier terraced stainless-steel Art Deco sunburst crown (212 m -> 276 m) with glowing sunburst bands.
  const crownTiers = 7;
  const crownBase = nyMetres(212), crownTop = nyMetres(278);
  const stepH = (crownTop - crownBase) / crownTiers;
  for (let i = 0; i < crownTiers; i++) {
    const t0 = i / crownTiers, t1 = (i + 1) / crownTiers;
    const scale = 1 - t0 * 0.72;
    const w = f.lenS * 0.44 * scale, d = f.widT * 0.44 * scale;
    const y0 = crownBase + i * stepH, y1 = crownBase + (i + 1) * stepH;
    // Arched metal vault drum + lit sunburst strip.
    m.box(cx, y0, cz, w, stepH * 0.62, d, CHRYSLER_STEEL, f.yaw);
    m.box(cx, y0 + stepH * 0.56, cz, w * 0.88, stepH * 0.46, d * 0.88, CHRYSLER_STEEL, f.yaw);
    const glowW = w * 0.72, glowD = d * 0.72;
    for (const side of [-1, 1]) {
      const [fx, fz] = f.at(0, side * (d / 2 + 0.06));
      m.box(fx, y0 + stepH * 0.24, fz, glowW, stepH * 0.34, 0.14, WHITE_GLOW, f.yaw);
      const [sx, sz] = f.at(side * (w / 2 + 0.06), 0);
      m.box(sx, y0 + stepH * 0.24, sz, 0.14, stepH * 0.34, glowD, WHITE_GLOW, f.yaw);
    }
    void t1;
    void y1;
  }

  // Needle vertex spire rising from 278 m to 319 m.
  const spireTop = nyMetres(319);
  lathe(m, cx, cz, [
    [nyMetres(3.6), crownTop],
    [nyMetres(1.8), nyMetres(294)],
    [nyMetres(0.55), nyMetres(310)],
    [nyMetres(0.18), spireTop],
  ], 8, CHRYSLER_STEEL);
  return spireTop;
}

/** 30 Rockefeller Plaza: Raymond Hood's dramatic stepped Indiana-limestone slab rising symmetrically to 260 m
 *  with vertical fluted piers and Top of the Rock observation decks. */
export function drawRockefellerCenter(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const baseH = nyMetres(28), [cx, cz] = f.at(0, 0);
  prism(m, outer, 0, baseH, LIMESTONE, ROOF_SLATE);

  // Iconic staggered slab setbacks along the long E-W axis (5th Ave to 6th Ave).
  const slabs: readonly [wFrac: number, dFrac: number, y0m: number, y1m: number, bu: number, bv: number][] = [
    [0.92, 0.82, 28, 76, 13, 5],
    [0.76, 0.66, 76, 136, 11, 4],
    [0.60, 0.56, 136, 196, 9, 4],
    [0.44, 0.48, 196, 242, 7, 3],
    [0.34, 0.42, 242, 259.5, 5, 3],
  ];
  for (const [wf, df, y0m, y1m, bu, bv] of slabs) {
    const w = f.lenS * wf, d = f.widT * df, y0 = nyMetres(y0m), y1 = nyMetres(y1m);
    m.box(cx, y0, cz, w, y1 - y0, d, LIMESTONE, f.yaw);
    artDecoRibs(m, f, 0, 0, w, d, y0 + 0.2, y1 - 0.25, LIMESTONE_PALE, GLASS_DARK, bu, bv);
  }
  // Top of the Rock illuminated observation deck parapet.
  const topY = nyMetres(260);
  m.box(cx, nyMetres(257), cz, f.lenS * 0.32, nyMetres(3), f.widT * 0.39, WHITE_GLOW, f.yaw);
  m.box(cx, topY - 0.2, cz, f.lenS * 0.34, 0.3, f.widT * 0.41, LIMESTONE_PALE, f.yaw);
  return topY;
}
