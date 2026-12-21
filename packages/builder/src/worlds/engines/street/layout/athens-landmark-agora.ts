// Athenian Agora & Kolonos Agoraios (c. 400 BC) bespoke 3D landmarks seated on real Copernicus DEM terrain:
// - Temple of Hephaistos (6x13 Doric temple with poros bottom step, sculpted metopes, cella frieze & sanctuary planting rows)
// - Tholos (18 m circular prytaneis rotunda with poros orthostates, ribbed conical terracotta roof & gabled kitchen annex)
// - New Bouleuterion (Council of 500 hall with south-facing Ionic porch, bronze doors & ribbed terracotta roof)
// - Classical Stoas oriented dynamically toward the Agora plaza: Stoa of Zeus Eleutherios (Pi-shaped + statue),
//   Royal Stoa (c. 400 BC law-code wings + lithos oath stone), Stoa Poikile (murals + Spartan shields), South Stoa I
// - Southeast Fountain House (Enneakrounos), Altar of the Twelve Gods & Heliaia (north-facing people's lawcourt)
import type { CitySolids } from "../../../shared/layout/index.ts";
import { cap, lathe, polygon, prism } from "./amsterdam-landmark-kit.ts";
import {
  colonnadeRow, crepidoma, doricEntablature, expandRing, frameOf, groundYAt, ionicEntablature,
  landmarkElevation, local2, localRect, m2u, pedimentRoof, precinctOliveTree, scaleRing, towardsV,
} from "./athens-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

export const HEPHAISTEION_TOP = m2u(13.8);
export const THOLOS_TOP = m2u(11.8);
export const BOULEUTERION_TOP = m2u(11.5);
export const STOA_TOP = m2u(10.0);
export const FOUNTAIN_TOP = m2u(7.8);
export const ALTAR_TWELVE_TOP = m2u(3.2);
export const HELIAIA_TOP = m2u(5.4);

function agoraCenter(map: CityMap): Point2 {
  const agora = map.cover.find((c) => c.name === "Athenian Agora");
  return agora ? [(agora.box[0] + agora.box[1]) * 0.5, (agora.box[2] + agora.box[3]) * 0.5] : [0, -50];
}

/** Temple of Hephaistos (c. 449-415 BC): 6x13 Doric temple crowning Kolonos Agoraios with poros bottom step & sanctuary grove. */
export function drawHephaisteion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, stylobate = b.rings[0] ?? [], f = frameOf(stylobate);
  const { baseY, skirtY } = landmarkElevation(map, b);
  // Attested ASCSA detail: lowest crepidoma step in darker poros limestone under two Pentelic marble steps.
  const styleY = crepidoma(m, stylobate, baseY + m2u(0.6), m2u(1.15), 3, L.marbleShade, m2u(0.45), skirtY, L.poros);
  const colH = m2u(5.71), colR = m2u(0.48);
  const insetS = f.len / 2 - (colR + m2u(0.16)), insetT = f.wid / 2 - (colR + m2u(0.16));
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, insetS, -insetT), 13, styleY, colH, colR, "doric", L.marble, 10);
  colonnadeRow(m, local2(f, -insetS, insetT), local2(f, insetS, insetT), 13, styleY, colH, colR, "doric", L.marble, 10);
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, -insetS, insetT), 6, styleY, colH, colR, "doric", L.marble, 10);
  colonnadeRow(m, local2(f, insetS, -insetT), local2(f, insetS, insetT), 6, styleY, colH, colR, "doric", L.marble, 10);
  // Inner cella with continuous Ionic porch frieze and bronze east portal.
  const cellaRing = localRect(f, -f.len * 0.34, f.len * 0.34, -f.wid * 0.28, f.wid * 0.28);
  prism(m, cellaRing, styleY, styleY + colH - m2u(0.95), L.marbleShade, L.marble);
  ionicEntablature(m, cellaRing, styleY + colH - m2u(0.95), m2u(0.75), L.tympanumBlue, true);
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  const [dx, dz] = local2(f, eastSign * (f.len * 0.34 + m2u(0.06)), 0);
  m.box(dx, styleY, dz, m2u(0.24), m2u(4.3), m2u(2.4), L.bronzeDark, f.yaw);
  const entRing = localRect(f, -insetS - colR * 0.85, insetS + colR * 0.85, -insetT - colR * 0.85, insetT + colR * 0.85);
  const eaveY = doricEntablature(m, entRing, styleY + colH, m2u(1.9), true);
  // Sanctuary planting rows (attested rock-cut planting pits flanking north and south of the Hephaisteion).
  for (const side of [-1, 1] as const) {
    for (const sFrac of [-0.32, 0, 0.32]) {
      const [tx, tz] = local2(f, f.len * sFrac, side * (f.wid * 0.5 + m2u(4.2)));
      precinctOliveTree(m, tx, groundYAt(map, tx, tz), tz, 0.72);
    }
  }
  return pedimentRoof(m, entRing, eaveY, m2u(2.15), L.marbleTile, L.marble, {
    acroteria: true, sculptures: true, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
    eaveOverhang: m2u(0.65), gableOverhang: m2u(0.55),
  });
}

/** The Tholos (c. 470-460 BC): 18 m diameter rotunda of the 50 prytaneis with ribbed conical terracotta roof & kitchen annex. */
export function drawTholos(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, [cx, cz] = b.centre;
  const r = Math.min(b.box[1] - b.box[0], b.box[3] - b.box[2]) / 2;
  const { baseY: y0, skirtY } = landmarkElevation(map, b);
  const baseRing = polygon(cx, cz, r * 1.09, 20);
  if (skirtY < y0 - 0.02) prism(m, baseRing, skirtY, y0, L.limestoneDark, L.limestone);
  prism(m, baseRing, y0, y0 + m2u(0.75), L.poros, L.limestone);
  // Poros orthostate lower band, plastered mudbrick upper drum, and projecting stone cornice ring.
  const wallY = y0 + m2u(0.75), orthH = m2u(1.45), wallTop = y0 + m2u(5.85);
  lathe(m, cx, cz, [[r * 1.02, wallY], [r * 1.02, wallY + orthH]], 20, L.limestone);
  lathe(m, cx, cz, [[r, wallY + orthH], [r, wallTop], [r * 1.07, wallTop + m2u(0.45)]], 20, L.plaster);
  // East marble-framed doorway opening toward the Agora (+x).
  m.box(cx + r * 0.96, wallY, cz, m2u(0.9), m2u(3.6), m2u(2.8), L.marble);
  m.box(cx + r * 1.01, wallY, cz, m2u(0.32), m2u(3.15), m2u(2.0), L.bronzeDark);
  m.box(cx + r * 0.98, wallY + m2u(3.55), cz, m2u(1.1), m2u(0.35), m2u(3.2), L.marbleShade);
  // Northern rectangular kitchen annex with pitched terracotta roof.
  const kCx = cx - m2u(1.4), kCz = cz - r * 1.15;
  m.box(kCx, skirtY, kCz, m2u(6.4), (y0 - skirtY) + m2u(4.1), m2u(4.4), L.limestone);
  const kRing: Point2[] = [
    [kCx - m2u(3.2), kCz - m2u(2.2)], [kCx + m2u(3.2), kCz - m2u(2.2)],
    [kCx + m2u(3.2), kCz + m2u(2.2)], [kCx - m2u(3.2), kCz + m2u(2.2)],
  ];
  pedimentRoof(m, kRing, y0 + m2u(4.1), m2u(1.15), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.plaster, ribColor: L.terracottaRib,
  });
  // Iconic diamond-tiled conical terracotta roof (skias) with 12 radial cover-tile ribs & bronze finial.
  const eaveY = wallTop + m2u(0.42), apex = wallTop + m2u(4.85);
  lathe(m, cx, cz, [[r * 1.14, eaveY], [r * 0.58, eaveY + m2u(2.35)], [0, apex]], 20, L.terracotta);
  const ribCount = 12;
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a), perpX = -sa * m2u(0.14), perpZ = ca * m2u(0.14);
    m.face([
      [cx + ca * r * 1.14 - perpX, eaveY + m2u(0.12), cz + sa * r * 1.14 - perpZ],
      [cx + ca * r * 1.14 + perpX, eaveY + m2u(0.12), cz + sa * r * 1.14 + perpZ],
      [cx + perpX * 0.4, apex + m2u(0.08), cz + perpZ * 0.4],
      [cx - perpX * 0.4, apex + m2u(0.08), cz - perpZ * 0.4],
    ], L.terracottaRib, 0.9);
  }
  lathe(m, cx, cz, [[m2u(0.32), apex], [m2u(0.48), apex + m2u(0.45)], [m2u(0.22), apex + m2u(0.85)], [0, apex + m2u(1.15)]], 8, L.bronze);
  return apex + m2u(1.15);
}

/** New Bouleuterion (c. 415-406 BC): Council of 500 hall with south-facing Ionic porch, bronze portal & ribbed terracotta roof.
 *  Its long axis runs north to south, so the porch takes whichever side of the footprint faces south. */
export function drawBouleuterion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], g = frameOf(outer);
  // Turn the frame a quarter (u to v, v to -u, same handedness) when its short axis runs east to west.
  const f = Math.abs(g.v[1]) >= Math.abs(g.u[1]) ? g
    : { ...g, u: g.v, v: [-g.u[0], -g.u[1]] as Point2, len: g.wid, wid: g.len, yaw: Math.atan2(g.v[1], g.v[0]) };
  const { baseY, skirtY } = landmarkElevation(map, b);
  // Orient Ionic entrance porch toward the south passage leading to the Tholos (+z in world space).
  const porchSide: 1 | -1 = f.v[1] >= 0 ? 1 : -1;
  const styleY = crepidoma(m, outer, baseY, m2u(0.95), 2, L.poros, m2u(0.42), skirtY);
  const hallT0 = porchSide > 0 ? -f.wid * 0.46 : -f.wid * 0.28;
  const hallT1 = porchSide > 0 ? f.wid * 0.28 : f.wid * 0.46;
  const wallH = m2u(6.8);
  prism(m, localRect(f, -f.len * 0.46, f.len * 0.46, hallT0, hallT1), styleY, styleY + wallH, L.limestone, L.limestone);
  // Recessed bronze entrance portal under the south Ionic porch.
  const doorT = porchSide > 0 ? hallT1 + m2u(0.06) : hallT0 - m2u(0.06);
  const [dx, dz] = local2(f, 0, doorT);
  m.box(dx, styleY, dz, m2u(3.2), m2u(4.4), m2u(0.26), L.marble, f.yaw);
  m.box(dx, styleY, dz, m2u(2.5), m2u(4.0), m2u(0.32), L.bronzeDark, f.yaw);
  colonnadeRow(m, local2(f, -f.len * 0.4, porchSide * f.wid * 0.44), local2(f, f.len * 0.4, porchSide * f.wid * 0.44), 6, styleY, wallH - m2u(0.4), m2u(0.36), "ionic", L.marble, 8);
  const eaveY = ionicEntablature(m, outer, styleY + wallH - m2u(0.35), m2u(1.05), L.redFrieze, false);
  return pedimentRoof(m, outer, eaveY, m2u(2.45), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
}

/** Stoa of Zeus Eleutherios (c. 430-420 BC): Pi-shaped Pentelic/poros Doric stoa with hexastyle projecting wings,
 *  wider central colonnade, unfluted inner Ionic row, Hymettian bottom step and wing Nike acroteria (Thompson 1937; Agora XIV). */
function drawStoaOfZeus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const [acx, acz] = agoraCenter(map);
  const openSide = towardsV(f, acx, acz);
  const mainDepth = Math.min(f.wid * 0.72, m2u(10.73));
  const wingW = Math.min(f.len * 0.28, m2u(10.6));
  const tBack = -openSide * (f.wid / 2);
  const tMainFront = tBack + openSide * mainDepth;
  const tWingFront = openSide * (f.wid / 2);
  const colH = m2u(4.323), colR = m2u(0.393), entH = m2u(1.28), pedRise = m2u(1.2);
  const wallT = m2u(0.7);

  // Main hall crepidoma (3 steps, 0.35 m tread; dark Hymettian marble bottom step under two Pentelic steps).
  const mainRect = localRect(f, -f.len / 2, f.len / 2, Math.min(tBack, tMainFront), Math.max(tBack, tMainFront));
  const styleY = crepidoma(m, mainRect, baseY, m2u(0.85), 3, L.marbleShade, m2u(0.35), skirtY, L.eleusinian);
  // Solid Aeginetan poros back wall.
  prism(m, localRect(f, -f.len / 2, f.len / 2, Math.min(tBack, tBack + openSide * wallT), Math.max(tBack, tBack + openSide * wallT)), styleY, styleY + colH, L.limestone, L.limestone);
  // Central recessed Doric colonnade (wider 3-metope spacing, 8 bays between the two projecting wings).
  const mainColT = tMainFront - openSide * m2u(0.45);
  colonnadeRow(m, local2(f, -f.len / 2 + wingW, mainColT), local2(f, f.len / 2 - wingW, mainColT), 9, styleY, colH, colR, "doric", L.marble, 8);
  // Interior unfluted Ionic colonnade along the central axis (6.036 m spacing, rising to support the sloped roof).
  colonnadeRow(m, local2(f, -f.len / 2 + m2u(4.5), tBack + openSide * mainDepth * 0.5), local2(f, f.len / 2 - m2u(4.5), tBack + openSide * mainDepth * 0.5), 7, styleY, m2u(5.25), m2u(0.343), "ionic", L.marbleShade, 8);
  const mainEave = doricEntablature(m, mainRect, styleY + colH, entH);
  let topY = pedimentRoof(m, mainRect, mainEave, pedRise, L.terracotta, L.marble, {
    acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.terracottaRib,
  });

  // North and south projecting wings (10.60 m wide, projecting 5.86 m east) with hexastyle prostyle facades.
  for (const sign of [-1, 1] as const) {
    const sInner = sign * (f.len / 2 - wingW), sOuter = sign * (f.len / 2);
    const s0 = Math.min(sInner, sOuter), s1 = Math.max(sInner, sOuter);
    const wingRect = localRect(f, s0, s1, Math.min(tMainFront, tWingFront), Math.max(tMainFront, tWingFront));
    const wStyle = crepidoma(m, wingRect, baseY, m2u(0.85), 3, L.marbleShade, m2u(0.35), skirtY, L.eleusinian);
    // Outer flank wall ends in an anta one intercolumniation (2.012 m) short of the prostyle east front.
    const tAnta = tWingFront - openSide * m2u(2.012);
    const wS0 = Math.min(sOuter, sOuter - sign * wallT), wS1 = Math.max(sOuter, sOuter - sign * wallT);
    prism(m, localRect(f, wS0, wS1, Math.min(tBack, tAnta), Math.max(tBack, tAnta)), wStyle, wStyle + colH, L.limestone, L.limestone);
    // Hexastyle (6-column) east Doric facade and 3-bay inner flank return.
    const frontT = tWingFront - openSide * m2u(0.45);
    colonnadeRow(m, local2(f, s0 + m2u(0.45), frontT), local2(f, s1 - m2u(0.45), frontT), 6, wStyle, colH, colR, "doric", L.marble, 8);
    const innerS = sInner + sign * m2u(0.45);
    colonnadeRow(m, local2(f, innerS, tMainFront + openSide * m2u(1.45)), local2(f, innerS, tWingFront - openSide * m2u(2.0)), 2, wStyle, colH, colR, "doric", L.marble, 8);
    const wEave = doricEntablature(m, wingRect, wStyle + colH, entH);
    // Wing roof ridge meets the main hall ridge and projects east to a pedimented facade crowned by Nike acroteria.
    const tRidge = tBack + openSide * (mainDepth * 0.5);
    const wingRoofRect = localRect(f, s0, s1, Math.min(tRidge, tWingFront), Math.max(tRidge, tWingFront));
    const wingTop = pedimentRoof(m, wingRoofRect, wEave, pedRise, L.terracotta, L.marble, {
      acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.terracottaRib,
    });
    // Acroteria only on the east-facing wing pediment (flying marble Nikai at corners, central acroterion at apex; Thompson 1937 p. 37).
    const rakingH = Math.min(m2u(0.38), pedRise * 0.16), acroT = tWingFront + openSide * m2u(0.35), sMid = (s0 + s1) / 2;
    const [ax, az] = local2(f, sMid, acroT);
    m.box(ax, wEave + pedRise + rakingH, az, m2u(0.65), m2u(0.55), m2u(0.45), L.terracotta, f.yaw);
    for (const cS of [s0, s1]) {
      const [kx, kz] = local2(f, cS, acroT);
      m.box(kx, wEave + rakingH, kz, m2u(0.45), m2u(0.58), m2u(0.38), L.marble, f.yaw);
    }
    topY = Math.max(topY, wingTop + m2u(0.55));
  }

  // Bronze statue of Zeus Eleutherios on a marble pedestal in the forecourt between the projecting wings.
  const [zx, zz] = local2(f, 0, tMainFront + openSide * m2u(4.5));
  const zy = groundYAt(map, zx, zz);
  m.box(zx, zy, zz, m2u(2.4), m2u(1.3), m2u(2.4), L.marbleShade, f.yaw);
  lathe(m, zx, zz, [[m2u(0.55), zy + m2u(1.3)], [m2u(0.45), zy + m2u(3.2)], [m2u(0.3), zy + m2u(3.7)]], 8, L.bronze);
  return topY;
}

/** Classical Athenian Doric-Ionic stoa oriented dynamically toward the Agora plaza, with period-specific features. */
export function drawStoa(m: CitySolids, map: CityMap, b: MapBuilding, variant: "poikile" | "zeus" | "royal" | "south"): number {
  if (variant === "zeus") return drawStoaOfZeus(m, map, b);
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const [acx, acz] = agoraCenter(map);
  const openSide = towardsV(f, acx, acz);
  const styleY = crepidoma(m, outer, baseY, m2u(0.85), 2, L.poros, m2u(0.42), skirtY);
  const colH = variant === "royal" ? m2u(4.6) : m2u(5.3);
  const backT0 = openSide > 0 ? -f.wid * 0.48 : f.wid * 0.12;
  const backT1 = openSide > 0 ? -f.wid * 0.12 : f.wid * 0.48;
  const wallColor = L.limestone;
  // Back wall & rear rooms (South Stoa I: 15 dining chambers; Poikile: mural panels + captured Spartan bronze shields).
  prism(m, localRect(f, -f.len * 0.49, f.len * 0.49, backT0, backT1), styleY, styleY + colH, wallColor, wallColor);
  const innerFaceT = openSide > 0 ? backT1 + m2u(0.08) : backT0 - m2u(0.08);
  if (variant === "poikile") {
    for (let i = 0; i < 5; i++) {
      const s = -f.len * 0.36 + (i * f.len * 0.72) / 4;
      const [px, pz] = local2(f, s, innerFaceT);
      m.box(px, styleY + m2u(1.3), pz, f.len * 0.12, m2u(2.4), 0.1, i % 2 === 0 ? L.redFrieze : L.blueTriglyph, f.yaw);
      m.box(px, styleY + m2u(3.95), pz, m2u(0.85), m2u(0.85), 0.12, L.bronze, f.yaw);
    }
  } else if (variant === "south") {
    for (let i = 0; i < 11; i++) {
      const s = -f.len * 0.42 + (i * f.len * 0.84) / 10;
      const [dx, dz] = local2(f, s, innerFaceT);
      m.box(dx, styleY, dz, m2u(1.35), m2u(2.7), 0.1, L.timber, f.yaw);
    }
  }
  // End walls & Royal Stoa c. 400 BC law-code wings.
  for (const sign of [-1, 1] as const) {
    prism(m, localRect(f, sign * f.len * 0.46, sign * f.len * 0.49, -f.wid * 0.48, f.wid * 0.48), styleY, styleY + colH, wallColor, wallColor);
    if (variant === "royal") {
      // Attested c. 400 BC projecting small end wings holding the revised law stelae (kyrbeis) of Solon & Drakon.
      const wing = localRect(f, sign * f.len * 0.32, sign * f.len * 0.49, openSide * f.wid * 0.42, openSide * f.wid * 0.72);
      const wStyle = crepidoma(m, wing, baseY, m2u(0.65), 2, L.poros, m2u(0.3), skirtY);
      colonnadeRow(m, local2(f, sign * f.len * 0.34, openSide * f.wid * 0.68), local2(f, sign * f.len * 0.47, openSide * f.wid * 0.68), 3, wStyle, colH * 0.86, m2u(0.28), "doric", L.marble, 8);
      const [sx, sz] = local2(f, sign * f.len * 0.4, openSide * f.wid * 0.56);
      m.box(sx, wStyle, sz, m2u(1.6), m2u(1.85), m2u(0.28), L.marbleWarm, f.yaw);
      prism(m, expandRing(wing, m2u(0.18)), wStyle + colH * 0.86, wStyle + colH * 0.86 + m2u(0.65), L.marble, L.terracotta);
    }
  }
  // Front Doric colonnade + inner Ionic row opening cleanly toward the Agora.
  const colCount = variant === "royal" ? 8 : Math.max(8, Math.round(f.len / m2u(2.6)));
  const frontT = openSide * (f.wid * 0.44);
  colonnadeRow(m, local2(f, -f.len * 0.46, frontT), local2(f, f.len * 0.46, frontT), colCount, styleY, colH, m2u(0.34), "doric", L.marble, 8);
  if (variant !== "royal") {
    colonnadeRow(m, local2(f, -f.len * 0.4, openSide * f.wid * 0.14), local2(f, f.len * 0.4, openSide * f.wid * 0.14), Math.max(4, Math.floor(colCount / 2)), styleY, colH, m2u(0.28), "ionic", L.marbleShade, 8);
  }
  // Lithos oath stone in front of the Royal Stoa.
  if (variant === "royal") {
    const [lx, lz] = local2(f, 0, openSide * (f.wid * 0.62));
    m.box(lx, groundYAt(map, lx, lz), lz, m2u(2.9), m2u(0.75), m2u(1.15), L.poros, f.yaw);
  }
  const eaveY = doricEntablature(m, outer, styleY + colH, m2u(1.25));
  return pedimentRoof(m, outer, eaveY, m2u(1.85), L.terracotta, wallColor, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
}

/** Southeast Fountain House (Enneakrounos): north-facing Doric porch, stone draw-basins, bronze lion-head spouts & tiled roof. */
export function drawFountainHouse(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const [acx, acz] = agoraCenter(map);
  const openSide = towardsV(f, acx, acz);
  const styleY = crepidoma(m, outer, baseY, m2u(0.75), 2, L.poros, m2u(0.38), skirtY);
  const colH = m2u(4.4);
  const backT0 = openSide > 0 ? -f.wid * 0.48 : f.wid * 0.18;
  const backT1 = openSide > 0 ? -f.wid * 0.18 : f.wid * 0.48;
  prism(m, localRect(f, -f.len * 0.48, f.len * 0.48, backT0, backT1), styleY, styleY + colH, L.limestone, L.limestone);
  for (const sign of [-1, 1] as const) {
    prism(m, localRect(f, sign * f.len * 0.44, sign * f.len * 0.48, -f.wid * 0.46, f.wid * 0.48), styleY, styleY + colH, L.limestone, L.limestone);
  }
  const basin = localRect(f, -f.len * 0.4, f.len * 0.4, -f.wid * 0.14, f.wid * 0.14);
  prism(m, basin, styleY, styleY + m2u(0.95), L.marbleShade, L.water);
  cap(m, scaleRing(basin, 0.9), styleY + m2u(0.98), L.water, 1.05);
  for (let i = -2; i <= 2; i++) {
    const [sx, sz] = local2(f, i * f.len * 0.15, -openSide * f.wid * 0.16);
    m.box(sx, styleY + m2u(1.35), sz, m2u(0.34), m2u(0.34), m2u(0.36), L.bronze, f.yaw);
  }
  colonnadeRow(m, local2(f, -f.len * 0.44, openSide * f.wid * 0.42), local2(f, f.len * 0.44, openSide * f.wid * 0.42), 6, styleY, colH, m2u(0.32), "doric", L.marble, 8);
  const eaveY = doricEntablature(m, outer, styleY + colH, m2u(1.0));
  return pedimentRoof(m, outer, eaveY, m2u(1.55), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
}

/** Altar of the Twelve Gods (c. 522 BC): Pentelic marble peribolos enclosure, horned altar & olive trees beside Panathenaic Way. */
export function drawAltarTwelveGods(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const padY = crepidoma(m, outer, baseY, m2u(0.5), 2, L.marbleShade, m2u(0.32), skirtY);
  const wallH = m2u(1.42), wallT = m2u(0.46);
  const segs: readonly [number, number, number, number][] = [
    [-f.len * 0.48, f.len * 0.48, -f.wid * 0.48, -f.wid * 0.48 + wallT],
    [-f.len * 0.48, f.len * 0.48, f.wid * 0.48 - wallT, f.wid * 0.48],
    [f.len * 0.48 - wallT, f.len * 0.48, -f.wid * 0.48, f.wid * 0.48],
    [-f.len * 0.48, -f.len * 0.48 + wallT, -f.wid * 0.48, -f.wid * 0.22],
    [-f.len * 0.48, -f.len * 0.48 + wallT, f.wid * 0.22, f.wid * 0.48],
  ];
  for (const [s0, s1, t0, t1] of segs) {
    const r = localRect(f, s0, s1, t0, t1);
    prism(m, r, padY, padY + wallH, L.marble, L.marbleShade);
    prism(m, expandRing(r, m2u(0.08)), padY + wallH, padY + wallH + m2u(0.18), L.marbleWarm, L.marble);
  }
  const altarBase = localRect(f, -m2u(2.15), m2u(2.15), -m2u(1.75), m2u(1.75));
  const altarMid = crepidoma(m, altarBase, padY, m2u(0.55), 2, L.marbleShade, m2u(0.3));
  m.box(f.cx, altarMid, f.cz, m2u(3.25), m2u(1.25), m2u(2.4), L.marble, f.yaw);
  m.box(f.cx, altarMid + m2u(1.25), f.cz, m2u(3.6), m2u(0.26), m2u(2.75), L.marbleWarm, f.yaw);
  for (const side of [-1, 1] as const) {
    const [hx, hz] = local2(f, side * m2u(1.45), 0);
    m.box(hx, altarMid + m2u(1.51), hz, m2u(0.42), m2u(0.35), m2u(2.5), L.marble, f.yaw);
  }
  m.box(f.cx, altarMid + m2u(1.51), f.cz, m2u(0.95), m2u(0.45), m2u(0.95), L.bronze, f.yaw);
  for (const side of [-1, 1] as const) {
    const [tx, tz] = local2(f, f.len * 0.68, side * f.wid * 0.56);
    precinctOliveTree(m, tx, groundYAt(map, tx, tz), tz, 1.1);
  }
  return altarMid + m2u(2.0);
}

/** Heliaia (People's Lawcourt): open-air poros limestone walled court oriented north toward the Agora with juror benches. */
export function drawHeliaia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const [acx, acz] = agoraCenter(map);
  const openSide = towardsV(f, acx, acz);
  const padY = crepidoma(m, outer, baseY, m2u(0.6), 2, L.poros, m2u(0.35), skirtY);
  const wallH = m2u(3.8), wallT = m2u(1.15);
  cap(m, localRect(f, -f.len * 0.44, f.len * 0.44, -f.wid * 0.44, f.wid * 0.44), padY + 0.03, L.sand, 0.98);
  const backT = -openSide * f.wid * 0.5;
  const frontT = openSide * f.wid * 0.5;
  prism(m, localRect(f, -f.len * 0.5, f.len * 0.5, Math.min(backT, backT + openSide * wallT), Math.max(backT, backT + openSide * wallT)), padY, padY + wallH, L.limestone, L.limestoneDark);
  prism(m, localRect(f, -f.len * 0.5, -f.len * 0.5 + wallT, -f.wid * 0.5, f.wid * 0.5), padY, padY + wallH, L.limestone, L.limestoneDark);
  prism(m, localRect(f, f.len * 0.5 - wallT, f.len * 0.5, -f.wid * 0.5, f.wid * 0.5), padY, padY + wallH, L.limestone, L.limestoneDark);
  for (const side of [-1, 1] as const) {
    const s0 = Math.min(side * f.len * 0.18, side * f.len * 0.5), s1 = Math.max(side * f.len * 0.18, side * f.len * 0.5);
    prism(m, localRect(f, s0, s1, Math.min(frontT, frontT - openSide * wallT), Math.max(frontT, frontT - openSide * wallT)), padY, padY + wallH, L.limestone, L.limestoneDark);
  }
  const pT0 = Math.min(openSide * f.wid * 0.36, openSide * f.wid * 0.56);
  const pT1 = Math.max(openSide * f.wid * 0.36, openSide * f.wid * 0.56);
  const porch = localRect(f, -f.len * 0.22, f.len * 0.22, pT0, pT1);
  colonnadeRow(m, local2(f, -f.len * 0.19, openSide * f.wid * 0.52), local2(f, f.len * 0.19, openSide * f.wid * 0.52), 4, padY, m2u(3.6), m2u(0.28), "doric", L.marble, 8);
  pedimentRoof(m, porch, padY + m2u(3.75), m2u(1.15), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
  const [dx, dz] = local2(f, 0, -openSide * f.wid * 0.24);
  m.box(dx, padY, dz, m2u(6.4), m2u(0.95), m2u(3.2), L.marbleShade, f.yaw);
  for (let row = 0; row < 4; row++) {
    const [bx, bz] = local2(f, 0, openSide * (f.wid * 0.18 - row * m2u(2.3)));
    m.box(bx, padY, bz, f.len * 0.62, m2u(0.65), m2u(1.0), L.timber, f.yaw);
  }
  return padY + m2u(4.9);
}
