// AD 320 Esquiline Part A (Colosseum valley, Velia, Oppian and Subura) bespoke landmark exteriors: Ludus Magnus,
// Ludus Matutinus and Dacicus, Baths of Titus, Sette Sale, Porticus Liviae, Moneta, Templum Pacis, Meta Sudans,
// Arch of Constantine, Rotunda of Divus Romulus, Horrea Piperataria, and Temple of Tellus. Pure CitySolids.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-building-kit.ts";
import {
  band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, pilaster, prism, retainingPlinth, walls,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const m = (metres: number): number => metres / CITY_UNIT;
const oval = (f: LandmarkFrame, rx: number, rz: number, sides: number): Point2[] =>
  Array.from({ length: sides }, (_, i): Point2 => {
    const a = (i * Math.PI * 2) / sides;
    return f.at(rx * Math.cos(a), rz * Math.sin(a));
  });

export const LUDUS_MAGNUS_TOP = m(16);
export const LUDUS_MINOR_TOP = m(13);
export const THERMAE_TITI_TOP = m(24);
export const SETTE_SALE_TOP = m(13.5);
export const PORTICUS_LIVIAE_TOP = m(15);
export const MONETA_TOP = m(15.5);
export const TEMPLUM_PACIS_TOP = m(19);
export const META_SUDANS_TOP = m(18);
export const ARCH_CONSTANTINE_TOP = m(24.5);
export const ROTUNDA_ROMULUS_TOP = m(18.5);
export const HORREA_PIPERATARIA_TOP = m(12.5);
export const TEMPLE_TELLUS_TOP = m(20);

/** Ludus Magnus (Domitianic/Trajanic): 2-storey brick gladiator barracks around a Tuscan portico and miniature oval practice arena. */
export function drawLudusMagnus(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, T = ROME_TRAVERTINE_LOOK, M = ROME_MARBLE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const wallH = y0 + m(11.5), wing = m(11), hu = f.halfU, hv = f.halfV;
  retainingPlinth(s, map, outer, y0, L.stone);
  const north = subRect(f, -hu, hu, -hv, -hv + wing), south = subRect(f, -hu, hu, hv - wing, hv);
  const west = subRect(f, -hu, -hu + wing, -hv + wing, hv - wing), east = subRect(f, hu - wing, hu, -hv + wing, hv - wing);
  for (const r of [north, south, west, east]) prism(s, r, y0, wallH, L.brick, L.roof);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(5.8), m(0.55), 0.12, T.trim);
    const bays = Math.max(4, Math.round(e.length / m(7)));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      opening(s, e, { at, y: y0 + m(1.0), width: m(2.2), height: m(3.2), head: "round", glass: L.dark, frame: T.trim, arcSteps: 4 });
      opening(s, e, { at, y: y0 + m(6.8), width: m(2.0), height: m(2.6), head: "square", glass: illuminated(L.lamp, i % 2 === 0), frame: T.trim });
    }
  }
  cap(s, subRect(f, -hu + wing, hu - wing, -hv + wing, hv - wing), y0 + m(0.25), T.stone, 0.94);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(s, f.at(-hu + wing + m(1.2), side * (hv - wing - m(1.2))), f.at(hu - wing - m(1.2), side * (hv - wing - m(1.2))), 14, y0 + m(0.25), m(5.0), m(0.28), "tuscan", T.trim, T.marble, f.yaw);
  }
  // Miniature oval practice amphitheatre (63 x 42 m scaled to courtyard).
  const rx = Math.min(m(30), hu - wing - m(4)), rz = Math.min(m(20), hv - wing - m(4));
  prism(s, oval(f, rx, rz, 24), y0 + m(0.25), y0 + m(5.2), L.brick, T.marble);
  prism(s, oval(f, rx * 0.82, rz * 0.82, 24), y0 + m(0.25), y0 + m(3.2), T.trim, T.marble);
  cap(s, oval(f, rx * 0.65, rz * 0.65, 24), y0 + m(0.8), L.sand, 0.96);
  // Triangular corner fountains in the travertine courtyard.
  for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const [fx, fz] = f.at(su * (hu - wing - m(3.5)), sv * (hv - wing - m(3.5)));
    s.box(fx, y0 + m(0.25), fz, m(3.2), m(1.1), m(3.2), M.marble, f.yaw);
    s.box(fx, y0 + m(1.35), fz, m(2.4), m(0.15), m(2.4), L.water, f.yaw);
  }
  return y0 + LUDUS_MAGNUS_TOP;
}

/** Ludus Matutinus and Ludus Dacicus: two-storey brick gladiatorial/venatio courtyard barracks. */
export function drawLudusMinor(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, T = ROME_TRAVERTINE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const wallH = y0 + m(9.5), wing = m(8.5), hu = f.halfU, hv = f.halfV;
  retainingPlinth(s, map, outer, y0, L.stone);
  for (const r of [
    subRect(f, -hu, hu, -hv, -hv + wing), subRect(f, -hu, hu, hv - wing, hv),
    subRect(f, -hu, -hu + wing, -hv + wing, hv - wing), subRect(f, hu - wing, hu, -hv + wing, hv - wing),
  ]) prism(s, r, y0, wallH, L.brick, L.roof);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(4.8), m(0.45), 0.1, T.trim);
    const bays = Math.max(3, Math.round(e.length / m(7.5)));
    for (let i = 0; i < bays; i++) {
      opening(s, e, { at: ((i + 0.5) * e.length) / bays, y: y0 + m(5.8), width: m(1.8), height: m(2.2), head: "square", glass: illuminated(L.lamp, i % 2 === 0), frame: T.trim });
    }
  }
  cap(s, subRect(f, -hu + wing, hu - wing, -hv + wing, hv - wing), y0 + m(0.25), L.sand, 0.95);
  return y0 + LUDUS_MINOR_TOP;
}

/** Baths of Titus (Thermae Titianae): symmetrical Flavian bath block on vaulted terrace with grand stair toward Colosseum. */
export function drawThermaeTiti(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const terrH = y0 + m(4.2), baseH = y0 + m(14.5), frigH = y0 + m(21.5);
  retainingPlinth(s, map, outer, y0, L.stone);
  prism(s, outer, y0, terrH, L.brick, M.stone);
  const block = subRect(f, -f.halfU * 0.92, f.halfU * 0.92, -f.halfV * 0.88, f.halfV * 0.78);
  prism(s, block, terrH, baseH, S.stucco, L.roof);
  for (const e of edgesOf(block)) {
    band(s, e, baseH - m(0.9), m(0.9), 0.16, M.marble);
    const bays = Math.max(3, Math.round(e.length / m(11)));
    for (let i = 0; i < bays; i++) {
      opening(s, e, { at: ((i + 0.5) * e.length) / bays, y: terrH + m(3.2), width: m(4.2), height: m(4.8), head: "round", glass: illuminated(L.lamp, i % 2 === 0), frame: M.marble, arcSteps: 4 });
    }
  }
  const frig = subRect(f, -f.halfU * 0.48, f.halfU * 0.48, -f.halfV * 0.28, f.halfV * 0.24);
  walls(s, frig, baseH, frigH, M.marble);
  ancientPedimentRoof(s, frig, frigH, m(3.0), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre });
  // Twin projecting domed caldaria overlooking the Colosseum terrace.
  for (const side of [-1, 1] as const) {
    const [dx, dz] = f.at(side * f.halfU * 0.34, f.halfV * 0.58), dr = m(10.5);
    lathe(s, dx, dz, [[dr, terrH], [dr, baseH + m(2.0)]], 14, S.stucco);
    lathe(s, dx, dz, [[dr * 1.03, baseH + m(2.0)], [dr * 0.6, baseH + m(5.2)], [0, baseH + m(6.4)]], 14, L.roof);
  }
  // Grand monumental staircase descending south toward the Colosseum.
  for (let st = 0; st < 4; st++) {
    const v0 = f.halfV * (0.78 + st * 0.055), v1 = f.halfV * (0.835 + st * 0.055);
    prism(s, subRect(f, -f.halfU * 0.42, f.halfU * 0.42, v0, v1), y0, terrH - m(st * 0.9), M.marble, M.marble);
  }
  return y0 + THERMAE_TITI_TOP;
}

/** Sette Sale: two-storey 9-chamber brick concrete cistern with alternating apsed and rectangular buttress bays. */
export function drawSetteSale(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, T = ROME_TRAVERTINE_LOOK;
  const outer = b.rings[0] ?? [], y0 = landmarkBaseY(map, b);
  const top = y0 + m(12.0);
  retainingPlinth(s, map, outer, y0, L.brick);
  prism(s, outer, y0, top, L.brick, L.stone);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(5.8), m(0.55), 0.14, T.trim);
    band(s, e, top - m(0.65), m(0.65), 0.16, T.trim);
    const bays = Math.max(4, Math.round(e.length / m(6.2)));
    for (let i = 0; i < bays; i++) {
      pilaster(s, e, (i * e.length) / bays, y0, top - y0, m(1.2), 0.35, L.brick);
      opening(s, e, { at: ((i + 0.5) * e.length) / bays, y: y0 + m(0.8), width: m(3.2), height: m(4.6), head: "round", glass: L.dark, frame: L.stone, arcSteps: 4 });
    }
  }
  return y0 + SETTE_SALE_TOP;
}

/** Porticus Liviae: double marble colonnaded peristyle around a planted garden with central Shrine of Concordia. */
export function drawPorticusLiviae(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const pod = y0 + m(1.6), eave = y0 + m(10.5), wing = m(11.5), hu = f.halfU, hv = f.halfV;
  retainingPlinth(s, map, outer, y0, M.stone);
  for (const r of [
    subRect(f, -hu, hu, -hv, -hv + wing), subRect(f, -hu, hu, hv - wing, hv),
    subRect(f, -hu, -hu + wing, -hv + wing, hv - wing), subRect(f, hu - wing, hu, -hv + wing, hv - wing),
  ]) prism(s, r, y0, eave, S.stucco, L.roof);
  cap(s, subRect(f, -hu + wing, hu - wing, -hv + wing, hv - wing), pod, "#5a7a42", 0.94);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(s, f.at(-hu + wing + m(0.8), side * (hv - wing - m(0.8))), f.at(hu - wing - m(0.8), side * (hv - wing - m(0.8))), 18, pod, m(7.2), m(0.34), "corinthian", M.marble, M.trim, f.yaw);
  }
  // Central Shrine of Concordia and fountain basin.
  const shrine = subRect(f, -m(7), m(7), -m(5), m(5));
  prism(s, shrine, pod, pod + m(1.8), M.marble, M.marble);
  ancientColumnRow(s, f.at(-m(5.8), -m(4.2)), f.at(m(5.8), -m(4.2)), 6, pod + m(1.8), m(5.8), m(0.28), "corinthian", M.marble, M.trim, f.yaw);
  ancientColumnRow(s, f.at(-m(5.8), m(4.2)), f.at(m(5.8), m(4.2)), 6, pod + m(1.8), m(5.8), m(0.28), "corinthian", M.marble, M.trim, f.yaw);
  ancientPedimentRoof(s, shrine, pod + m(7.6), m(2.2), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre, gold: S.giltBronze });
  return y0 + PORTICUS_LIVIAE_TOP;
}

/** Moneta Caesaris (Imperial Mint under San Clemente): rusticated peperino tuff courtyard fortress-mint. */
export function drawMonetaCaesaris(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const T = ROME_TUFF_LOOK, L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const subH = y0 + m(7.8), top = y0 + m(13.5), wing = m(9), hu = f.halfU, hv = f.halfV;
  retainingPlinth(s, map, outer, y0, T.wall);
  for (const r of [
    subRect(f, -hu, hu, -hv, -hv + wing), subRect(f, -hu, hu, hv - wing, hv),
    subRect(f, -hu, -hu + wing, -hv + wing, hv - wing), subRect(f, hu - wing, hu, -hv + wing, hv - wing),
  ]) {
    prism(s, r, y0, subH, T.wall, T.stone);
    prism(s, r, subH, top, L.brick, L.roof);
  }
  for (const e of edgesOf(outer)) {
    band(s, e, subH - m(0.55), m(0.6), 0.16, M.stone);
    const bays = Math.max(4, Math.round(e.length / m(7)));
    for (let i = 0; i < bays; i++) {
      opening(s, e, { at: ((i + 0.5) * e.length) / bays, y: y0 + m(4.2), width: m(1.2), height: m(2.1), head: "square", glass: L.dark, frame: M.stone });
      opening(s, e, { at: ((i + 0.5) * e.length) / bays, y: subH + m(1.5), width: m(1.8), height: m(2.4), head: "round", glass: illuminated(L.lamp, i % 2 === 0), frame: M.stone, arcSteps: 4 });
    }
  }
  cap(s, subRect(f, -hu + wing, hu - wing, -hv + wing, hv - wing), y0 + m(0.25), M.stone, 0.94);
  return y0 + MONETA_TOP;
}

/** Templum Pacis (Forum of Peace): rose Aswan granite porticoes, axial Cult Hall of Pax, and 6 garden water channels. */
export function drawTemplumPacis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const pod = y0 + m(1.4), portH = y0 + m(11.5), hallH = y0 + m(16.5), wing = m(13), hu = f.halfU, hv = f.halfV;
  retainingPlinth(s, map, outer, y0, M.stone);
  for (const r of [
    subRect(f, -hu, hu, -hv, -hv + wing), subRect(f, -hu, hu, hv - wing, hv),
    subRect(f, -hu, -hu + wing, -hv + wing, hv - wing), subRect(f, hu - wing, hu, -hv + wing, hv - wing),
  ]) prism(s, r, y0, portH, S.stucco, L.roof);
  cap(s, subRect(f, -hu + wing, hu - wing, -hv + wing, hv - wing), pod, M.marble, 0.95);
  // Six marble-lined garden water channels (euripi) attested on Severan FUR fr. 15-16.
  for (let i = 0; i < 6; i++) {
    const cu = -hu + wing + m(8) + (i * (2 * hu - 2 * wing - m(16))) / 5;
    prism(s, subRect(f, cu - m(2.2), cu + m(2.2), -hv + wing + m(6), hv - wing - m(6)), pod, pod + m(0.5), M.marble, M.marble);
    cap(s, subRect(f, cu - m(1.6), cu + m(1.6), -hv + wing + m(7), hv - wing - m(7)), pod + m(0.55), L.water, 0.98);
  }
  for (const side of [-1, 1] as const) {
    ancientColumnRow(s, f.at(-hu + wing + m(1.0), side * (hv - wing - m(1.0))), f.at(hu - wing - m(1.0), side * (hv - wing - m(1.0))), 16, pod, m(8.2), m(0.42), "corinthian", S.pinkGranite, M.marble, f.yaw);
  }
  // Axial Cult Hall of Pax rising on the SE flank.
  const hall = subRect(f, -m(15), m(15), hv - wing - m(3), hv);
  prism(s, hall, y0, hallH, M.marble, L.roof);
  ancientPedimentRoof(s, hall, hallH, m(2.8), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre, gold: S.giltBronze });
  return y0 + TEMPLUM_PACIS_TOP;
}

/** Meta Sudans: 16 m circular stepped white marble basin with 17 m tall tiered marble-clad brick conical fountain. */
export function drawMetaSudans(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const M = ROME_MARBLE_LOOK, L = ROME_BRICK_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b), [cx, cz] = f.at(0, 0);
  retainingPlinth(s, map, outer, y0, M.stone);
  lathe(s, cx, cz, [[m(8.0), y0], [m(8.0), y0 + m(0.8)], [m(7.4), y0 + m(0.8)], [m(7.4), y0 + m(1.5)], [m(6.8), y0 + m(1.5)]], 24, M.marble);
  lathe(s, cx, cz, [[m(6.8), y0 + m(1.2)], [0, y0 + m(1.22)]], 24, L.water);
  lathe(s, cx, cz, [
    [m(3.4), y0 + m(1.2)], [m(3.4), y0 + m(4.6)], [m(3.6), y0 + m(4.9)], [m(3.0), y0 + m(5.2)],
    [m(2.5), y0 + m(10.5)], [m(1.6), y0 + m(14.5)], [m(0.8), y0 + m(16.2)],
  ], 20, M.marble);
  lathe(s, cx, cz, [[0, y0 + m(16.2)], [m(0.75), y0 + m(16.7)], [m(0.85), y0 + m(17.2)], [0, y0 + m(17.9)]], 12, S.giltBronze);
  return y0 + META_SUDANS_TOP;
}

/** Arch of Constantine (AD 315): 25.7 x 7.4 m, 21 m tall triple-bay white marble triumphal arch with giallo antico columns, porphyry roundels and Dacian captives. */
export function drawArchOfConstantine(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const hu = f.halfU, hv = f.halfV, mainH = y0 + m(14.8), atticTop = y0 + m(21.0);
  // Four marble piers leaving 3 open barrel-vaulted bays (central 6.5 m wide, side bays 3.4 m wide).
  for (const [u0, u1] of [[-hu, -hu * 0.72], [-hu * 0.44, -hu * 0.24], [hu * 0.24, hu * 0.44], [hu * 0.72, hu]] as const) {
    const pier = subRect(f, u0, u1, -hv, hv);
    // Each pier has its own footing: the street goes through at the height of the ground.
    retainingPlinth(s, map, pier, y0, M.stone);
    prism(s, pier, y0, mainH, M.marble, M.marble);
  }
  // Spandrel bridges above the central arch (11.5 m clear) and side arches (7.4 m clear).
  prism(s, subRect(f, -hu * 0.24, hu * 0.24, -hv, hv), y0 + m(11.4), mainH, M.marble, M.marble);
  for (const side of [-1, 1] as const) {
    prism(s, subRect(f, side < 0 ? -hu * 0.72 : hu * 0.44, side < 0 ? -hu * 0.44 : hu * 0.72, -hv, hv), y0 + m(7.4), mainH, M.marble, M.marble);
  }
  // Full entablature cornice and marble attic with inscription panel.
  prism(s, subRect(f, -hu * 1.03, hu * 1.03, -hv * 1.06, hv * 1.06), mainH, mainH + m(1.2), M.trim, M.marble);
  prism(s, subRect(f, -hu * 0.98, hu * 0.98, -hv * 0.95, hv * 0.95), mainH + m(1.2), atticTop, M.marble, M.marble);
  // Eight detached giallo antico Corinthian columns, porphyry Hadrianic tondi, and 8 attic Dacian prisoner statues.
  for (const face of [-1, 1] as const) {
    const colV = face * (hv + m(0.55));
    for (const u of [-hu * 0.86, -hu * 0.34, hu * 0.34, hu * 0.86] as const) {
      const [px, pz] = f.at(u, colV);
      const foot = map.hasTerrain ? Math.min(y0, GROUND_Y + map.groundOffset(px, pz) - m(0.8)) : y0;
      s.box(px, foot, pz, m(1.3), y0 + m(3.2) - foot, m(1.3), M.marble, f.yaw);
      s.box(px, y0 + m(3.2), pz, m(0.85), m(8.6), m(0.85), S.gialloAntico, f.yaw);
      s.box(px, y0 + m(11.8), pz, m(1.15), m(1.0), m(1.15), M.marble, f.yaw);
      // Pavonazzetto Dacian prisoner standing on the attic pedestal above each column.
      s.box(px, mainH + m(1.4), pz, m(0.95), m(3.0), m(0.85), M.trim, f.yaw);
    }
    // Paired Hadrianic porphyry-backed roundels over the side arches + central dedicatory inscription plaque.
    for (const u of [-hu * 0.58, hu * 0.58] as const) {
      for (const du of [-m(1.3), m(1.3)] as const) {
        const [rx, rz] = f.at(u + du, face * (hv + m(0.12)));
        s.box(rx, y0 + m(10.2), rz, m(2.1), m(2.1), m(0.24), S.porphyry, f.yaw);
      }
    }
    const [ix, iz] = f.at(0, face * (hv + m(0.14)));
    s.box(ix, mainH + m(2.0), iz, m(6.8), m(3.2), m(0.24), S.giltBronze, f.yaw);
  }
  const [qx, qz] = f.at(0, 0);
  s.box(qx, atticTop, qz, m(5.8), m(2.8), m(2.6), S.giltBronze, f.yaw);
  return y0 + ARCH_CONSTANTINE_TOP;
}

/** Rotunda of Divus Romulus (AD 309): 15 m domed brick rotunda with concave facade, 2 red porphyry columns and bronze doors. */
export function drawRotundaRomulus(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b), [cx, cz] = f.at(0, 0);
  const r = Math.min(f.halfU, f.halfV), drumH = y0 + m(11.2);
  retainingPlinth(s, map, outer, y0, L.brick);
  lathe(s, cx, cz, [[r, y0], [r, drumH]], 24, L.brick);
  lathe(s, cx, cz, [[r * 1.04, drumH - m(0.6)], [r * 1.04, drumH + m(0.2)]], 24, M.marble);
  lathe(s, cx, cz, [[r * 0.98, drumH + m(0.2)], [r * 0.8, drumH + m(3.4)], [r * 0.45, drumH + m(5.4)], [0, drumH + m(6.2)]], 24, L.roof);
  // Concave entrance portal on Via Sacra side: 2 red porphyry columns flanking the extant cast bronze double doors.
  const [dx, dz] = f.at(0, r + m(0.2));
  s.box(dx, y0 + m(0.5), dz, m(3.2), m(5.6), m(0.45), S.bronze, f.yaw);
  for (const side of [-1, 1] as const) {
    const [px, pz] = f.at(side * m(2.6), r + m(0.8));
    s.box(px, y0 + m(0.5), pz, m(0.65), m(6.2), m(0.65), S.porphyry, f.yaw);
    s.box(px, y0 + m(6.7), pz, m(0.95), m(0.75), m(0.95), M.marble, f.yaw);
  }
  return y0 + ROTUNDA_ROMULUS_TOP;
}

/** Horrea Piperataria (surviving AD 320 spice-trade tabernae wing south of Basilica Nova): vaulted brick shops. */
export function drawHorreaPiperataria(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, T = ROME_TRAVERTINE_LOOK;
  const outer = b.rings[0] ?? [], y0 = landmarkBaseY(map, b);
  const top = y0 + m(9.8);
  retainingPlinth(s, map, outer, y0, L.stone);
  prism(s, outer, y0, top, L.brick, L.roof);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(5.2), m(0.45), 0.12, T.trim);
    const bays = Math.max(3, Math.round(e.length / m(5.5)));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      opening(s, e, { at, y: y0 + m(0.2), width: m(3.0), height: m(3.8), head: "square", glass: L.dark, frame: T.trim });
      opening(s, e, { at, y: y0 + m(6.2), width: m(1.6), height: m(2.1), head: "square", glass: illuminated(L.lamp, i % 2 === 0), frame: T.trim });
    }
  }
  ancientPedimentRoof(s, outer, top, m(2.2), { roof: L.roof, rib: L.roofRib, gable: L.brick, tympanum: L.brick });
  return y0 + HORREA_PIPERATARIA_TOP;
}

/** Temple of Tellus (Carinae): hexastyle Corinthian marble podium temple. */
export function drawTempleTellus(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const M = ROME_MARBLE_LOOK, L = ROME_BRICK_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const pod = y0 + m(3.2), colH = m(9.8), eave = pod + colH, stairU = f.halfU * 0.65;
  retainingPlinth(s, map, outer, y0, M.stone);
  prism(s, subRect(f, -f.halfU, stairU, -f.halfV, f.halfV), y0, pod, M.stone, M.marble);
  for (let st = 0; st < 4; st++) {
    const u0 = stairU + (f.halfU - stairU) * (st / 4), u1 = stairU + (f.halfU - stairU) * ((st + 1) / 4);
    prism(s, subRect(f, u0, u1, -f.halfV * 0.78, f.halfV * 0.78), y0, y0 + m(3.2) * (1 - st * 0.22), M.marble, M.marble);
  }
  prism(s, subRect(f, -f.halfU * 0.9, f.halfU * 0.12, -f.halfV * 0.74, f.halfV * 0.74), pod, eave, M.marble, M.marble);
  const [dx, dz] = f.at(f.halfU * 0.14, 0);
  s.box(dx, pod, dz, m(0.4), colH * 0.62, m(3.4), S.bronze, f.yaw);
  ancientColumnRow(s, f.at(stairU - m(0.7), -f.halfV * 0.88), f.at(stairU - m(0.7), f.halfV * 0.88), 6, pod, colH, m(0.45), "corinthian", M.marble, M.trim, f.yaw);
  const roofRing = subRect(f, -f.halfU * 0.94, stairU + m(0.2), -f.halfV * 0.94, f.halfV * 0.94);
  prism(s, roofRing, eave, eave + m(1.5), M.marble, M.marble);
  ancientPedimentRoof(s, roofRing, eave + m(1.5), m(3.4), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true });
  return y0 + TEMPLE_TELLUS_TOP;
}
