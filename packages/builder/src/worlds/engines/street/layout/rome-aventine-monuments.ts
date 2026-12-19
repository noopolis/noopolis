// Bespoke AD 320 Aventine & Piscina Publica (Regiones XII-XIII) monumental exteriors (pure CitySolids):
// - Baths of Caracalla (3-bay cross-vaulted Frigidarium, Natatio, twin Palaestrae, true 35 m circular domed
//   Caldarium, Farnese Hercules/Bull/Flora statues) + SW Cistern/Stadium hemicycle
// - Baths of Decius (domed caldarium) & Baths of Licinius Sura (FUR courtyard baths)
// - Seven Aventine sanctuaries: Diana Aventina (dipteral octastyle + xoanon), Ceres/Liber/Libera (triple-cella
//   bronze triad), Juno Regina, Minerva, Mercury, Bona Dea Subsaxana, and excavated Dolocenum
// - Mithraea beneath Santa Prisca & Baths of Caracalla, Castra Cohortis IV Vigilum, Senatorial Domus (Domus
//   Cilonis with 34 x 18 m apsed aula, Privata Traiani, Domus Aventino, Casa Bellezza)
// - AD 320 buried Domus di Vigna Guidi (unoccupied <= 1.4 m ruin stubs beneath Caracalla terrace).
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPodiumTemple, subRect } from "./ancient-building-kit.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { enthronedStatue, standingStatue } from "./ancient-statue-kit.ts";
import {
  band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import {
  ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK,
} from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;
/** Normalises landmarkFrame so +v always points south/southwest (v[1] > 0) for deterministic solar/facade orientation. */
function southFrame(outer: readonly [number, number][]): LandmarkFrame {
  const f = landmarkFrame(outer);
  if (f.v[1] >= 0) return f;
  return { ...f, u: [-f.u[0], -f.u[1]], v: [-f.v[0], -f.v[1]], yaw: f.yaw + Math.PI, at: (su, sv) => f.at(-su, -sv) };
}

export const CARACALLA_TOP = m2u(38.5);
export const CARACALLA_CISTERN_TOP = m2u(15.2);
export const DECIUS_TOP = m2u(19.0);
export const SURA_TOP = m2u(19.5);
export const DIANA_TOP = m2u(22.0);
export const TEMPLE_AV_TOP = m2u(17.5);
export const DOLOCENUM_TOP = m2u(10.0);
export const MITHRAEUM_TOP = m2u(9.4);
export const CASTRA_IV_TOP = m2u(12.8);
export const DOMUS_AV_TOP = m2u(12.2);
export const VIGNA_GUIDI_TOP = m2u(1.4);

/** Baths of Caracalla (Thermae Antoninianae): 220 x 114 m bath block + projecting 35 m circular domed Caldarium. */
export function drawBathsOfCaracalla(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = southFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const granite = ancientPaint("limestone", S.greyGranite);
  const porphyry = ancientPaint("colouredMarble", S.porphyry);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const roof = ancientPaint("terracotta", B.roof);

  retainingPlinth(m, map, outer, y0, brick);
  // Shift main bath block NE (-v) inside the 220 x 138 m footprint so the 35 m circular Caldarium projects SW (+v)!
  const mainV0 = -f.halfV, mainV1 = f.halfV * 0.65;
  const bodyH = m2u(16.5), frigH = m2u(32.5);
  const baseRing = subRect(f, -f.halfU, f.halfU, mainV0, mainV1);
  prism(m, baseRing, y0, y0 + bodyH, brick, roof);
  for (const e of edgesOf(baseRing)) {
    band(m, e, y0, m2u(2.0), 0.16, trav);
    band(m, e, y0 + bodyH - m2u(0.7), m2u(0.7), 0.18, marble);
  }

  // Open marble-lined Natatio swimming pool recessed into the NE facade (-v) with scenic colonnade.
  const natV0 = mainV0 + m2u(5.0), natV1 = mainV0 + m2u(28.0);
  const natRing = subRect(f, -m2u(26), m2u(26), natV0, natV1);
  prism(m, natRing, y0 + bodyH - m2u(1.2), y0 + bodyH + m2u(0.25), marble, B.water);
  ancientColumnRow(m, f.at(-m2u(24), natV0 - m2u(1.5)), f.at(m2u(24), natV0 - m2u(1.5)),
    7, y0 + m2u(2.0), m2u(13.5), m2u(0.55), "corinthian", granite, marble, f.yaw);

  // Twin open colonnaded Palaestrae on NW (-u) and SE (+u) wings (Farnese Bull courtyard on SE wing!).
  for (const side of [-1, 1] as const) {
    const pU0 = side < 0 ? -f.halfU + m2u(9) : f.halfU - m2u(58);
    const pU1 = side < 0 ? -f.halfU + m2u(58) : f.halfU - m2u(9);
    const pRing = subRect(f, pU0, pU1, mainV0 + m2u(12), mainV1 - m2u(12));
    prism(m, pRing, y0 + bodyH - m2u(1.0), y0 + bodyH + m2u(0.2), marble, trav);
    const midU = (pU0 + pU1) * 0.5, midV = (mainV0 + mainV1) * 0.5;
    if (side > 0) {
      // Farnese Bull sculptural monument on central SE palaestra pedestal!
      const [bx, bz] = f.at(midU, midV);
      m.box(bx, y0 + bodyH + m2u(0.2), bz, m2u(4.4), m2u(1.4), m2u(4.4), trav, f.yaw);
      m.box(bx, y0 + bodyH + m2u(1.6), bz, m2u(2.8), m2u(2.4), m2u(1.8), marble, f.yaw);
      m.box(bx, y0 + bodyH + m2u(3.2), bz, m2u(1.4), m2u(1.5), m2u(1.4), marble, f.yaw);
    }
  }

  // Central monumental 3-bay cross-vaulted Frigidarium clerestory rising 32.5 m with glazed Diocletianic thermal lunettes!
  const frigRing = subRect(f, -m2u(30), m2u(30), mainV0 + m2u(30), mainV1 - m2u(20));
  prism(m, frigRing, y0 + bodyH, y0 + frigH, brick, roof);
  for (const side of [-1, 1] as const) {
    for (const du of [-18, 0, 18]) {
      const [wx, wz] = f.at(m2u(du), side > 0 ? mainV1 - m2u(20) + m2u(0.25) : mainV0 + m2u(30) - m2u(0.25));
      m.box(wx, y0 + bodyH + m2u(4.2), wz, m2u(10.5), m2u(6.8), m2u(0.45), illuminated(B.dark), f.yaw);
    }
  }
  // Stepped marble cornice & hipped terracotta roof crowning the Frigidarium cross-vaults.
  prism(m, subRect(f, -m2u(31), m2u(31), mainV0 + m2u(29), mainV1 - m2u(19)), y0 + frigH - m2u(0.9), y0 + frigH, marble, roof);
  prism(m, subRect(f, -m2u(27), m2u(27), mainV0 + m2u(34), mainV1 - m2u(24)), y0 + frigH, y0 + frigH + m2u(3.2), roof, roof);

  // Colossal Farnese Hercules & Farnese Flora marble statues flanking the Frigidarium south portal!
  for (const side of [-1, 1] as const) {
    standingStatue(m, {
      at: f.at(side * m2u(12), mainV0 - m2u(0.6)), y: y0 + m2u(2.0), yaw: f.yaw - Math.PI / 2,
      heightM: side < 0 ? 3.2 : 3.4, pose: side < 0 ? "athlete" : "draped",
      attribute: side < 0 ? "none" : "scroll", body: marble, accent: gilt, pedestalH: 1.4, pedestalStone: porphyry,
    });
  }

  // TRUE 35 m DIAMETER CIRCULAR DOMED CALDARIUM projecting boldly from the SW facade (+v)!
  const calR = m2u(17.5);
  const [calX, calZ] = f.at(0, mainV1 + m2u(5.5));
  const drumTop = y0 + m2u(26.0);
  const domePeak = y0 + m2u(38.0);
  // Massive circular brick rotunda drum + travertine cornice + 8 projecting buttress piers around the 35 m circumference.
  lathe(m, calX, calZ, [
    [calR * 1.06, y0 - m2u(1.2)],
    [calR * 1.06, y0 + m2u(2.5)],
    [calR, y0 + m2u(2.5)],
    [calR, drumTop],
    [calR * 1.04, drumTop],
    [calR * 1.04, drumTop + m2u(0.9)],
  ], 18, brick);
  lathe(m, calX, calZ, [
    [calR * 1.05, drumTop + m2u(0.4)],
    [calR * 1.05, drumTop + m2u(1.1)],
  ], 18, marble);
  // True hemispherical concrete & bronze-tiled dome with central oculus lantern rising to 38 m!
  lathe(m, calX, calZ, [
    [calR * 0.98, drumTop + m2u(1.0)],
    [calR * 0.88, drumTop + m2u(4.5)],
    [calR * 0.68, drumTop + m2u(8.0)],
    [calR * 0.38, drumTop + m2u(10.8)],
    [calR * 0.14, domePeak],
  ], 18, roof);
  lathe(m, calX, calZ, [[calR * 0.18, domePeak - m2u(0.4)], [calR * 0.18, domePeak + m2u(0.5)]], 12, gilt);
  // Arched sun-catching south thermal windows spaced around the circular Caldarium drum.
  for (let i = 0; i < 7; i++) {
    const ang = f.yaw + Math.PI * 0.12 + (Math.PI * 0.76 * i) / 6;
    const wx = calX + Math.cos(ang) * (calR * 1.01), wz = calZ + Math.sin(ang) * (calR * 1.01);
    m.box(wx, y0 + m2u(8.5), wz, m2u(0.55), m2u(9.2), m2u(4.4), i % 2 === 0 ? illuminated(B.dark) : B.dark, ang);
  }
  return domePeak + m2u(0.6);
}

/** Baths of Caracalla SW Piscina Thermarum cistern & curved stadium hemicycle (185 x 34 m). */
export function drawCaracallaCistern(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = southFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", B.trim);
  const roof = ancientPaint("terracotta", B.roof), marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const h1 = m2u(7.0), h2 = m2u(13.5);

  retainingPlinth(m, map, outer, y0, brick);
  prism(m, outer, y0, y0 + h2, brick, roof);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + h1, m2u(0.5), 0.16, trav);
    band(m, e, y0 + h2 - m2u(0.55), m2u(0.55), 0.18, trav);
  }
  // Stepped marble stadium seating tiers fronting the NE bath garden (-v).
  for (let s = 0; s < 4; s++) {
    const tier = subRect(f, -f.halfU * 0.72, f.halfU * 0.72, -f.halfV - m2u(1.2 * (4 - s)), -f.halfV);
    prism(m, tier, y0, y0 + m2u(1.4 + s * 1.35), marble, marble);
  }
  // Buttressed vaulted cistern bays along the outer SW hillside facade.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  const lenM = f.halfU * 2 * M;
  for (let i = 0; i <= 14; i++) {
    const u = -lenM * 0.47 + (lenM * 0.94 * i) / 14;
    fr.box(u, f.halfV * M + 0.35, 0, 1.3, 0.9, 13.5, brick);
  }
  return y0 + h2 + m2u(0.8);
}

/** Aventine imperial baths (Baths of Decius & Baths of Licinius Sura): vaulted brick halls + circular domed caldarium. */
export function drawAventineBaths(m: CitySolids, map: CityMap, b: MapBuilding, kind: "decius" | "sura"): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK;
  const brick = ancientPaint("latericium", B.brick), marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone), roof = ancientPaint("terracotta", B.roof);
  const bodyH = m2u(kind === "sura" ? 12.2 : 11.4);
  const clerH = m2u(kind === "sura" ? 17.0 : 16.0);

  retainingPlinth(m, map, outer, y0, brick);
  prism(m, outer, y0, y0 + bodyH, brick, roof);
  for (const e of edgesOf(outer)) {
    band(m, e, y0, m2u(1.2), 0.14, trav);
    band(m, e, y0 + bodyH - m2u(0.5), m2u(0.5), 0.15, marble);
  }
  // Raised cross-vaulted central frigidarium clerestory + circular domed caldarium rotunda!
  const mid = subRect(f, -f.halfU * 0.56, f.halfU * 0.18, -f.halfV * 0.62, f.halfV * 0.62);
  prism(m, mid, y0 + bodyH, y0 + clerH, brick, roof);
  prism(m, subRect(f, -f.halfU * 0.52, f.halfU * 0.14, -f.halfV * 0.56, f.halfV * 0.56), y0 + clerH, y0 + clerH + m2u(1.6), roof, roof);
  // True circular domed Caldarium on the sunny (+u) flank of the bath block.
  const domR = Math.min(f.halfV * 0.56, m2u(9.2));
  const [dx, dz] = f.at(f.halfU * 0.56, 0);
  const drumTop = y0 + bodyH + m2u(2.2);
  const domeTop = drumTop + m2u(5.2);
  lathe(m, dx, dz, [[domR, y0 + bodyH - m2u(0.4)], [domR, drumTop]], 16, brick);
  lathe(m, dx, dz, [[domR * 1.04, drumTop - m2u(0.4)], [domR * 1.04, drumTop + m2u(0.2)]], 16, marble);
  lathe(m, dx, dz, [
    [domR * 0.96, drumTop],
    [domR * 0.72, drumTop + m2u(2.6)],
    [domR * 0.34, drumTop + m2u(4.5)],
    [domR * 0.08, domeTop],
  ], 16, roof);
  // Entrance marble colonnade along the front flank.
  ancientColumnRow(m, f.at(-f.halfU * 0.65, -f.halfV - m2u(0.4)), f.at(f.halfU * 0.35, -f.halfV - m2u(0.4)),
    6, y0 + m2u(0.5), m2u(8.2), m2u(0.36), "corinthian", marble, trav, f.yaw);
  return Math.max(y0 + clerH + m2u(1.8), domeTop + m2u(0.5));
}

export type AventineTempleKind = "diana" | "ceres" | "juno" | "minerva" | "mercury" | "bona-dea" | "dolocenum";

/** All seven Aventine sanctuaries: dipteral Diana, triple-cella Ceres, Juno, Minerva, Mercury, Bona Dea & Dolocenum. */
export function drawAventineTemple(m: CitySolids, map: CityMap, b: MapBuilding, kind: AventineTempleKind): number {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, T = ROME_TRAVERTINE_LOOK, S = ROME_STONES;
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", T.stone);
  const brick = ancientPaint("latericium", B.brick);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze);
  const wood = ancientPaint("timber", "#8a5a36");

  if (kind === "dolocenum") {
    // Excavated 1935 brick Aventine sanctuary of Jupiter Dolichenus (22.6 x 12 m): open forecourt, hall, triple shrine!
    const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
    const wallH = m2u(6.4), roofH = m2u(8.6);
    retainingPlinth(m, map, outer, y0, brick);
    prism(m, subRect(f, -f.halfU, f.halfU * 0.45, -f.halfV, f.halfV), y0, y0 + wallH, brick, B.roof);
    prism(m, subRect(f, -f.halfU * 0.94, f.halfU * 0.4, -f.halfV * 0.9, f.halfV * 0.9), y0 + wallH, y0 + roofH, B.roof, B.roof);
    // Low walled open forecourt on the east (+u) with marble sacrificial altar & flanked cult statues.
    prism(m, subRect(f, f.halfU * 0.45, f.halfU, -f.halfV, f.halfV), y0, y0 + m2u(2.2), brick, trav);
    const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
    fr.box(f.halfU * M * 0.72, 0, 2.2, 1.4, 1.4, 1.1, marble);
    standingStatue(m, {
      at: f.at(f.halfU * 0.56, 0), y: y0 + m2u(2.2), yaw: f.yaw, heightM: 2.2,
      pose: "armed", attribute: "spear", headgear: "helmet", body: marble, accent: gilt, pedestalH: 0.7, pedestalStone: trav,
    });
    return y0 + roofH + m2u(0.5);
  }

  const isDiana = kind === "diana", isCeres = kind === "ceres", isJuno = kind === "juno";
  const res = ancientPodiumTemple(m, map, b, kind === "bona-dea" ? T : L, {
    podiumM: isDiana ? 3.8 : isCeres ? 3.4 : 2.8,
    colM: isDiana ? 10.6 : isCeres ? 8.8 : 7.8,
    riseM: isDiana ? 4.2 : 3.0,
    colsFront: isDiana ? 8 : isCeres || isJuno ? 6 : 4,
    colsFlank: isDiana ? 11 : isCeres ? 7 : 6,
    order: isCeres ? "doric" : "corinthian",
    peripteral: isDiana || isCeres,
    goldAcroteria: isDiana || isCeres || isJuno,
  });
  const podY = res.y0 + m2u(isDiana ? 3.8 : isCeres ? 3.4 : 2.8);
  const pU = res.f.halfU * 0.44;
  if (isDiana) {
    // Archaic Ephesian xoanon of Diana Aventina (gilded carved wood) + bronze Lex Icilia treaty pillar in pronaos!
    standingStatue(m, {
      at: res.f.at(pU, 0), y: podY, yaw: res.f.yaw, heightM: 3.2,
      pose: "draped", attribute: "bow", headgear: "diadem", body: wood, drapery: gilt, accent: gilt, pedestalH: 1.0, pedestalStone: marble,
    });
    const fr = ancientFrame(m, res.f.at(0, 0), podY, res.f.yaw);
    fr.box(res.f.halfU * M * 0.62, 3.6, 0, 0.55, 0.55, 2.4, bronze);
  } else if (isCeres) {
    // Cast bronze Aventine Triad (Ceres enthroned centrally, Liber & Libera flanking; Pliny NH 34.15)!
    enthronedStatue(m, {
      at: res.f.at(pU, 0), y: podY, yaw: res.f.yaw, heightM: 3.1,
      body: bronze, drapery: gilt, throne: marble, accent: gilt, headgear: "diadem", pedestalH: 0.85, pedestalStone: marble,
    });
    for (const side of [-1, 1] as const) {
      standingStatue(m, {
        at: res.f.at(pU, side * m2u(3.2)), y: podY, yaw: res.f.yaw, heightM: 2.7,
        pose: "draped", attribute: side < 0 ? "sceptre" : "patera", body: bronze, accent: gilt, pedestalH: 0.8, pedestalStone: marble,
      });
    }
  } else {
    standingStatue(m, {
      at: res.f.at(pU, 0), y: podY, yaw: res.f.yaw, heightM: 2.8,
      pose: kind === "minerva" ? "armed" : "draped",
      attribute: kind === "minerva" ? "spear-shield" : kind === "mercury" ? "sceptre" : "patera",
      headgear: kind === "minerva" ? "helmet" : isJuno ? "diadem" : "none",
      body: isJuno ? wood : marble, drapery: isJuno ? gilt : marble, accent: gilt, pedestalH: 0.8, pedestalStone: trav,
    });
  }
  return res.top;
}

/** Vaulted brick Mithraeum (Santa Prisca / Baths of Caracalla): windowless vaulted speleum with torchlit portal. */
export function drawAventineMithraeum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", B.trim);
  const roof = ancientPaint("terracotta", B.roof), bronze = ancientPaint("bronze", S.bronze);
  const wallH = m2u(6.4);

  retainingPlinth(m, map, outer, y0, brick);
  prism(m, outer, y0, y0 + wallH, brick, roof);
  // Vaulted longitudinal roof crown over the windowless subterranean/semi-sunken mithraeum hall.
  prism(m, subRect(f, -f.halfU * 0.94, f.halfU * 0.94, -f.halfV * 0.72, f.halfV * 0.72), y0 + wallH, y0 + wallH + m2u(1.8), roof, roof);
  for (const e of edgesOf(outer)) band(m, e, y0 + wallH - m2u(0.45), m2u(0.45), 0.14, trav);
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  fr.box(f.halfU * M + 0.12, 0, 0, 0.4, 2.8, 3.6, trav);
  fr.box(f.halfU * M + 0.22, 0, 0.1, 0.3, 2.0, 3.0, B.dark);
  for (const side of [-1, 1] as const) {
    fr.box(f.halfU * M + 0.7, side * 1.9, 0, 0.42, 0.42, 1.3, bronze);
    fr.box(f.halfU * M + 0.7, side * 1.9, 1.3, 0.3, 0.3, 0.24, illuminated("#ffba5a"));
  }
  return y0 + wallH + m2u(2.1);
}

/** Castra Cohortis IV Vigilum (San Saba): 2-storey brick fire-watch barracks with watchtower, courtyard & lararium. */
export function drawCastraVigilumIV(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", B.trim);
  const roof = ancientPaint("terracotta", B.roof), marble = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const bronze = ancientPaint("bronze", S.bronze);
  const wallH = m2u(10.2), wU = f.halfU * 0.36, wV = f.halfV * 0.38;
  const inner = subRect(f, -f.halfU + wU, f.halfU - wU, -f.halfV + wV, f.halfV - wV);

  retainingPlinth(m, map, outer, y0, brick);
  prism(m, subRect(f, -f.halfU, f.halfU, -f.halfV, -f.halfV + wV), y0, y0 + wallH, brick, roof);
  prism(m, subRect(f, -f.halfU, f.halfU, f.halfV - wV, f.halfV), y0, y0 + wallH, brick, roof);
  prism(m, subRect(f, -f.halfU, -f.halfU + wU, -f.halfV + wV, f.halfV - wV), y0, y0 + wallH, brick, roof);
  prism(m, subRect(f, f.halfU - wU, f.halfU, -f.halfV + wV, f.halfV - wV), y0, y0 + wallH, brick, roof);
  cap(m, inner, y0 + m2u(0.18), trav, 1);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + m2u(5.0), m2u(0.36), 0.12, trav);
    band(m, e, y0 + wallH - m2u(0.45), m2u(0.45), 0.14, trav);
  }
  // Corner fire-watch lookout tower overlooking the Aventine & Emporium + central courtyard cistern fountain.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  fr.box(-f.halfU * M + 4.5, -f.halfV * M + 4.5, 10.2, 7.2, 7.2, 4.4, brick);
  fr.box(-f.halfU * M + 4.5, -f.halfV * M + 4.5, 14.6, 7.8, 7.8, 0.9, roof);
  fr.box(0, 0, 0.2, 4.2, 4.2, 0.9, marble);
  fr.box(0, 0, 0.95, 3.4, 3.4, 0.15, B.water);
  for (const side of [-1, 1] as const) {
    fr.box(f.halfU * M + 0.5, side * 2.6, 0, 0.45, 0.45, 1.35, bronze);
    fr.box(f.halfU * M + 0.5, side * 2.6, 1.35, 0.34, 0.34, 0.26, illuminated("#ffba5a"));
  }
  return y0 + m2u(15.6);
}

/** Aristocratic Aventine courtyard domus (Domus Cilonis with Severan apsed aula, Privata Traiani, Aventino, Bellezza). */
export function drawAventineDomus(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  hasApsedAula: boolean,
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK;
  const wall = ancientPaint("latericium", B.brick), plaster = ancientPaint("plaster", ROME_STONES.stucco);
  const trav = ancientPaint("limestone", L.stone), roof = ancientPaint("terracotta", B.roof);
  const wallH = m2u(hasApsedAula ? 10.6 : 9.4), wU = f.halfU * 0.42, wV = f.halfV * 0.44;
  const inner = subRect(f, -f.halfU + wU, f.halfU - wU, -f.halfV + wV, f.halfV - wV);
  const wingMat = hasApsedAula ? wall : plaster;

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, subRect(f, -f.halfU, f.halfU, -f.halfV, -f.halfV + wV), y0, y0 + wallH, wingMat, roof);
  prism(m, subRect(f, -f.halfU, f.halfU, f.halfV - wV, f.halfV), y0, y0 + wallH, wingMat, roof);
  prism(m, subRect(f, -f.halfU, -f.halfU + wU, -f.halfV + wV, f.halfV - wV), y0, y0 + wallH, wingMat, roof);
  prism(m, subRect(f, f.halfU - wU, f.halfU, -f.halfV + wV, f.halfV - wV), y0, y0 + wallH, wingMat, roof);
  // Open-to-sky peristyle garden basin inside courtyard.
  cap(m, inner, y0 + m2u(0.16), "#556e3e", 1);
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  fr.box(0, 0, 0.16, 4.4, 2.8, 0.65, trav);
  fr.box(0, 0, 0.72, 3.6, 2.0, 0.12, B.water);
  for (const e of edgesOf(outer)) band(m, e, y0 + wallH - m2u(0.45), m2u(0.45), 0.14, trav);

  if (hasApsedAula) {
    // Domus Cilonis monumental 34 x 18 m Severan basilical reception aula (extant core of Santa Balbina!).
    const aula = subRect(f, -f.halfU * 0.94, f.halfU * 0.36, -f.halfV * 0.96, -f.halfV * 0.34);
    prism(m, aula, y0 + wallH, y0 + wallH + m2u(3.2), wall, roof);
    const [ax, az] = f.at(-f.halfU * 0.94, -f.halfV * 0.65);
    lathe(m, ax, az, [[m2u(5.2), y0], [m2u(5.2), y0 + wallH + m2u(2.0)], [0, y0 + wallH + m2u(3.1)]], 12, wall);
    return y0 + wallH + m2u(3.5);
  }
  return y0 + wallH + m2u(0.8);
}

/** Domus di Vigna Guidi (AD 320): demolished & buried under Baths of Caracalla terrace in AD 212; low <= 1.4 m stubs. */
export function drawVignaGuidiRuin(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const retic = ancientPaint("reticulatum", "#a88464");
  const tuff = ancientPaint("greyTuff", ROME_TUFF_LOOK.wall);
  const mosaic = ancientPaint("tesserae", "#dcd4c4");
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  const wM = f.halfU * 2 * M, dM = f.halfV * 2 * M;
  retainingPlinth(m, map, outer, y0, tuff);
  // Low buried opus reticulatum wall footings and exposed Hadrianic black-and-white mosaic pavement strip (<= 1.35 m).
  fr.box(0, 0, 0, wM * 0.88, dM * 0.82, 0.22, mosaic);
  fr.box(-wM * 0.36, 0, 0.22, 0.75, dM * 0.72, 1.05, retic);
  fr.box(wM * 0.34, -dM * 0.14, 0.22, 0.75, dM * 0.44, 0.92, retic);
  fr.box(0, -dM * 0.34, 0.22, wM * 0.68, 0.72, 1.12, tuff);
  fr.box(-wM * 0.08, dM * 0.28, 0.22, wM * 0.42, 0.68, 0.78, retic);
  return y0 + m2u(1.35);
}
