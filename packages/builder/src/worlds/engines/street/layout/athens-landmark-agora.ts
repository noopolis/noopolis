// Athenian Agora & Kolonos Agoraios (c. 400 BC) bespoke 3D landmarks seated on real Copernicus DEM terrain:
// - Temple of Hephaistos (Hephaisteion, 6x13 Doric temple crowning Kolonos Agoraios, outward crepidoma & ribbed marble roof)
// - Tholos (18 m circular dining hall of the 50 prytaneis with conical terracotta roof)
// - New Bouleuterion (Council of 500 hall with Ionic porch, recessed pediment & ribbed terracotta roof)
// - Classical Stoas: Stoa Poikile, Stoa of Zeus Eleutherios (Pi-shaped), Royal Stoa, South Stoa I
// - Southeast Fountain House (Enneakrounos) with Doric porch, water basins & ribbed terracotta roof
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { cap, lathe, polygon, prism } from "./amsterdam-landmark-kit.ts";
import {
  colonnadeRow, crepidoma, doricEntablature, expandRing, frameOf, groundYAt, landmarkElevation,
  local2, localRect, m2u, pedimentRoof, precinctOliveTree, scaleRing,
} from "./athens-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";

export const HEPHAISTEION_TOP = m2u(13.8);
export const THOLOS_TOP = m2u(11.8);
export const BOULEUTERION_TOP = m2u(11.5);
export const STOA_TOP = m2u(10.0);
export const FOUNTAIN_TOP = m2u(7.8);
export const ALTAR_TWELVE_TOP = m2u(3.2);
export const HELIAIA_TOP = m2u(5.4);

/** Temple of Hephaistos (Hephaisteion, c. 449-415 BC): 6x13 Doric temple crowning the real DEM Kolonos Agoraios hillock. */
export function drawHephaisteion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, stylobate = b.rings[0] ?? [], f = frameOf(stylobate);
  const { baseY, skirtY } = landmarkElevation(map, b);
  // Outward-stepping 3-step marble crepidoma (1.15 m tall) with ashlar stereobate skirt gripping the Kolonos slope.
  const styleY = crepidoma(m, stylobate, baseY + m2u(0.6), m2u(1.15), 3, L.marbleShade, m2u(0.45), skirtY);
  const colH = m2u(5.71), colR = m2u(0.48);
  const insetS = f.len / 2 - (colR + m2u(0.16)), insetT = f.wid / 2 - (colR + m2u(0.16));
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, insetS, -insetT), 13, styleY, colH, colR, "doric", L.marble);
  colonnadeRow(m, local2(f, -insetS, insetT), local2(f, insetS, insetT), 13, styleY, colH, colR, "doric", L.marble);
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, -insetS, insetT), 6, styleY, colH, colR, "doric", L.marble);
  colonnadeRow(m, local2(f, insetS, -insetT), local2(f, insetS, insetT), 6, styleY, colH, colR, "doric", L.marble);
  const cellaRing = localRect(f, -f.len * 0.34, f.len * 0.34, -f.wid * 0.28, f.wid * 0.28);
  prism(m, cellaRing, styleY, styleY + colH - m2u(0.2), L.marbleShade, L.marble);
  const entRing = localRect(f, -insetS - colR * 0.85, insetS + colR * 0.85, -insetT - colR * 0.85, insetT + colR * 0.85);
  const eaveY = doricEntablature(m, entRing, styleY + colH, m2u(1.9));
  return pedimentRoof(m, entRing, eaveY, m2u(2.15), L.marbleTile, L.marble, {
    acroteria: true,
    sculptures: true,
    tympanumColor: L.tympanumBlue,
    ribColor: L.marbleTileRib,
    eaveOverhang: m2u(0.65),
    gableOverhang: m2u(0.55),
  });
}

/** The Tholos (c. 470-460 BC): 18 m diameter rotunda of the 50 prytaneis with conical terracotta roof & kitchen annex. */
export function drawTholos(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, [cx, cz] = b.centre;
  const r = Math.min(b.box[1] - b.box[0], b.box[3] - b.box[2]) / 2;
  const { baseY: y0, skirtY } = landmarkElevation(map, b);
  const baseRing = polygon(cx, cz, r * 1.08, 18);
  if (skirtY < y0 - 0.02) prism(m, baseRing, skirtY, y0, L.limestoneDark, L.limestone);
  prism(m, baseRing, y0, y0 + m2u(0.7), L.limestone, L.limestone);
  const wallTop = y0 + m2u(5.8);
  lathe(m, cx, cz, [[r, y0 + m2u(0.7)], [r, wallTop], [r * 1.06, wallTop + m2u(0.55)]], 18, L.plaster);
  // East entrance porch facing the Agora (+x).
  m.box(cx + r * 0.96, y0 + m2u(0.7), cz, m2u(1.6), m2u(3.8), m2u(3.2), L.marble);
  m.box(cx + r * 1.02, y0 + m2u(0.7), cz, m2u(0.4), m2u(3.2), m2u(2.1), L.timber);
  // Northern rectangular kitchen annex (historically excavated on north flank).
  m.box(cx - m2u(1.5), skirtY, cz - r * 1.15, m2u(6.4), (y0 - skirtY) + m2u(4.2), m2u(4.4), L.limestone);
  m.box(cx - m2u(1.5), y0 + m2u(4.2), cz - r * 1.15, m2u(6.8), m2u(0.6), m2u(4.8), L.terracotta);
  // Iconic diamond-tiled conical terracotta roof + bronze crowning finial.
  const apex = wallTop + m2u(4.8);
  lathe(m, cx, cz, [[r * 1.14, wallTop + m2u(0.5)], [r * 0.55, wallTop + m2u(2.9)], [0, apex]], 18, L.terracotta);
  lathe(m, cx, cz, [[m2u(0.3), apex], [m2u(0.5), apex + m2u(0.55)], [0, apex + m2u(1.0)]], 8, L.bronze);
  return apex + m2u(1.0);
}

/** New Bouleuterion (c. 415-406 BC): Council of 500 assembly hall with Ionic porch, recessed pediment & ribbed terracotta roof. */
export function drawBouleuterion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const styleY = crepidoma(m, outer, baseY, m2u(0.95), 2, L.limestone, m2u(0.42), skirtY);
  const hallRing = localRect(f, -f.len * 0.46, f.len * 0.46, -f.wid * 0.44, f.wid * 0.28);
  const wallH = m2u(6.8);
  prism(m, hallRing, styleY, styleY + wallH, L.limestone, L.limestone);
  // South/East Ionic colonnaded entrance porch seated squarely on the stylobate.
  colonnadeRow(m, local2(f, -f.len * 0.4, f.wid * 0.44), local2(f, f.len * 0.4, f.wid * 0.44), 6, styleY, wallH - m2u(0.4), m2u(0.36), "ionic", L.marble);
  prism(m, expandRing(outer, m2u(0.15)), styleY + wallH - m2u(0.4), styleY + wallH + m2u(0.65), L.marble, L.marble);
  const eaveY = styleY + wallH + m2u(0.65);
  return pedimentRoof(m, outer, eaveY, m2u(2.45), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
}

/** Draws a Classical Athenian Doric-Ionic stoa with outward crepidoma, raking-cornice pediments & ribbed terracotta roof. */
export function drawStoa(m: CitySolids, map: CityMap, b: MapBuilding, variant: "poikile" | "zeus" | "royal" | "south"): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const styleY = crepidoma(m, outer, baseY, m2u(0.8), 2, L.limestone, m2u(0.42), skirtY);
  const colH = variant === "royal" ? m2u(4.8) : m2u(5.4);
  const openSide = variant === "south" ? -1 : 1; // South Stoa opens north (-v); others open toward Agora (+v).
  const backT0 = openSide > 0 ? -f.wid * 0.48 : f.wid * 0.08;
  const backT1 = openSide > 0 ? -f.wid * 0.08 : f.wid * 0.48;
  const wallColor = variant === "zeus" ? L.marble : L.limestone;
  // Back wall & rear rooms (South Stoa I has 15 dining/magistrate chambers; Poikile displays mural panels).
  prism(m, localRect(f, -f.len * 0.49, f.len * 0.49, backT0, backT1), styleY, styleY + colH, wallColor, wallColor);
  if (variant === "poikile") {
    const panels = 5;
    for (let i = 0; i < panels; i++) {
      const s = -f.len * 0.36 + (i * f.len * 0.72) / (panels - 1);
      const [px, pz] = local2(f, s, backT1 + openSide * 0.06);
      m.box(px, styleY + m2u(1.4), pz, f.len * 0.12, m2u(2.4), 0.08, i % 2 === 0 ? L.redFrieze : L.blueTriglyph, f.yaw);
    }
  }
  // End walls & Stoa of Zeus Eleutherios projecting Pi-shaped lateral wings with full entablature & ribbed pediment roofs.
  for (const sign of [-1, 1] as const) {
    const endWall = localRect(f, sign * f.len * 0.46, sign * f.len * 0.49, -f.wid * 0.48, f.wid * 0.48);
    prism(m, endWall, styleY, styleY + colH, wallColor, wallColor);
    if (variant === "zeus") {
      const wing = localRect(f, sign * f.len * 0.28, sign * f.len * 0.49, openSide * f.wid * 0.14, openSide * f.wid * 0.64);
      const wingStyle = crepidoma(m, wing, baseY, m2u(0.8), 2, L.marbleShade, m2u(0.35), skirtY);
      colonnadeRow(m, local2(f, sign * f.len * 0.3, openSide * f.wid * 0.6), local2(f, sign * f.len * 0.47, openSide * f.wid * 0.6), 4, wingStyle, colH, m2u(0.36), "doric", L.marble);
      const wingEave = doricEntablature(m, wing, wingStyle + colH, m2u(1.15));
      pedimentRoof(m, wing, wingEave, m2u(1.55), L.terracotta, L.marble, {
        acroteria: true, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.terracottaRib,
      });
    }
  }
  // Front Doric colonnade + inner Ionic row seated squarely on the stylobate.
  const colCount = Math.max(8, Math.round(f.len / m2u(2.6)));
  const frontT = openSide * (f.wid * 0.44);
  colonnadeRow(m, local2(f, -f.len * 0.46, frontT), local2(f, f.len * 0.46, frontT), colCount, styleY, colH, m2u(0.34), "doric", L.marble);
  if (variant !== "royal") {
    colonnadeRow(m, local2(f, -f.len * 0.4, openSide * f.wid * 0.14), local2(f, f.len * 0.4, openSide * f.wid * 0.14), Math.max(4, Math.floor(colCount / 2)), styleY, colH, m2u(0.28), "ionic", L.marbleShade);
  }
  const eaveY = doricEntablature(m, outer, styleY + colH, m2u(1.25));
  return pedimentRoof(m, outer, eaveY, m2u(1.85), L.terracotta, wallColor, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
}

/** Southeast Fountain House (Enneakrounos): Doric columnar porch, stone draw-basins, recessed pediment & ribbed terracotta roof. */
export function drawFountainHouse(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const styleY = crepidoma(m, outer, baseY, m2u(0.7), 2, L.limestone, m2u(0.38), skirtY);
  const colH = m2u(4.4);
  prism(m, localRect(f, -f.len * 0.48, f.len * 0.48, f.wid * 0.18, f.wid * 0.48), styleY, styleY + colH, L.limestone, L.limestone);
  for (const sign of [-1, 1] as const) {
    prism(m, localRect(f, sign * f.len * 0.44, sign * f.len * 0.48, -f.wid * 0.46, f.wid * 0.48), styleY, styleY + colH, L.limestone, L.limestone);
  }
  const basin = localRect(f, -f.len * 0.4, f.len * 0.4, -f.wid * 0.12, f.wid * 0.18);
  prism(m, basin, styleY, styleY + m2u(0.95), L.marbleShade, L.water);
  cap(m, scaleRing(basin, 0.9), styleY + m2u(0.98), L.water, 1.05);
  for (let i = -2; i <= 2; i++) {
    const [sx, sz] = local2(f, i * f.len * 0.15, f.wid * 0.16);
    m.box(sx, styleY + m2u(1.35), sz, m2u(0.32), m2u(0.32), m2u(0.32), L.bronze, f.yaw);
  }
  colonnadeRow(m, local2(f, -f.len * 0.44, -f.wid * 0.42), local2(f, f.len * 0.44, -f.wid * 0.42), 6, styleY, colH, m2u(0.32), "doric", L.marble);
  const eaveY = doricEntablature(m, outer, styleY + colH, m2u(1.0));
  return pedimentRoof(m, outer, eaveY, m2u(1.55), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
}

/** Altar of the Twelve Gods (c. 522 BC): Pentelic marble peribolos enclosure & central stepped altar beside the Panathenaic Way. */
export function drawAltarTwelveGods(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const padY = crepidoma(m, outer, baseY, m2u(0.45), 2, L.marbleShade, m2u(0.3), skirtY);
  const wallH = m2u(1.35), wallT = m2u(0.48);
  // Square Pentelic marble peribolos parapet enclosing the sanctuary, open on the west (-u) entrance.
  prism(m, localRect(f, -f.len * 0.48, f.len * 0.48, -f.wid * 0.48, -f.wid * 0.48 + wallT), padY, padY + wallH, L.marble, L.marbleShade);
  prism(m, localRect(f, -f.len * 0.48, f.len * 0.48, f.wid * 0.48 - wallT, f.wid * 0.48), padY, padY + wallH, L.marble, L.marbleShade);
  prism(m, localRect(f, f.len * 0.48 - wallT, f.len * 0.48, -f.wid * 0.48, f.wid * 0.48), padY, padY + wallH, L.marble, L.marbleShade);
  for (const side of [-1, 1] as const) {
    prism(m, localRect(f, -f.len * 0.48, -f.len * 0.48 + wallT, side * f.wid * 0.22, side * f.wid * 0.48), padY, padY + wallH, L.marble, L.marbleShade);
  }
  // Stepped central marble altar table with bronze offering brazier.
  const altarBase = localRect(f, -m2u(2.1), m2u(2.1), -m2u(1.7), m2u(1.7));
  const altarMid = crepidoma(m, altarBase, padY, m2u(0.55), 2, L.marbleShade, m2u(0.3));
  m.box(f.cx, altarMid, f.cz, m2u(3.2), m2u(1.25), m2u(2.4), L.marble, f.yaw);
  m.box(f.cx, altarMid + m2u(1.25), f.cz, m2u(3.55), m2u(0.24), m2u(2.75), L.marbleShade, f.yaw);
  m.box(f.cx, altarMid + m2u(1.49), f.cz, m2u(0.95), m2u(0.45), m2u(0.95), L.bronze, f.yaw);
  // Pair of plane/olive trees shading the sanctuary beside the Agora edge.
  for (const side of [-1, 1] as const) {
    const [tx, tz] = local2(f, f.len * 0.65, side * f.wid * 0.55);
    precinctOliveTree(m, tx, groundYAt(map, tx, tz), tz, 1.25);
  }
  return altarMid + m2u(2.0);
}

/** Heliaia (Square Peristyle / People's Lawcourt): open-air poros limestone walled court with juror benches and dais. */
export function drawHeliaia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const padY = crepidoma(m, outer, baseY, m2u(0.55), 2, L.limestone, m2u(0.35), skirtY);
  const wallH = m2u(3.8), wallT = m2u(1.2);
  // Open-air gravel court floor inside the limestone peribolos wall.
  cap(m, localRect(f, -f.len * 0.44, f.len * 0.44, -f.wid * 0.44, f.wid * 0.44), padY + 0.03, L.sand, 0.98);
  // Perimeter poros limestone walls with wide northern entrance gateway facing the Agora (-v).
  prism(m, localRect(f, -f.len * 0.5, f.len * 0.5, f.wid * 0.5 - wallT, f.wid * 0.5), padY, padY + wallH, L.limestone, L.limestoneDark);
  prism(m, localRect(f, -f.len * 0.5, -f.len * 0.5 + wallT, -f.wid * 0.5, f.wid * 0.5), padY, padY + wallH, L.limestone, L.limestoneDark);
  prism(m, localRect(f, f.len * 0.5 - wallT, f.len * 0.5, -f.wid * 0.5, f.wid * 0.5), padY, padY + wallH, L.limestone, L.limestoneDark);
  for (const side of [-1, 1] as const) {
    prism(m, localRect(f, side * f.len * 0.16, side * f.len * 0.5, -f.wid * 0.5, -f.wid * 0.5 + wallT), padY, padY + wallH, L.limestone, L.limestoneDark);
  }
  // Covered north entrance portico & interior magistrate dais with tiered stone juror benches.
  const porch = localRect(f, -f.len * 0.2, f.len * 0.2, -f.wid * 0.54, -f.wid * 0.36);
  colonnadeRow(m, local2(f, -f.len * 0.17, -f.wid * 0.5), local2(f, f.len * 0.17, -f.wid * 0.5), 4, padY, m2u(3.6), m2u(0.26), "doric", L.marble);
  pedimentRoof(m, porch, padY + m2u(3.75), m2u(1.1), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
  const [dx, dz] = local2(f, 0, f.wid * 0.24);
  m.box(dx, padY, dz, m2u(6.4), m2u(0.9), m2u(3.2), L.marbleShade, f.yaw);
  for (let row = 0; row < 3; row++) {
    const [bx, bz] = local2(f, 0, -f.wid * 0.16 + row * m2u(2.6));
    m.box(bx, padY, bz, f.len * 0.62, m2u(0.65), m2u(1.0), L.limestone, f.yaw);
  }
  return padY + m2u(4.9);
}
