// Campus Martius AD 320 imperial baths, Stagnum Agrippae, Largo di Torre Argentina temples A-D,
// Porticus Octaviae & twin temples (Jupiter Stator, Juno Regina), Porticus Philippi (Hercules Musarum),
// Temple of Apollo Sosianus, Temple of Bellona (+ Columna Bellica), and Forum Holitorium triple temples.
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumn, ancientColumnRow, ancientPedimentRoof, ancientTholosTemple, subRect } from "./ancient-building-kit.ts";
import {
  enthronedStatue, equestrianStatue, standingStatue, type StandingStatueOptions,
} from "./ancient-statue-kit.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

export const BATHS_AGRIPPA_TOP = m2u(27);
export const STAGNUM_TOP = m2u(4);
export const BATHS_NERO_TOP = m2u(31);
export const PORTICUS_OCTAVIAE_TOP = m2u(17);
export const CAMPUS_TEMPLE_TOP = m2u(21);

/** Baths of Agrippa: 25 m domed circular Arco della Ciambella hall + vaulted south caldaria + bronze Apoxyomenos. */
export function drawBathsAgrippa(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const brick = ancientPaint("latericium", B.brick);
  const stucco = ancientPaint("plaster", S.stucco);
  const marble = ancientPaint("whiteMarble", L.marble);
  const bronze = ancientPaint("bronze", S.bronze);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.9), hallH = m2u(15.5);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, marble);
  // Central domed circular rotunda ("Arco della Ciambella", 25 m diameter) crowned by saucer dome & oculus!
  const [rx, rz] = f.at(0, 0);
  const rotR = m2u(13.2), drumTop = pod + m2u(18.0), domeTop = pod + m2u(25.2);
  lathe(m, rx, rz, [[rotR, pod], [rotR, drumTop]], 20, stucco);
  lathe(m, rx, rz, [[rotR * 1.03, drumTop - m2u(0.7)], [rotR * 1.03, drumTop + m2u(0.2)]], 20, marble);
  lathe(m, rx, rz, [
    [rotR * 0.98, drumTop], [rotR * 0.84, drumTop + m2u(3.2)],
    [rotR * 0.56, drumTop + m2u(5.8)], [m2u(2.6), domeTop],
  ], 20, roof);
  // Flanking vaulted bath halls (caldarium, tepidarium, frigidarium wings) & apsed niches.
  for (const side of [-1, 1] as const) {
    const wing = subRect(f, side > 0 ? m2u(15) : -f.halfU * 0.94, side > 0 ? f.halfU * 0.94 : -m2u(15), -f.halfV * 0.82, f.halfV * 0.82);
    prism(m, wing, pod, pod + hallH, brick, marble);
    for (const e of edgesOf(wing)) {
      band(m, e, pod + hallH - m2u(0.7), m2u(0.7), 0.14, marble);
      if (e.length > m2u(18)) {
        opening(m, e, { at: e.length * 0.5, y: pod + m2u(7.5), width: m2u(7.5), height: m2u(5.2), head: "round", glass: illuminated(L.lamp, true), frame: marble, arcSteps: 5 });
      }
    }
    ancientPedimentRoof(m, wing, pod + hallH, m2u(2.8), { roof, rib: L.roofRib, gable: stucco, tympanum: S.stucco });
  }
  // Bronze Apoxyomenos athlete statue by Lysippus displayed in the north forecourt (Pliny NH 34.62).
  standingStatue(m, {
    at: f.at(0, -f.halfV * 0.84), y: pod, yaw: f.yaw - Math.PI / 2,
    heightM: 2.05, pose: "athlete", attribute: "none", body: bronze, pedestalH: 1.4, pedestalStone: marble,
  });
  return domeTop + m2u(0.6);
}

/** Stagnum Agrippae: 134 x 62 m marble-rimmed ornamental reflecting pool seated at local terrain height y0. */
export function drawStagnumAgrippae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const copY = y0 + m2u(1.0);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, copY, trav, marble);
  // Green garden walkway framing the deep turquoise ornamental water basin.
  const lawn = subRect(f, -f.halfU + m2u(4.5), f.halfU - m2u(4.5), -f.halfV + m2u(4.5), f.halfV - m2u(4.5));
  prism(m, lawn, copY, copY + m2u(0.18), trav, L.foliage);
  const basin = subRect(f, -f.halfU + m2u(10), f.halfU - m2u(10), -f.halfV + m2u(9.5), f.halfV - m2u(9.5));
  prism(m, basin, copY + m2u(0.18), copY + m2u(0.55), marble, L.water);
  // Small central marble water pavilion / banquet island platform on the Stagnum.
  const [cx, cz] = f.at(0, 0);
  m.box(cx, copY + m2u(0.5), cz, m2u(12), m2u(0.9), m2u(8), marble, f.yaw);
  ancientColumnRow(m, f.at(-m2u(5), -m2u(3.2)), f.at(m2u(5), -m2u(3.2)), 4, copY + m2u(1.4), m2u(4.2), m2u(0.24), "ionic", marble, marble, f.yaw);
  return copY + m2u(6.0);
}

/** Baths of Nero / Severus Alexander (Thermae Alexandrinae): axial 176 x 114 m imperial thermae with north
 *  granite natatio pool, 3-bay clerestory frigidarium, south domed caldarium, and twin E/W palaestrae. */
export function drawBathsNero(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const brick = ancientPaint("latericium", B.brick);
  const stucco = ancientPaint("plaster", S.stucco);
  const marble = ancientPaint("whiteMarble", L.marble);
  const pinkGr = ancientPaint("limestone", S.pinkGranite);
  const greyGr = ancientPaint("limestone", S.greyGranite);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(1.0);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, marble);
  // Perimeter brick/stucco enclosure wall with colonnaded E/W palaestrae.
  const pH = m2u(10.5);
  walls(m, outer, pod, pod + pH, stucco);
  for (const e of edgesOf(outer)) band(m, e, pod + pH - m2u(0.75), m2u(0.75), 0.16, marble);
  for (const side of [-1, 1] as const) {
    const [px, pz] = f.at(side * f.halfU * 0.66, 0);
    m.box(px, pod, pz, f.halfU * 0.42, m2u(0.2), f.halfV * 1.48, L.sand, f.yaw);
    ancientColumnRow(m, f.at(side * f.halfU * 0.46, -f.halfV * 0.66), f.at(side * f.halfU * 0.46, f.halfV * 0.66),
      8, pod, m2u(7.8), m2u(0.38), "corinthian", greyGr, marble, f.yaw + Math.PI / 2);
  }
  // Monumental central triple-bay groin-vaulted Frigidarium with pink Egyptian granite columns & thermal windows!
  const frig = subRect(f, -f.halfU * 0.36, f.halfU * 0.36, -f.halfV * 0.24, f.halfV * 0.24);
  const frigH = m2u(24.5);
  prism(m, frig, pod, pod + frigH, brick, marble);
  for (const e of edgesOf(frig)) {
    band(m, e, pod + frigH - m2u(1.0), m2u(1.0), 0.2, marble);
    if (e.length > m2u(28)) {
      for (const frac of [0.22, 0.5, 0.78]) {
        opening(m, e, { at: e.length * frac, y: pod + m2u(13.5), width: m2u(8.5), height: m2u(7.4), head: "round", glass: illuminated(L.lamp, true), frame: marble, arcSteps: 5 });
      }
    }
  }
  const frigPeak = ancientPedimentRoof(m, frig, pod + frigH, m2u(5.2), { roof, rib: L.roofRib, gable: stucco, tympanum: S.stucco });
  // North open-air Natatio swimming pool framed by red-granite colonnade!
  const [nx, nz] = f.at(0, -f.halfV * 0.62);
  m.box(nx, pod, nz, f.halfU * 0.62, m2u(0.5), f.halfV * 0.42, marble, f.yaw);
  m.box(nx, pod + m2u(0.45), nz, f.halfU * 0.54, m2u(0.1), f.halfV * 0.34, L.water, f.yaw);
  ancientColumnRow(m, f.at(-f.halfU * 0.32, -f.halfV * 0.38), f.at(f.halfU * 0.32, -f.halfV * 0.38),
    8, pod, m2u(9.6), m2u(0.46), "corinthian", pinkGr, marble, f.yaw);
  // South projecting domed Caldarium rotunda!
  const [cx, cz] = f.at(0, f.halfV * 0.62);
  const calR = m2u(14.5), calDrum = pod + m2u(18.5);
  lathe(m, cx, cz, [[calR, pod], [calR, calDrum]], 18, brick);
  lathe(m, cx, cz, [[calR * 0.98, calDrum], [calR * 0.62, calDrum + m2u(5.2)], [m2u(2.2), calDrum + m2u(7.2)]], 18, roof);
  return Math.max(frigPeak, calDrum + m2u(7.5));
}

/** Shared classical rectangular podium temple builder for Campus Martius sanctuaries (Largo Argentina A/C/D,
 *  Jupiter Stator, Juno Regina, Apollo Sosianus, Bellona, Nymphs, Matidia). */
export function drawCampusPodiumTemple(
  m: CitySolids, map: CityMap, b: MapBuilding,
  opts: {
    podiumM: number; colH: number; frontCols: number; flankCols: number;
    podiumMat: ReturnType<typeof ancientPaint>; shaftMat: ReturnType<typeof ancientPaint>;
    cellaMat: ReturnType<typeof ancientPaint>; order: "corinthian" | "ionic" | "doric";
    tympanum?: string; statue?: Omit<StandingStatueOptions, "at" | "y" | "yaw">;
    enthroned?: { heightM: number; body: ReturnType<typeof ancientPaint>; headgear?: "diadem" | "modius" };
    extraPillar?: boolean;
  },
): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const podH = m2u(opts.podiumM), pod = y0 + podH, cH = m2u(opts.colH), colR = m2u(Math.max(0.32, opts.colH * 0.048));

  retainingPlinth(m, map, outer, y0, opts.podiumMat);
  prism(m, outer, y0, pod, opts.podiumMat, marble);
  // Front axial stair steps along +u edge.
  for (let s = 0; s < 5; s++) {
    const t = s / 5;
    const step = subRect(f, f.halfU - m2u(3.2) * (1 - t), f.halfU + m2u(0.6) * (1 - t), -f.halfV * 0.78, f.halfV * 0.78);
    prism(m, step, y0 + podH * t, y0 + podH * (t + 0.22), opts.podiumMat, marble);
  }
  // Cella occupies back 64% of podium; deep pronaos porch at +u front.
  const cella = subRect(f, -f.halfU * 0.88, f.halfU * 0.34, -f.halfV * 0.72, f.halfV * 0.72);
  prism(m, cella, pod, pod + cH, opts.cellaMat, marble);
  const [dx, dz] = f.at(f.halfU * 0.35, 0);
  m.box(dx, pod, dz, m2u(0.6), cH * 0.68, f.halfV * 0.56, ancientPaint("bronze", S.bronze), f.yaw);
  // Front hexastyle/octastyle/tetrastyle pronaos + flank colonnades!
  ancientColumnRow(m, f.at(f.halfU * 0.86, -f.halfV * 0.84), f.at(f.halfU * 0.86, f.halfV * 0.84),
    opts.frontCols, pod, cH, colR, opts.order, opts.shaftMat, marble, f.yaw + Math.PI / 2);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-f.halfU * 0.86, side * f.halfV * 0.86), f.at(f.halfU * 0.86, side * f.halfV * 0.86),
      opts.flankCols, pod, cH, colR * 0.94, opts.order, opts.shaftMat, marble, f.yaw);
  }
  // Cult statue visible on front pronaos threshold / open cella portal!
  const statueAt = f.at(f.halfU * 0.52, 0);
  if (opts.enthroned) {
    enthronedStatue(m, {
      at: statueAt, y: pod, yaw: f.yaw, heightM: opts.enthroned.heightM,
      body: opts.enthroned.body, throne: marble, accent: gilt,
      ...(opts.enthroned.headgear ? { headgear: opts.enthroned.headgear } : {}), pedestalH: 0.9,
    });
  } else if (opts.statue) {
    standingStatue(m, { ...opts.statue, at: statueAt, y: pod, yaw: f.yaw });
  }
  if (opts.extraPillar) {
    // Columna Bellica (war-spear travertine pillar before Temple of Bellona, Ovid Fasti 6.205).
    const [px, pz] = f.at(f.halfU + m2u(4.5), 0);
    lathe(m, px, pz, [[m2u(0.6), y0], [m2u(0.38), y0 + m2u(0.6)], [m2u(0.32), y0 + m2u(4.8)], [m2u(0.48), y0 + m2u(5.1)]], 10, opts.podiumMat);
  }
  const entab = pod + cH;
  const roofRing = subRect(f, -f.halfU * 0.95, f.halfU * 0.95, -f.halfV * 0.94, f.halfV * 0.94);
  prism(m, roofRing, entab, entab + m2u(1.25), marble, marble);
  return ancientPedimentRoof(m, roofRing, entab + m2u(1.25), m2u(Math.max(2.6, opts.colH * 0.34)), {
    roof, rib: L.roofRib, gable: marble, tympanum: opts.tympanum ?? S.tympanumOchre, gold: gilt, acroteria: true,
  });
}

export function drawLargoArgentinaTempleA(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, T = ROME_TUFF_LOOK;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 2.6, colH: 7.4, frontCols: 6, flankCols: 8, order: "corinthian",
    podiumMat: ancientPaint("limestone", L.stone), shaftMat: ancientPaint("plaster", ROME_STONES.stucco), cellaMat: ancientPaint("greyTuff", T.wall),
    statue: { heightM: 2.5, pose: "draped", attribute: "patera", body: ancientPaint("whiteMarble", L.marble), pedestalH: 0.9 },
  });
}

/** Largo Argentina Temple B (Fortuna Huiusce Diei): 19.2 m 18-column Corinthian tholos + 8 m acrolithic Fortuna! */
export function drawLargoArgentinaTempleB(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES, f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble), gilt = ancientPaint("bronze", S.giltBronze);
  const top = ancientTholosTemple(m, map, b, L, "corinthian");
  standingStatue(m, {
    at: f.at(m2u(7.4), 0), y: y0 + m2u(2.4), yaw: f.yaw, heightM: 6.4, pose: "draped", attribute: "patera", headgear: "diadem",
    body: marble, drapery: gilt, accent: gilt, pedestalH: 1.0, pedestalStone: marble,
  });
  return top;
}

export function drawLargoArgentinaTempleC(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, T = ROME_TUFF_LOOK;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 4.1, colH: 7.2, frontCols: 4, flankCols: 6, order: "ionic", tympanum: ROME_STONES.pompeianRed,
    podiumMat: ancientPaint("greyTuff", T.wall), shaftMat: ancientPaint("plaster", ROME_STONES.stucco), cellaMat: ancientPaint("greyTuff", T.stone),
    enthroned: { heightM: 2.8, body: ancientPaint("whiteMarble", L.marble), headgear: "diadem" },
  });
}

export function drawLargoArgentinaTempleD(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 3.0, colH: 9.2, frontCols: 6, flankCols: 8, order: "corinthian",
    podiumMat: ancientPaint("limestone", L.stone), shaftMat: ancientPaint("whiteMarble", L.marble), cellaMat: ancientPaint("latericium", B.brick),
    statue: { heightM: 2.5, pose: "standing", attribute: "patera", body: ancientPaint("bronze", ROME_STONES.bronze), pedestalH: 1.0 },
  });
}

/** Porticus Octaviae: 112 x 104 m double marble quadriporticus, Severan propylaeum & Turma Alexandri bronze troop! */
export function drawPorticusOctaviae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const bronze = ancientPaint("bronze", S.bronze);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(1.0), colH = m2u(8.6), wing = m2u(11.0), roofTop = pod + colH + m2u(2.6);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, pod, trav, marble);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  walls(m, outer, pod, pod + colH, marble);
  for (const e of edgesOf(inner)) {
    ancientColumnRow(m, e.a, e.b, Math.max(8, Math.round(e.length / m2u(6.8))), pod, colH, m2u(0.42), "corinthian", marble, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.face([[outer[i]![0], roofTop, outer[i]![1]], [outer[j]![0], roofTop, outer[j]![1]],
      [inner[j]![0], pod + colH + m2u(0.9), inner[j]![1]], [inner[i]![0], pod + colH + m2u(0.9), inner[i]![1]]], roof, 0.92);
  }
  // Projecting Severan marble pedimented propylaeum gateway on the south-west front!
  const prop = subRect(f, -m2u(10), m2u(10), f.halfV - m2u(5), f.halfV + m2u(6.5));
  prism(m, prop, pod, pod + m2u(10.8), marble, marble);
  ancientColumnRow(m, f.at(-m2u(8.5), f.halfV + m2u(5.8)), f.at(m2u(8.5), f.halfV + m2u(5.8)),
    4, pod, m2u(10.2), m2u(0.52), "corinthian", marble, marble, f.yaw);
  const propPeak = ancientPedimentRoof(m, prop, pod + m2u(10.8), m2u(4.2), {
    roof, rib: L.roofRib, gable: marble, tympanum: S.tympanumOchre, gold: ancientPaint("bronze", S.giltBronze), acroteria: true,
  });
  // Lysippus's Turma Alexandri bronze equestrian group (Granicus riders) + seated bronze Cornelia in courtyard!
  for (const uOff of [-m2u(12), 0, m2u(12)]) {
    equestrianStatue(m, f.at(uOff, f.halfV - wing - m2u(7.5)), pod, f.yaw + Math.PI / 2, 1.05, bronze, marble);
  }
  enthronedStatue(m, {
    at: f.at(-f.halfU + wing + m2u(6.5), 0), y: pod, yaw: f.yaw,
    heightM: 2.2, body: bronze, throne: marble, pedestalH: 1.0,
  });
  return Math.max(roofTop + m2u(0.5), propPeak);
}

export function drawTempleJupiterStator(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 2.8, colH: 10.6, frontCols: 6, flankCols: 10, order: "corinthian",
    podiumMat: ancientPaint("whiteMarble", L.marble), shaftMat: ancientPaint("whiteMarble", L.marble),
    cellaMat: ancientPaint("whiteMarble", L.wall),
    enthroned: { heightM: 3.6, body: ancientPaint("whiteMarble", L.marble), headgear: "diadem" },
  });
}

export function drawTempleJunoRegina(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 2.6, colH: 9.8, frontCols: 6, flankCols: 9, order: "corinthian",
    podiumMat: ancientPaint("whiteMarble", L.marble), shaftMat: ancientPaint("whiteMarble", L.marble),
    cellaMat: ancientPaint("whiteMarble", L.wall),
    statue: { heightM: 3.1, pose: "draped", attribute: "sceptre", headgear: "diadem", body: ancientPaint("whiteMarble", L.marble), accent: ancientPaint("bronze", ROME_STONES.giltBronze), pedestalH: 1.0 },
  });
}

/** Porticus Philippi & inner Temple of Hercules Musarum (with bronze Hercules Musarum holding his lyre). */
export function drawPorticusPhilippi(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const trav = ancientPaint("limestone", L.stone);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.8), colH = m2u(7.6), wing = m2u(10.0);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, pod, trav, marble);
  walls(m, outer, pod, pod + colH, trav);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  for (const e of edgesOf(inner)) {
    ancientColumnRow(m, e.a, e.b, Math.max(6, Math.round(e.length / m2u(6.8))), pod, colH, m2u(0.36), "ionic", marble, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.face([[outer[i]![0], pod + colH + m2u(2.0), outer[i]![1]], [outer[j]![0], pod + colH + m2u(2.0), outer[j]![1]],
      [inner[j]![0], pod + colH + m2u(0.6), inner[j]![1]], [inner[i]![0], pod + colH + m2u(0.6), inner[i]![1]]], roof, 0.9);
  }
  // Central round Temple of Hercules Musarum + bronze Hercules Musarum with lyre!
  const tR = m2u(8.2), tStyle = pod + m2u(2.0), tColH = m2u(7.4), tRoof = tStyle + tColH + m2u(1.0);
  lathe(m, f.cx, f.cz, [[tR, pod], [tR, tStyle]], 14, trav);
  lathe(m, f.cx, f.cz, [[tR * 0.62, tStyle], [tR * 0.62, tStyle + tColH]], 14, marble);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    ancientColumn(m, f.cx + Math.cos(a) * tR * 0.88, tStyle, f.cz + Math.sin(a) * tR * 0.88, m2u(0.32), tColH, "corinthian", marble, marble, a);
  }
  lathe(m, f.cx, f.cz, [[tR * 1.04, tRoof], [0, tRoof + m2u(3.6)]], 14, roof);
  const peak = tRoof + m2u(3.8);
  standingStatue(m, {
    at: f.at(m2u(9.6), 0), y: pod, yaw: f.yaw, heightM: 2.8, pose: "standing", attribute: "lyre",
    body: ancientPaint("bronze", S.bronze), accent: ancientPaint("bronze", S.giltBronze), pedestalH: 1.2, pedestalStone: marble,
  });
  return Math.max(peak, pod + colH + m2u(2.4));
}

export function drawTempleApolloSosianus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 4.5, colH: 13.8, frontCols: 6, flankCols: 10, order: "corinthian",
    podiumMat: ancientPaint("whiteMarble", L.marble), shaftMat: ancientPaint("whiteMarble", L.marble),
    cellaMat: ancientPaint("colouredMarble", S.gialloAntico), tympanum: S.pompeianRed,
    statue: { heightM: 3.2, pose: "standing", attribute: "lyre", headgear: "radiate", body: ancientPaint("timber", L.timber), accent: ancientPaint("bronze", S.giltBronze), pedestalH: 1.1 },
  });
}

export function drawTempleBellona(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  return drawCampusPodiumTemple(m, map, b, {
    podiumM: 3.8, colH: 12.2, frontCols: 6, flankCols: 9, order: "corinthian",
    podiumMat: ancientPaint("limestone", L.stone), shaftMat: ancientPaint("whiteMarble", L.marble),
    cellaMat: ancientPaint("whiteMarble", L.wall), tympanum: S.pompeianRed, extraPillar: true,
    statue: { heightM: 3.0, pose: "armed", attribute: "spear-shield", headgear: "helmet", body: ancientPaint("whiteMarble", L.marble), accent: ancientPaint("bronze", S.giltBronze), pedestalH: 1.0 },
  });
}

/** Forum Holitorium Triple Temples: three parallel Republican temples (Janus, Juno Sospita, Spes) side by side! */
export function drawForumHolitoriumTemples(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, T = ROME_TUFF_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", L.wall);
  const tuff = ancientPaint("greyTuff", T.wall);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const pod = y0 + m2u(2.6), colH = m2u(7.4);

  retainingPlinth(m, map, outer, y0, trav);
  prism(m, outer, y0, pod, trav, marble);
  let top = pod + colH;
  const specs = [
    { uFrac: -0.64, order: "ionic" as const, mat: tuff, pose: "janus" as const, attr: "sceptre" as const, head: "none" as const },
    { uFrac: 0.0, order: "ionic" as const, mat: trav, pose: "armed" as const, attr: "spear-shield" as const, head: "helmet" as const },
    { uFrac: 0.64, order: "doric" as const, mat: trav, pose: "draped" as const, attr: "patera" as const, head: "diadem" as const },
  ];
  for (const sp of specs) {
    const u0 = f.halfU * (sp.uFrac - 0.27), u1 = f.halfU * (sp.uFrac + 0.27);
    const cella = subRect(f, u0 + m2u(0.8), u1 - m2u(0.8), -f.halfV * 0.78, f.halfV * 0.34);
    prism(m, cella, pod, pod + colH, sp.mat, marble);
    ancientColumnRow(m, f.at(u0 + m2u(0.5), f.halfV * 0.84), f.at(u1 - m2u(0.5), f.halfV * 0.84),
      4, pod, colH, m2u(0.34), sp.order, sp.mat, marble, f.yaw);
    standingStatue(m, {
      at: f.at((u0 + u1) * 0.5, f.halfV * 0.56), y: pod, yaw: f.yaw + Math.PI / 2,
      heightM: 2.3, pose: sp.pose, attribute: sp.attr, headgear: sp.head, body: marble, accent: gilt, pedestalH: 0.8,
    });
    const r = subRect(f, u0, u1, -f.halfV * 0.88, f.halfV * 0.88);
    top = Math.max(top, ancientPedimentRoof(m, r, pod + colH, m2u(2.6), { roof, rib: L.roofRib, gable: marble, tympanum: S.tympanumOchre }));
  }
  return top;
}
