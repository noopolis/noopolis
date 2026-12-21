// Central Campus Martius AD 320 monumental core: Pantheon (43.3 m Hadrianic rotunda, oculus, coffered interior,
// octastyle grey/pink Egyptian granite pronaos, Augustus/Agrippa & cult statues), Basilica of Neptune,
// Saepta Julia (Porticus Argonautarum & Meleagri luxury bazaar), Iseum & Serapeum Campense (with Isis, Serapis,
// reclining Nile & Tiber river gods, Egyptian sphinxes & Ramses II obelisks), and Temple of Minerva Chalcidica.
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, ancientTholosTemple, subRect } from "./ancient-building-kit.ts";
import { ancientVaultedBasilica } from "./ancient-basilica-kit.ts";
import {
  egyptianObelisk, egyptianSphinx, enthronedStatue, recliningRiverGod, standingStatue,
} from "./ancient-statue-kit.ts";
import {
  landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, walls, type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

export const PANTHEON_TOP = m2u(45.5);
export const PANTHEON_FORECOURT_TOP = m2u(13.5);
export const BASILICA_NEPTUNI_TOP = m2u(26);
export const SAEPTA_TOP = m2u(15.5);
export const ISEUM_TOP = m2u(17);
export const MINERVA_TOP = m2u(18);

/** Orientation sign (+1 or -1) along f.u that points north (-z in world coordinates). */
function northSignOf(f: LandmarkFrame): 1 | -1 {
  return f.u[1] <= 0 ? 1 : -1;
}

/** Hadrianic Pantheon (AD 118-125, restored AD 202): 56 m outer rotunda (43.3 m interior dome), stepped concrete
 *  rings clad in gilded bronze tiles with open 8.9 m oculus, interior coffered shell & 7 radial exedrae housing
 *  Mars, Venus, enthroned Jupiter & planetary gods, 34 x 13.6 m octastyle Egyptian granite pronaos with Augustus
 *  and Agrippa statues in apsed niches, and patinated cast-bronze double doors. */
export function drawPantheon(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const nSign = northSignOf(f), northYaw = nSign > 0 ? f.yaw : f.yaw + Math.PI;
  const marble = ancientPaint("whiteMarble", L.marble), stucco = ancientPaint("plaster", S.stucco);
  const trav = ancientPaint("limestone", L.stone), greyGr = ancientPaint("limestone", S.greyGranite);
  const pinkGr = ancientPaint("limestone", S.pinkGranite), giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const porphyry = ancientPaint("colouredMarble", S.porphyry), bronze = ancientPaint("bronze", S.bronze);
  const gilt = ancientPaint("bronze", S.giltBronze), sectile = ancientPaint("sectile", L.marble);

  retainingPlinth(m, map, outer, y0, trav);
  const podH = m2u(1.4), podium = y0 + podH;
  prism(m, outer, y0, podium, trav, marble);

  // Rotunda centre sits 27.6 m from the south apex of the composite rotunda+pronaos keyhole footprint!
  const rotU = -nSign * Math.max(m2u(5), f.halfU - m2u(27.6));
  const [rx, rz] = f.at(rotU, 0);
  const outerR = m2u(27.6), innerR = m2u(21.65), oculusR = m2u(4.45);
  const drumH = m2u(30.4), tier1 = podium + m2u(10.8), tier2 = podium + m2u(20.6), drumTop = podium + drumH;

  // Lower exterior drum clad in white Pentelic marble veneer; upper two zones in ivory ashlar-scored lime stucco.
  lathe(m, rx, rz, [[outerR, podium], [outerR, tier1]], 28, marble);
  lathe(m, rx, rz, [[outerR * 1.015, tier1 - m2u(0.7)], [outerR * 1.015, tier1 + m2u(0.25)]], 28, marble);
  lathe(m, rx, rz, [[outerR, tier1], [outerR, tier2]], 28, stucco);
  lathe(m, rx, rz, [[outerR * 1.015, tier2 - m2u(0.65)], [outerR * 1.015, tier2 + m2u(0.25)]], 28, marble);
  lathe(m, rx, rz, [[outerR, tier2], [outerR, drumTop]], 28, stucco);
  lathe(m, rx, rz, [[outerR * 1.022, drumTop - m2u(1.0)], [outerR * 1.022, drumTop + m2u(0.3)]], 28, marble);

  // Seven stepped concrete rings + gleaming gilded-bronze dome tiles rising to the OPEN 8.9 m oculus!
  const domeTop = podium + m2u(43.3);
  const stepProfile: [number, number][] = [];
  for (let s = 0; s < 7; s++) {
    const t = s / 7;
    const rr = outerR * (1 - t * 0.24);
    const yy = drumTop + t * m2u(5.2);
    stepProfile.push([rr, yy], [rr * 0.965, yy + m2u(0.72)]);
  }
  lathe(m, rx, rz, stepProfile, 28, stucco);
  // Upper gilded-bronze dome shell from top step ring to oculus rim (left open at top!).
  const domeStart = drumTop + m2u(5.0);
  lathe(m, rx, rz, [
    [outerR * 0.75, domeStart],
    [outerR * 0.62, domeStart + m2u(3.2)],
    [outerR * 0.44, domeStart + m2u(5.8)],
    [oculusR * 1.12, domeTop - m2u(0.4)],
    [oculusR, domeTop],
  ], 28, gilt);
  // Gilded bronze oculus compression ring & inner coffered ceiling hint visible when looking down through the oculus!
  lathe(m, rx, rz, [[oculusR * 1.18, domeTop - m2u(0.2)], [oculusR * 1.18, domeTop + m2u(0.55)], [oculusR, domeTop + m2u(0.55)]], 24, gilt);

  // Interior opus sectile marble floor + 7 exedrae columns + cult statues (Jupiter, Mars, Venus) visible via oculus/door!
  m.oval(rx, podium + m2u(0.08), rz, innerR, innerR, sectile, 24);
  m.oval(rx, podium + m2u(0.11), rz, innerR * 0.52, innerR * 0.52, porphyry, 20);
  m.oval(rx, podium + m2u(0.13), rz, innerR * 0.3, innerR * 0.3, giallo, 16);
  // Axial enthroned Jupiter in the south apse, flanked by Mars (east exedra) and Venus (west exedra) + planetary niches.
  const apsePt = f.at(rotU - nSign * m2u(17.2), 0);
  enthronedStatue(m, {
    at: apsePt, y: podium + m2u(0.15), yaw: northYaw, heightM: 4.8,
    body: marble, drapery: gilt, throne: porphyry, accent: gilt, pedestalH: 1.5, pedestalStone: marble,
  });
  standingStatue(m, {
    at: f.at(rotU - nSign * m2u(6), m2u(15.8)), y: podium + m2u(0.15), yaw: northYaw - Math.PI / 2,
    heightM: 4.0, pose: "armed", attribute: "spear-shield", headgear: "helmet",
    body: marble, drapery: gilt, accent: gilt, pedestalH: 1.2, pedestalStone: giallo,
  });
  standingStatue(m, {
    at: f.at(rotU - nSign * m2u(6), -m2u(15.8)), y: podium + m2u(0.15), yaw: northYaw + Math.PI / 2,
    heightM: 4.0, pose: "draped", attribute: "patera", headgear: "diadem",
    body: marble, drapery: marble, accent: gilt, pedestalH: 1.2, pedestalStone: giallo,
  });
  // Warm interior sanctuary braziers glowing softly through the oculus and doorway at night!
  for (const side of [-1, 1] as const) {
    const [bx, bz] = f.at(rotU + nSign * m2u(5), side * m2u(11));
    m.box(bx, podium + m2u(0.15), bz, m2u(0.7), m2u(1.4), m2u(0.7), bronze, northYaw);
    m.box(bx, podium + m2u(1.55), bz, m2u(0.55), m2u(0.35), m2u(0.55), illuminated("#ffba5a"), northYaw);
  }

  // Rectangular intermediate block (34 x 9 m) between rotunda and pronaos with marble upper pediment + bronze double doors.
  const interU0 = rotU + nSign * m2u(19.5), interU1 = rotU + nSign * m2u(28.5);
  const uLo = Math.min(interU0, interU1), uHi = Math.max(interU0, interU1);
  const interW = m2u(17.2);
  const interRing = subRect(f, uLo, uHi, -interW, interW);
  prism(m, interRing, podium, podium + m2u(26.2), stucco, marble);
  prism(m, subRect(f, uLo, uHi, -interW * 1.02, interW * 1.02), podium, tier1, marble, marble);
  // Secondary higher marble pediment on intermediate block (famous Pantheon double-pediment silhouette!).
  ancientPedimentRoof(m, interRing, podium + m2u(26.2), m2u(6.4), {
    roof: gilt, rib: gilt, gable: marble, tympanum: marble, gold: gilt, ridgeAlongShort: true,
  });
  // Monumental open cast-bronze double portal & arched transom grille.
  const doorU = interU1 + nSign * m2u(0.2);
  for (const side of [-1, 1] as const) {
    const [dx, dz] = f.at(doorU, side * m2u(3.2));
    m.box(dx, podium, dz, m2u(0.55), m2u(7.6), m2u(2.1), bronze, northYaw);
  }
  const [dmx, dmz] = f.at(doorU - nSign * m2u(0.3), 0);
  m.box(dmx, podium, dmz, m2u(0.5), m2u(7.6), m2u(4.4), illuminated("#3a2414", false), northYaw);
  // Flanking semicircular apsed pronaos niches housing colossal Augustus (west) & Agrippa (east)!
  for (const [side, pose] of [[-1, "armed"], [1, "orator"]] as const) {
    const nichePt = f.at(interU1 + nSign * m2u(1.4), side * m2u(11.4));
    standingStatue(m, {
      at: nichePt, y: podium, yaw: northYaw, heightM: 3.3, pose,
      attribute: side < 0 ? "spear" : "scroll", body: gilt, drapery: marble, accent: gilt,
      pedestalH: 1.3, pedestalStone: marble,
    });
  }

  // Octastyle Corinthian Pronaos (34 x 13.6 m): 8 grey Mons Claudianus granite front shafts + 8 pink Aswan inner shafts!
  const porchEndU = rotU + nSign * m2u(42.2);
  const colH = m2u(11.8), colR = m2u(0.74), entabH = m2u(3.2);
  const frontV = m2u(15.6);
  // 8 front grey Egyptian granite columns.
  ancientColumnRow(m, f.at(porchEndU, -frontV), f.at(porchEndU, frontV), 8, podium, colH, colR, "corinthian", greyGr, marble, northYaw);
  // 2 inner rows of 4 pink Aswan granite columns forming the three pronaos aisles.
  for (const rowFrac of [0.36, 0.7]) {
    const ru = interU1 + (porchEndU - interU1) * rowFrac;
    for (const vOff of [-frontV, -frontV * 0.42, frontV * 0.42, frontV]) {
      ancientColumnRow(m, f.at(ru, vOff), f.at(ru, vOff), 1, podium, colH, colR * 0.96, "corinthian", pinkGr, marble, northYaw);
    }
  }
  // Pronaos marble entablature (M·AGRIPPA·L·F·COS·TERTIVM·FECIT frieze band) & gilded bronze pedimented roof.
  const pLo = Math.min(interU1, porchEndU + nSign * m2u(0.9));
  const pHi = Math.max(interU1, porchEndU + nSign * m2u(0.9));
  const porchRing = subRect(f, pLo, pHi, -interW * 0.98, interW * 0.98);
  const eave = podium + colH;
  prism(m, porchRing, eave, eave + entabH, marble, marble);
  const [fx, fz] = f.at(porchEndU + nSign * m2u(0.96), 0);
  m.box(fx, eave + m2u(1.0), fz, m2u(0.18), m2u(0.85), m2u(26), gilt, northYaw);
  ancientPedimentRoof(m, porchRing, eave + entabH, m2u(6.8), {
    roof: gilt, rib: gilt, gable: marble, tympanum: marble, gold: gilt, acroteria: true, ridgeAlongShort: true,
  });
  return domeTop + m2u(1.2);
}

/** Pantheon Forecourt (110 x 60 m): travertine marble piazza directly north of the Pantheon pronaos, framed by east &
 *  west grey-granite Corinthian colonnades and a triple-arched north entrance gate (Arcus Pietatis) toward Via Recta. */
export function drawPantheonForecourt(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const nSign = northSignOf(f), northYaw = nSign > 0 ? f.yaw : f.yaw + Math.PI;
  const marble = ancientPaint("whiteMarble", L.marble), trav = ancientPaint("limestone", L.stone);
  const greyGr = ancientPaint("limestone", S.greyGranite), roof = ancientPaint("terracotta", L.roof);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const pod = y0 + m2u(0.35), colH = m2u(8.2), roofTop = pod + colH + m2u(2.1), wing = m2u(6.5);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, pod, trav, trav);

  // Flanking East & West Corinthian marble-and-granite colonnades (leaving south side wide open toward Pantheon pronaos!).
  for (const side of [-1, 1] as const) {
    const vOut = side * f.halfV, vIn = side * (f.halfV - wing);
    const vLo = Math.min(vOut, vIn), vHi = Math.max(vOut, vIn);
    const back = subRect(f, -f.halfU + m2u(2), f.halfU - m2u(2), side > 0 ? vOut - m2u(0.9) : vOut, side > 0 ? vOut : vOut + m2u(0.9));
    walls(m, back, pod, pod + colH, marble);
    const cols = Math.max(12, Math.min(20, Math.round((f.halfU * 2) / m2u(6.2))));
    ancientColumnRow(m, f.at(-f.halfU + m2u(3), vIn), f.at(f.halfU - m2u(4), vIn), cols, pod, colH, m2u(0.38), "corinthian", greyGr, marble, f.yaw);
    prism(m, subRect(f, -f.halfU + m2u(2), f.halfU - m2u(2), vLo, vHi), pod + colH, pod + colH + m2u(0.9), marble, roof);
    prism(m, subRect(f, -f.halfU + m2u(2.4), f.halfU - m2u(2.4), vLo + m2u(0.5), vHi - m2u(0.5)), pod + colH + m2u(0.9), roofTop, roof, roof);
  }

  // Open triple-arched north marble entrance arch (Arcus Pietatis) at the Via Recta end of the forecourt!
  const archU = nSign * (f.halfU - m2u(3.2));
  const pierV = [-m2u(10.5), -m2u(4.2), m2u(4.2), m2u(10.5)] as const;
  for (const pv of pierV) {
    const [px, pz] = f.at(archU, pv);
    m.box(px, pod, pz, m2u(3.2), m2u(9.6), m2u(2.8), marble, northYaw);
    ancientColumnRow(m, f.at(archU + nSign * m2u(1.75), pv), f.at(archU + nSign * m2u(1.75), pv), 1, pod + m2u(1.0), m2u(7.2), m2u(0.34), "corinthian", greyGr, marble, northYaw);
  }
  const [ax, az] = f.at(archU, 0);
  m.box(ax, pod + m2u(8.2), az, m2u(3.5), m2u(2.6), m2u(24.5), marble, northYaw);
  m.box(ax, pod + m2u(10.8), az, m2u(2.8), m2u(1.6), m2u(19.5), marble, northYaw);
  m.box(ax, pod + m2u(12.4), az, m2u(1.8), m2u(1.1), m2u(6.4), gilt, northYaw);
  return pod + m2u(13.5);
}

/** Basilica of Neptune (Hadrianic three-bay groin-vaulted concrete hall directly south of the Pantheon). */
export function drawBasilicaNeptuni(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  return ancientVaultedBasilica(m, map, b, L, {
    stucco: ancientPaint("plaster", S.stucco),
    columnStone: ancientPaint("colouredMarble", S.gialloAntico),
    frieze: ancientPaint("whiteMarble", L.marble),
    apseStatue: { body: ancientPaint("whiteMarble", L.marble), accent: ancientPaint("bronze", S.giltBronze), attribute: "trident" },
  });
}

/** Saepta Julia (52 x 224 m marble voting enclosure & luxury bazaar: Porticus Argonautarum west, Porticus Meleagri east). */
export function drawSaeptaJulia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", L.stone);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const timber = ancientPaint("timber", L.timber);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const podH = m2u(0.75), colH = m2u(9.6), roofTop = y0 + podH + colH + m2u(2.6);
  const wing = m2u(9.5);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, y0 + podH, trav, marble);

  // West (Porticus Argonautarum) and East (Porticus Meleagri) marble portico wings with outer piers & inner colonnades.
  for (const side of [-1, 1] as const) {
    const vOut = side * f.halfV, vIn = side * (f.halfV - wing);
    const vLo = Math.min(vOut, vIn), vHi = Math.max(vOut, vIn);
    const wingRing = subRect(f, -f.halfU, f.halfU, vLo, vHi);
    // Outer travertine & marble pier wall with painted mural gallery bays.
    const backRing = subRect(f, -f.halfU, f.halfU, side > 0 ? vOut - m2u(1.2) : vOut, side > 0 ? vOut : vOut + m2u(1.2));
    walls(m, backRing, y0 + podH, y0 + podH + colH, marble);
    // Inner courtyard Corinthian marble colonnade.
    const cols = Math.max(12, Math.min(28, Math.round((f.halfU * 2) / m2u(7.5))));
    ancientColumnRow(
      m, f.at(-f.halfU + m2u(2), vIn), f.at(f.halfU - m2u(2), vIn),
      cols, y0 + podH, colH, m2u(0.46), "corinthian", marble, L.trim, f.yaw,
    );
    // Entablature & pitched terracotta colonnade roof.
    prism(m, wingRing, y0 + podH + colH, y0 + podH + colH + m2u(1.15), marble, roof);
    prism(m, subRect(f, -f.halfU * 0.99, f.halfU * 0.99, vLo + m2u(0.5), vHi - m2u(0.5)), y0 + podH + colH + m2u(1.15), roofTop, roof, roof);

    // Luxury bazaar stalls (Porticus Meleagri booksellers' scroll racks & bankers' counters, Martial 9.59) inside wing!
    for (let k = -4; k <= 4; k++) {
      const su = k * (f.halfU * 0.19);
      const sv = side * (f.halfV - wing * 0.48);
      const [sx, sz] = f.at(su, sv);
      m.box(sx, y0 + podH, sz, m2u(3.2), m2u(0.95), m2u(1.2), timber, f.yaw);
      m.box(sx, y0 + podH + m2u(0.95), sz, m2u(2.6), m2u(0.28), m2u(0.75), side > 0 ? S.pompeianRed : gilt, f.yaw);
      if (k % 2 === 0) m.box(sx, y0 + podH + m2u(2.6), sz, m2u(0.28), m2u(0.28), m2u(0.28), illuminated("#ffba5a"), f.yaw);
    }
  }

  // North & South marble entrance gates + bronze imperial statues in the open assembly court!
  for (const end of [-1, 1] as const) {
    const endRing = subRect(f, end > 0 ? f.halfU - m2u(5) : -f.halfU, end > 0 ? f.halfU : -f.halfU + m2u(5), -f.halfV + wing, f.halfV - wing);
    prism(m, endRing, y0 + podH + colH, y0 + podH + colH + m2u(2.2), marble, marble);
    ancientColumnRow(m, f.at(end * (f.halfU - m2u(2.5)), -f.halfV + wing + m2u(2)), f.at(end * (f.halfU - m2u(2.5)), f.halfV - wing - m2u(2)),
      6, y0 + podH, colH, m2u(0.48), "corinthian", marble, L.trim, f.yaw + Math.PI / 2);
  }
  for (const uOff of [-f.halfU * 0.45, 0, f.halfU * 0.45]) {
    standingStatue(m, {
      at: f.at(uOff, 0), y: y0 + podH, yaw: f.yaw, heightM: 3.2, pose: "orator", attribute: "scroll",
      body: marble, accent: gilt, pedestalH: 1.4, pedestalStone: trav,
    });
  }
  return roofTop + m2u(0.5);
}

/** Iseum and Serapeum Campense: tripartite Egyptian sanctuary (North Isis Temple court, central triple-arched
 *  Arcus ad Isis + sphinx dromos + Nile & Tiber reclining river gods on water canal, South semicircular Serapeum exedra). */
export function drawIseumCampense(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const nSign = northSignOf(f), northYaw = nSign > 0 ? f.yaw : f.yaw + Math.PI;
  const brick = ancientPaint("latericium", B.brick), marble = ancientPaint("whiteMarble", L.marble);
  const redGr = ancientPaint("limestone", S.pinkGranite), greywacke = ancientPaint("basalt", "#4d574a");
  const gilt = ancientPaint("bronze", S.giltBronze), roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.6), wallH = m2u(9.4);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, marble);

  // Outer perimeter Domitianic brick sanctuary enclosure walls + inner red Egyptian granite colonnades.
  const wing = m2u(7.5);
  for (const side of [-1, 1] as const) {
    const vOut = side * f.halfV, vIn = side * (f.halfV - wing);
    const back = subRect(f, -f.halfU, f.halfU, side > 0 ? vOut - m2u(1.0) : vOut, side > 0 ? vOut : vOut + m2u(1.0));
    walls(m, back, pod, pod + wallH, brick);
    ancientColumnRow(
      m, f.at(-f.halfU * 0.9, vIn), f.at(f.halfU * 0.9, vIn), 16, pod, m2u(7.8), m2u(0.42), "corinthian", redGr, marble, f.yaw,
    );
    prism(m, subRect(f, -f.halfU, f.halfU, Math.min(vOut, vIn), Math.max(vOut, vIn)), pod + m2u(7.8), pod + wallH + m2u(0.8), marble, roof);
  }

  // North court: Podium Temple of Isis + colossal Isis Pelagia cult statue!
  const isisU = nSign * f.halfU * 0.62;
  const isisRing = subRect(f, isisU - m2u(11), isisU + m2u(11), -m2u(8), m2u(8));
  prism(m, isisRing, pod, pod + m2u(2.6), marble, marble);
  prism(m, subRect(f, isisU - m2u(8), isisU + m2u(6), -m2u(6.5), m2u(6.5)), pod + m2u(2.6), pod + m2u(10.8), S.stucco, marble);
  ancientColumnRow(m, f.at(isisU - nSign * m2u(9.5), -m2u(7)), f.at(isisU - nSign * m2u(9.5), m2u(7)),
    6, pod + m2u(2.6), m2u(8.2), m2u(0.42), "corinthian", redGr, marble, northYaw + Math.PI);
  ancientPedimentRoof(m, isisRing, pod + m2u(10.8), m2u(3.2), { roof, rib: L.roofRib, gable: marble, tympanum: S.tympanumOchre });
  standingStatue(m, {
    at: f.at(isisU - nSign * m2u(13), 0), y: pod, yaw: northYaw + Math.PI, heightM: 5.2, pose: "draped",
    attribute: "sceptre", headgear: "diadem", body: marble, drapery: greywacke, accent: gilt, pedestalH: 1.5, pedestalStone: marble,
  });

  // Central dromos: Open triple-arched Arcus ad Isis gateway (4 piers + engaged granite columns + open bays + attic),
  // 4 couchant Egyptian greywacke sphinxes & sculpted reclining River Gods Nile & Tiber flanking the water canal!
  const archSpan = Math.min(f.halfV - wing * 0.7, m2u(16));
  const piers = [-archSpan * 0.88, -archSpan * 0.34, archSpan * 0.34, archSpan * 0.88] as const;
  for (const pv of piers) {
    const [px, pz] = f.at(0, pv);
    m.box(px, pod, pz, m2u(3.4), m2u(9.2), m2u(2.4), marble, f.yaw);
    for (const faceSign of [-1, 1] as const) {
      ancientColumnRow(
        m, f.at(faceSign * m2u(1.9), pv), f.at(faceSign * m2u(1.9), pv),
        1, pod + m2u(0.9), m2u(7.4), m2u(0.32), "corinthian", redGr, marble, f.yaw,
      );
    }
  }
  // Open side arch lintels + higher central archway lintel & carved marble attic with gilded Isiac Baris emblem!
  for (const side of [-1, 1] as const) {
    const [sx2, sz2] = f.at(0, side * archSpan * 0.61);
    m.box(sx2, pod + m2u(6.4), sz2, m2u(3.2), m2u(2.8), archSpan * 0.54, marble, f.yaw);
  }
  const [arX, arZ] = f.at(0, 0);
  m.box(arX, pod + m2u(8.4), arZ, m2u(3.6), m2u(1.6), archSpan * 1.98, marble, f.yaw);
  m.box(arX, pod + m2u(10.0), arZ, m2u(2.8), m2u(1.8), archSpan * 1.56, marble, f.yaw);
  m.box(arX, pod + m2u(11.8), arZ, m2u(1.8), m2u(1.3), m2u(5.2), gilt, f.yaw);
  // Central water canal flanked by sculpted reclining Nile (east) and Tiber (west) river gods + 4 couchant sphinxes!
  const [cx, cz] = f.at(-nSign * f.halfU * 0.2, 0);
  m.box(cx, pod, cz, m2u(24), m2u(0.35), m2u(4.8), marble, f.yaw);
  m.box(cx, pod + m2u(0.32), cz, m2u(22), m2u(0.08), m2u(3.8), L.water, f.yaw);
  for (const side of [-1, 1] as const) {
    recliningRiverGod(m, f.at(-nSign * f.halfU * 0.2, side * m2u(5.6)), pod, f.yaw + (side > 0 ? Math.PI : 0), 3.6, marble, L.water, gilt);
    for (const dU of [0.18, 0.34]) {
      egyptianSphinx(m, f.at(nSign * f.halfU * dU, side * m2u(7.5)), pod, f.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 2.4, greywacke, marble);
    }
  }

  // South court: Deep semicircular Serapeum exedra + enthroned colossal Serapis with modius crown!
  const serU = -nSign * f.halfU * 0.72;
  const [sx, sz] = f.at(serU, 0);
  const exR = Math.min(f.halfV - wing * 0.6, m2u(18));
  for (let i = 0; i < 10; i++) {
    const a = (i / 9) * Math.PI - Math.PI / 2 + (nSign > 0 ? Math.PI : 0);
    const px = sx + Math.cos(a + f.yaw) * exR, pz = sz + Math.sin(a + f.yaw) * exR;
    m.box(px, pod, pz, m2u(1.4), m2u(9.6), m2u(4.4), brick, a + f.yaw);
  }
  enthronedStatue(m, {
    at: f.at(serU + nSign * m2u(4), 0), y: pod, yaw: northYaw, heightM: 5.4,
    body: marble, drapery: greywacke, throne: redGr, accent: gilt, headgear: "modius", pedestalH: 1.6, pedestalStone: marble,
  });
  return pod + m2u(14.5);
}

/** Pair of red Aswan granite Ramses II obelisks standing inside the Iseum Campense dromos. */
export function drawIseumObelisks(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const granite = ancientPaint("limestone", S.pinkGranite);
  const marble = ancientPaint("whiteMarble", L.marble);
  const gilt = ancientPaint("bronze", S.giltBronze);
  retainingPlinth(m, map, outer, y0, marble);
  let top = y0;
  for (const side of [-1, 1] as const) {
    top = Math.max(top, egyptianObelisk(m, f.at(0, side * m2u(3.2)), y0, f.yaw, 6.4, granite, marble, gilt));
  }
  return top;
}

/** Temple of Minerva Chalcidica: Domitianic circular peripteral domed shrine + Athena Giustiniani cult statue. */
export function drawTempleMinervaChalcidica(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const top = ancientTholosTemple(m, map, b, L, "corinthian");
  standingStatue(m, {
    at: f.at(0, m2u(7.5)), y: y0, yaw: f.yaw + Math.PI / 2, heightM: 2.5, pose: "armed",
    attribute: "spear-shield", headgear: "helmet", body: ancientPaint("whiteMarble", L.marble),
    accent: ancientPaint("bronze", S.giltBronze), pedestalH: 1.0, pedestalStone: L.marble,
  });
  return top;
}
