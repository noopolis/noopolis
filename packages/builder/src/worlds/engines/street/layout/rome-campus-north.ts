// Northern & Western Campus Martius AD 320 monuments: Hadrianeum, Temple of Diva Matidia, Divorum,
// Porticus Minucia Frumentaria (45 grain-dole ostia) & Temple of the Nymphs, Columns of Marcus Aurelius &
// Antoninus Pius, Horologium Augusti, Ara Pacis, Mausolea of Augustus & Hadrian, Ustrinum, Via Lata Arches
// (Arcus Novus & Arch of Claudius / Aqua Virgo), Athenaeum of Hadrian, Porticoes, Tombs & Pons Neronianus piers.
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientAuditoriumComplex } from "./ancient-basilica-kit.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-building-kit.ts";
import {
  ancientQuadriga, egyptianObelisk, enthronedStatue, standingStatue, statuePedestal,
} from "./ancient-statue-kit.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { drawCampusPodiumTemple } from "./rome-campus-baths-temples.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

export const HADRIANEUM_TOP = m2u(27);
export const COLUMN_MARCUS_TOP = m2u(45);
export const COLUMN_ANTONINUS_TOP = m2u(23);
export const HOROLOGIUM_TOP = m2u(32);
export const ARA_PACIS_TOP = m2u(8.5);
export const MAUSOLEUM_AUGUSTI_TOP = m2u(46);
export const MAUSOLEUM_HADRIANI_TOP = m2u(50);
export const VIA_LATA_ARCH_TOP = m2u(19);

/** Hadrianeum (Temple of Divus Hadrianus): giallo antico precinct + 15 m Proconnesian octastyle marble temple. */
export function drawHadrianeum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.8), wallH = m2u(10.0), wing = m2u(9.5);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, marble);
  walls(m, outer, pod, pod + wallH, marble);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  for (const e of edgesOf(inner)) {
    ancientColumnRow(m, e.a, e.b, Math.max(6, Math.round(e.length / m2u(6.4))), pod, m2u(8.4), m2u(0.38), "corinthian", giallo, marble, Math.atan2(e.u[1], e.u[0]));
  }
  // Central 45 x 26 m octastyle Proconnesian marble temple (15 m fluted columns + Province relief dado + Divus Hadrianus).
  const tBase = pod + m2u(4.0), colH = m2u(15.0);
  const tPod = subRect(f, -m2u(22.5), m2u(22.5), -m2u(13.0), m2u(13.0));
  prism(m, tPod, pod, tBase, marble, marble);
  const cella = subRect(f, -m2u(18.0), m2u(11.0), -m2u(9.2), m2u(9.2));
  prism(m, cella, tBase, tBase + colH, marble, marble);
  ancientColumnRow(m, f.at(m2u(21.2), -m2u(11.8)), f.at(m2u(21.2), m2u(11.8)), 8, tBase, colH, m2u(0.68), "corinthian", marble, marble, f.yaw + Math.PI / 2);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-m2u(21.0), side * m2u(11.8)), f.at(m2u(21.0), side * m2u(11.8)), 13, tBase, colH, m2u(0.65), "corinthian", marble, marble, f.yaw);
  }
  enthronedStatue(m, {
    at: f.at(m2u(15.0), 0), y: tBase, yaw: f.yaw, heightM: 4.0, body: marble, throne: giallo, accent: gilt, pedestalH: 1.0,
  });
  return ancientPedimentRoof(m, tPod, tBase + colH, m2u(5.2), {
    roof, rib: L.roofRib, gable: marble, tympanum: S.tympanumOchre, gold: gilt, acroteria: true,
  });
}

/** Temple of Diva Matidia flanked by twin Basilicas of Matidia and Marciana (cipollino marble shafts). */
export function drawTempleMatidia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const cip = ancientPaint("colouredMarble", "#8ca68a");
  const marble = ancientPaint("whiteMarble", L.marble);
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 3.0, colH: 11.4, frontCols: 8, flankCols: 10, order: "corinthian",
    podiumMat: marble, shaftMat: cip, cellaMat: marble,
    statue: { heightM: 3.0, pose: "draped", attribute: "patera", headgear: "diadem", body: marble, accent: ancientPaint("bronze", ROME_STONES.giltBronze), pedestalH: 1.0 },
  });
}

/** Divorum (Porticus Divorum): 62 x 174 m marble quadriporticus, triple north arch, sacred grove & twin Flavian temples. */
export function drawDivorum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.8), colH = m2u(8.2), wing = m2u(10.5);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, pod, trav, marble);
  walls(m, outer, pod, pod + colH, marble);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  for (const e of edgesOf(inner)) {
    ancientColumnRow(m, e.a, e.b, Math.max(6, Math.round(e.length / m2u(7.5))), pod, colH, m2u(0.36), "corinthian", marble, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.face([[outer[i]![0], pod + colH + m2u(2.0), outer[i]![1]], [outer[j]![0], pod + colH + m2u(2.0), outer[j]![1]],
      [inner[j]![0], pod + colH + m2u(0.6), inner[j]![1]], [inner[i]![0], pod + colH + m2u(0.6), inner[i]![1]]], roof, 0.92);
  }
  // Sacred grove beds & twin facing Flavian marble temples (Divus Vespasianus & Divus Titus)!
  const [gx, gz] = f.at(0, 0);
  m.box(gx, pod, gz, (f.halfU - wing) * 1.4, m2u(0.24), (f.halfV - wing) * 1.1, L.foliage, f.yaw);
  for (const side of [-1, 1] as const) {
    const tRect = subRect(f, f.halfU * 0.48, f.halfU * 0.72, side * m2u(12.5) - m2u(5.5), side * m2u(12.5) + m2u(5.5));
    prism(m, tRect, pod, pod + m2u(7.6), marble, marble);
    ancientPedimentRoof(m, tRect, pod + m2u(7.6), m2u(2.4), { roof, rib: L.roofRib, gable: marble, tympanum: S.tympanumOchre });
    standingStatue(m, {
      at: f.at(f.halfU * 0.6, side * m2u(5.2)), y: pod, yaw: f.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
      heightM: 2.5, pose: "orator", attribute: "scroll", body: marble, pedestalH: 1.0,
    });
  }
  return pod + colH + m2u(2.6);
}

/** Porticus Minucia Frumentaria: 108 x 86 m grain-dole quadriporticus with numbered ostia distribution counters! */
export function drawPorticusMinucia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, M_L = ROME_MARBLE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", L.wall);
  const marble = ancientPaint("whiteMarble", M_L.marble);
  const wood = ancientPaint("timber", L.timber);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.7), colH = m2u(8.0), wing = m2u(11.5);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, trav);
  walls(m, outer, pod, pod + colH, trav);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  for (const e of edgesOf(inner)) {
    const cols = Math.max(8, Math.round(e.length / m2u(6.5)));
    ancientColumnRow(m, e.a, e.b, cols, pod, colH, m2u(0.38), "doric", trav, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.face([[outer[i]![0], pod + colH + m2u(2.2), outer[i]![1]], [outer[j]![0], pod + colH + m2u(2.2), outer[j]![1]],
      [inner[j]![0], pod + colH + m2u(0.6), inner[j]![1]], [inner[i]![0], pod + colH + m2u(0.6), inner[i]![1]]], roof, 0.91);
  }
  // Timber/marble grain-dole distribution counters (ostia) along N and S colonnade galleries!
  for (const side of [-1, 1] as const) {
    for (let k = -4; k <= 4; k++) {
      const [cx, cz] = f.at(k * m2u(9.5), side * (f.halfV - wing * 0.55));
      m.box(cx, pod, cz, m2u(2.4), m2u(1.05), m2u(1.0), wood, f.yaw);
    }
  }
  return pod + colH + m2u(2.5);
}

export function drawTempleNymphs(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 2.5, colH: 8.8, frontCols: 8, flankCols: 10, order: "corinthian",
    podiumMat: ancientPaint("limestone", L.stone), shaftMat: ancientPaint("whiteMarble", L.marble),
    cellaMat: ancientPaint("whiteMarble", L.wall),
    statue: { heightM: 2.4, pose: "draped", attribute: "patera", body: ancientPaint("whiteMarble", L.marble), pedestalH: 0.9 },
  });
}

/** Column of Marcus Aurelius: 10.5 m pedestal + 29.6 m spiral-relief Luna marble column + gilt-bronze emperor! */
export function drawColumnMarcusAurelius(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const gilt = ancientPaint("bronze", S.giltBronze);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, y0 + m2u(0.6), L.stone, marble);
  const pedTop = statuePedestal(m, [f.cx, f.cz], y0 + m2u(0.6), f.yaw, 7.6, 7.6, 10.5, marble, L.trim);
  const shaftTop = pedTop + m2u(29.6);
  // 29.6 m shaft with sculpted spiral relief rings + Doric echinus/abacus viewing balcony!
  lathe(m, f.cx, f.cz, [
    [m2u(2.3), pedTop], [m2u(1.92), pedTop + m2u(1.1)], [m2u(1.85), shaftTop - m2u(1.8)],
    [m2u(2.45), shaftTop - m2u(0.7)], [m2u(2.55), shaftTop],
  ], 16, marble);
  for (let bandIdx = 1; bandIdx <= 10; bandIdx++) {
    const by = pedTop + m2u(2.6 * bandIdx);
    lathe(m, f.cx, f.cz, [[m2u(1.96), by], [m2u(1.96), by + m2u(0.35)]], 16, L.trim);
  }
  return standingStatue(m, {
    at: [f.cx, f.cz], y: shaftTop, yaw: f.yaw, heightM: 4.2, pose: "orator", attribute: "spear",
    body: gilt, accent: gilt, pedestalH: 0.9, pedestalStone: marble,
  });
}

/** Column of Antoninus Pius: 14.75 m monolithic red Aswan granite shaft inside 34 x 34 m Ustrinum enclosure! */
export function drawColumnAntoninusPius(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const pinkGr = ancientPaint("limestone", S.pinkGranite);
  const gilt = ancientPaint("bronze", S.giltBronze);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, y0 + m2u(0.5), L.stone, marble);
  walls(m, outer, y0 + m2u(0.5), y0 + m2u(3.2), L.stone);
  const pedTop = statuePedestal(m, [f.cx, f.cz], y0 + m2u(0.5), f.yaw, 4.4, 4.4, 4.2, marble, L.trim);
  const shaftTop = pedTop + m2u(14.75);
  lathe(m, f.cx, f.cz, [
    [m2u(1.15), pedTop], [m2u(0.95), pedTop + m2u(0.7)], [m2u(0.84), shaftTop - m2u(0.8)], [m2u(1.25), shaftTop],
  ], 14, pinkGr);
  return standingStatue(m, {
    at: [f.cx, f.cz], y: shaftTop, yaw: f.yaw, heightM: 3.4, pose: "orator", attribute: "sceptre",
    body: gilt, accent: gilt, pedestalH: 0.7, pedestalStone: marble,
  });
}

/** Horologium Augusti: 21.8 m red-granite Montecitorio obelisk + gilded globe on inlaid bronze meridian plaza! */
export function drawHorologiumAugusti(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const pinkGr = ancientPaint("limestone", S.pinkGranite);
  const gilt = ancientPaint("bronze", S.giltBronze);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, y0 + m2u(0.5), L.stone, marble);
  // Inlaid gilt-bronze N-S meridian strip across the travertine sundial pavement!
  m.box(f.cx, y0 + m2u(0.5), f.cz, m2u(0.45), m2u(0.08), f.halfV * 1.9, gilt, f.yaw);
  return egyptianObelisk(m, [f.cx, f.cz], y0 + m2u(0.5), f.yaw, 21.8, pinkGr, marble, gilt, true);
}

/** Ara Pacis Augustae: 11.65 x 10.62 m carved Luna marble altar precinct with inner stepped sacrificial altar. */
export function drawAraPacis(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const brick = ancientPaint("latericium", B.brick);
  const pod = y0 + m2u(1.4), wallH = m2u(4.6);

  retainingPlinth(m, map, outer, y0, brick);
  prism(m, outer, y0, pod, brick, marble);
  // Sculpted Luna marble open-air precinct walls with open west/east portals & central stepped marble altar!
  const prec = subRect(f, -m2u(5.8), m2u(5.8), -m2u(5.3), m2u(5.3));
  for (const side of [-1, 1] as const) {
    const [wx, wz] = f.at(0, side * m2u(5.1));
    m.box(wx, pod, wz, m2u(11.6), wallH, m2u(0.65), marble, f.yaw);
    m.box(wx, pod + wallH, wz, m2u(11.9), m2u(0.45), m2u(0.95), L.trim, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    for (const side of [-1, 1] as const) {
      const [px, pz] = f.at(end * m2u(5.5), side * m2u(3.5));
      m.box(px, pod, pz, m2u(0.65), wallH, m2u(3.4), marble, f.yaw);
    }
  }
  // Stepped inner marble sacrificial altar with burning sacrificial flame at night!
  m.box(f.cx, pod, f.cz, m2u(4.2), m2u(1.4), m2u(3.2), marble, f.yaw);
  m.box(f.cx, pod + m2u(1.4), f.cz, m2u(2.8), m2u(1.3), m2u(1.8), L.trim, f.yaw);
  m.box(f.cx, pod + m2u(2.7), f.cz, m2u(0.6), m2u(0.45), m2u(0.6), illuminated(L.lamp), f.yaw);
  void prec;
  return pod + wallH + m2u(0.6);
}

/** Mausoleum of Augustus: 87 m stepped travertine drum, cypress tumulus cone, 44 m gilt-bronze Augustus & twin obelisks! */
export function drawMausoleumAugusti(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const pinkGr = ancientPaint("limestone", S.pinkGranite);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const R = m2u(43.0);

  retainingPlinth(m, map, outer, y0, trav);
  lathe(m, f.cx, f.cz, [
    [R, y0], [R, y0 + m2u(12.0)], [R * 1.015, y0 + m2u(12.6)], [R * 0.96, y0 + m2u(12.6)],
  ], 28, trav);
  // Terraced evergreen cypress tumulus cone rising to central white-marble burial tower!
  lathe(m, f.cx, f.cz, [
    [R * 0.94, y0 + m2u(12.6)], [R * 0.72, y0 + m2u(22.0)], [R * 0.44, y0 + m2u(31.0)], [R * 0.25, y0 + m2u(36.0)],
  ], 24, L.foliage);
  lathe(m, f.cx, f.cz, [
    [R * 0.24, y0 + m2u(34.0)], [R * 0.22, y0 + m2u(39.8)], [R * 0.25, y0 + m2u(40.4)],
  ], 18, marble);
  // Crowning colossal gilt-bronze statue of Augustus at 44 m summit!
  const peak = standingStatue(m, {
    at: [f.cx, f.cz], y: y0 + m2u(40.4), yaw: Math.PI / 2, heightM: 4.5, pose: "orator", attribute: "sceptre",
    body: gilt, accent: gilt, pedestalH: 0.8, pedestalStone: marble,
  });
  // Twin 14.5 m red Egyptian granite obelisks + bronze Res Gestae pillars flanking south entry!
  for (const side of [-1, 1] as const) {
    egyptianObelisk(m, [f.cx + side * m2u(12.5), f.cz + R + m2u(4.5)], y0, 0, 14.5, pinkGr, marble, gilt);
    m.box(f.cx + side * m2u(4.2), y0, f.cz + R + m2u(2.0), m2u(0.75), m2u(3.8), m2u(0.75), ancientPaint("bronze", S.bronze), 0);
  }
  return peak;
}

/** Mausoleum of Hadrian (Castel Sant'Angelo): 86 m marble podium, 64 m drum, cypress cone & 48 m bronze Quadriga! */
export function drawMausoleumHadriani(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const podH = m2u(15.0), podTop = y0 + podH;

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, podTop, marble, trav);
  for (const e of edgesOf(outer)) band(m, e, podTop - m2u(1.2), m2u(1.2), 0.22, marble);
  // 64 m diameter travertine/marble cylindrical drum crowned by cypress mound & marble tholos + bronze quadriga!
  const drumTop = podTop + m2u(21.0), moundTop = drumTop + m2u(7.5);
  lathe(m, f.cx, f.cz, [[m2u(32.0), podTop], [m2u(32.0), drumTop], [m2u(32.6), drumTop + m2u(1.0)]], 26, marble);
  lathe(m, f.cx, f.cz, [[m2u(29.5), drumTop + m2u(1.0)], [m2u(13.0), moundTop]], 20, L.foliage);
  lathe(m, f.cx, f.cz, [[m2u(8.5), moundTop - m2u(1.5)], [m2u(8.5), moundTop + m2u(3.2)]], 16, marble);
  return ancientQuadriga(m, [f.cx, f.cz], moundTop + m2u(3.2), Math.PI / 2, 2.2, gilt);
}

/** Triumphal marble arches spanning Via Lata (Arcus Novus of Diocletian & Arch of Claudius / Aqua Virgo). */
export function drawViaLataArch(m: CitySolids, map: CityMap, b: MapBuilding, aqueductChannel = false): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const pierH = m2u(10.5), atticH = m2u(4.2), topY = y0 + pierH + atticH;
  const mat = aqueductChannel ? trav : marble;

  // Two monumental piers flanking a wide open roadway passage spanning Via Lata, grounded into the slope.
  const yFoot = Math.min(y0, ...outer.map((p) => map.groundOffset(p[0], p[1]))) - m2u(0.4);
  for (const side of [-1, 1] as const) {
    const [px, pz] = f.at(side * f.halfU * 0.66, 0);
    m.box(px, yFoot, pz, f.halfU * 0.66, y0 + pierH - yFoot, f.halfV * 1.9, mat, f.yaw);
  }
  const [ax, az] = f.at(0, 0);
  m.box(ax, y0 + pierH, az, f.halfU * 2.04, atticH, f.halfV * 1.95, marble, f.yaw);
  if (aqueductChannel) {
    // Aqua Virgo travertine water specus channel crowning the Arch of Claudius!
    m.box(ax, topY, az, f.halfU * 2.1, m2u(1.8), m2u(2.6), trav, f.yaw);
    return topY + m2u(2.0);
  }
  return ancientQuadriga(m, [ax, az], topY, f.yaw + Math.PI / 2, 1.35, gilt);
}

export function drawAthenaeum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  return ancientAuditoriumComplex(m, map, b, ROME_BRICK_LOOK, 3);
}

/** Shared helper for smaller porticoes (Bonus Eventus, Europae) and enclosures (Ustrinum, Tarentum, Tombs, Piers). */
export function drawPorticusSmall(m: CitySolids, map: CityMap, b: MapBuilding, withStatue: boolean): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.7), colH = m2u(7.8), wing = m2u(8.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, marble);
  walls(m, outer, pod, pod + colH, L.stone);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  for (const e of edgesOf(inner)) {
    ancientColumnRow(m, e.a, e.b, Math.max(5, Math.round(e.length / m2u(6.5))), pod, colH, m2u(0.35), "corinthian", marble, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.face([[outer[i]![0], pod + colH + m2u(1.8), outer[i]![1]], [outer[j]![0], pod + colH + m2u(1.8), outer[j]![1]],
      [inner[j]![0], pod + colH + m2u(0.5), inner[j]![1]], [inner[i]![0], pod + colH + m2u(0.5), inner[i]![1]]], roof, 0.9);
  }
  const [gx, gz] = f.at(0, 0);
  m.box(gx, pod, gz, Math.max(m2u(6), (f.halfU - wing) * 1.4), m2u(0.22), Math.max(m2u(6), (f.halfV - wing) * 1.4), L.foliage, f.yaw);
  if (withStatue) {
    standingStatue(m, {
      at: [f.cx, f.cz], y: pod + m2u(0.22), yaw: f.yaw, heightM: 2.6, pose: "standing", attribute: "patera",
      body: marble, accent: ancientPaint("bronze", S.giltBronze), pedestalH: 1.2,
    });
  }
  return pod + colH + m2u(2.2);
}

export function drawMonumentEnclosure(m: CitySolids, map: CityMap, b: MapBuilding, kind: "ustrinum" | "tarentum" | "tomb"): number {
  const L = ROME_MARBLE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble), trav = ancientPaint("limestone", L.stone);
  retainingPlinth(m, map, outer, y0, trav);
  if (kind === "tomb") {
    prism(m, outer, y0, y0 + m2u(6.5), trav, marble);
    return ancientPedimentRoof(m, outer, y0 + m2u(6.5), m2u(2.2), { roof: marble, rib: L.trim, gable: marble, tympanum: L.stone });
  }
  prism(m, outer, y0, y0 + m2u(0.6), trav, marble);
  walls(m, outer, y0 + m2u(0.6), y0 + m2u(4.2), trav);
  m.box(f.cx, y0 + m2u(0.6), f.cz, m2u(4.8), m2u(3.2), m2u(4.8), marble, f.yaw);
  m.box(f.cx, y0 + m2u(3.8), f.cz, m2u(1.0), m2u(1.4), m2u(1.0), illuminated(L.lamp), f.yaw);
  return y0 + m2u(5.6);
}

/** Ruined travertine piers of Pons Neronianus standing in the Tiber channel (collapsed by AD 320). */
export function drawPonsNeronianusPiers(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const bedY = Math.min(0, y0) - m2u(2.0);
  const trav = ancientPaint("limestone", L.stone);
  const brick = ancientPaint("latericium", L.brick);
  for (let i = 0; i < 4; i++) {
    const frac = -0.78 + i * 0.52;
    const h = m2u(5.2 + (i % 2) * 1.4);
    const [px, pz] = f.at(f.halfU * frac, 0);
    m.box(px, bedY, pz, m2u(4.6), y0 + h - bedY, m2u(8.2), trav, f.yaw);
    m.box(px, y0 + h, pz, m2u(3.2), m2u(1.1), m2u(5.4), brick, f.yaw);
  }
  return y0 + m2u(8.0);
}
