// AD 320 Esquiline plateau (Regio V) landmark exteriors round the Forum Esquilinum: the Arch of Gallienus in the
// Republican wall, the market of Livia, the great fountain of Severus Alexander and the hall of Maecenas. Pure CitySolids.
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { ancientQuadriga, recliningRiverGod, standingStatue } from "./ancient-statue-kit.ts";
import type { CitySolids } from "../../../shared/layout/index.ts";
import { band, cap, edgesOf, landmarkBaseY, lathe, opening, prism, pyramid, retainingPlinth, ridgeRoof, walls } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { arcAt, archThrough, blocksOn, gabledHall, m, marbleTrophy, rectAt, romePaints, stepsDown } from "./rome-esquiline-b-kit.ts";

export const ARCH_GALLIENUS_TOP = m(13);
export const MACELLUM_LIVIAE_TOP = m(10.5);
export const NYMPHAEUM_ALEXANDRI_TOP = m(22);
export const AUDITORIUM_TOP = m(10);

/** Arch of Gallienus (AD 262), the Augustan Porta Esquilina: a travertine bay 7.3 m wide and 8.8 m high between two
 *  lower side passages, Corinthian pilasters at the corners and the dedication along the architrave. */
export function drawArchGallienus(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, D = f.halfV * 2 * CITY_UNIT, bay = 3.65, main = 5.85, sideArch = 1.7, sideAt = 8.1;
  for (const e of [-1, 1] as const) {
    block(e * (bay + main) / 2, 0, -1.2, main - bay, D, 10, p.rough);
    // The side passage with its outer pier and its own lower cornice.
    const inner = sideAt - sideArch, outerPier = sideAt + sideArch;
    block(e * (main + inner) / 2, 0, -1.2, inner - main, D * 0.9, 8, p.rough);
    block(e * (outerPier + U) / 2, 0, -1.2, U - outerPier, D * 0.9, 8, p.rough);
    archThrough(s, f, y0, e * sideAt, sideArch, 3.5, 6.8, D * 0.9, p.rough, p.trav, { ring: 0.5 });
    block(e * (main + U) / 2, 0, 6.8, U - main, D * 0.98, 0.7, p.trav);
    block(e * (main + U) / 2, 0, 7.5, U - main, D * 0.8, 0.8, p.rough);
    for (const v of [-1, 1] as const) {
      for (const [u, h] of [[bay + 0.55, 8], [main - 0.4, 8]] as const) {
        block(e * u, v * (D / 2 + 0.12), 0, 0.72, 0.3, h, p.trav);
        block(e * u, v * (D / 2 + 0.16), h, 0.95, 0.42, 0.8, p.trav);
        block(e * u, v * (D / 2 + 0.16), -0.2, 0.95, 0.42, 0.6, p.trav);
      }
    }
  }
  archThrough(s, f, y0, 0, bay, 5.15, 8.8, D, p.rough, p.trav, { ring: 0.45 });
  block(0, 0, 8.8, main * 2, D + 0.3, 0.8, p.trav);
  for (const v of [-1, 1] as const) for (const h of [9.02, 9.3]) block(0, v * (D / 2 + 0.17), h, main * 1.7, 0.05, 0.18, p.bronze);
  block(0, 0, 9.6, main * 2 + 0.9, D + 1, 0.55, p.trav);
  block(0, 0, 10.15, main * 2 - 0.4, D - 0.5, 1.7, p.rough);
  block(0, 0, 11.85, main * 2, D - 0.1, 0.35, p.trav);
  return y0 + ARCH_GALLIENUS_TOP;
}

/** Macellum Liviae: a long porticoed court of brick and reticulate shops, a gate at each end and fountains down the middle. */
export function drawMacellumLiviae(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, shop = 4.8, walk = 2.7, eave = 6;
  retainingPlinth(s, map, outer, y0, p.tufa);
  cap(s, outer, y0 + m(0.12), p.trav, 0.96);
  const u1 = U - 4;
  for (const side of [-1, 1] as const) {
    const back = side * V, front = side * (V - shop), range = rectAt(f, -U, U, Math.min(back, front), Math.max(back, front));
    prism(s, range, y0, y0 + m(eave), p.tufa, p.roof);
    ridgeRoof(s, range, y0 + m(eave), m(1.7), p.roof, p.brick);
    // Shop doors to the court under timber lintels, and the arched back doors to the street.
    for (const e of edgesOf(range)) {
      band(s, e, y0 + m(eave - 0.45), m(0.45), 0.1, p.brick);
      band(s, e, y0 + m(3.6), m(0.35), 0.06, p.brick);
      if (e.length < m(20)) continue;
      const toCourt = (e.n[0] * f.v[0] + e.n[1] * f.v[1]) * side < 0, n = 17;
      for (let i = 0; i < n; i++) {
        const at = ((i + 0.5) * e.length) / n;
        // Where the street lies lower than the shops a back door would hang in the air: a high window takes its place.
        const [x, z] = [e.a[0] + e.u[0] * at + e.n[0] * m(0.6), e.a[1] + e.u[1] * at + e.n[1] * m(0.6)], hangs = !toCourt && map.hasTerrain && (b.base - map.groundOffset(x, z)) * CITY_UNIT > 0.1;
        if (hangs) opening(s, e, { at, y: y0 + m(1.7), width: m(1.4), height: m(1.5), head: "round", glass: p.dark, frame: p.trav, arcSteps: 4 });
        else opening(s, e, { at, y: y0 + m(0.12), width: m(toCourt ? 3 : 2.4), height: m(3.2), head: toCourt ? "square" : "round", glass: p.dark, frame: toCourt ? p.wood : p.trav, arcSteps: 4 });
      }
    }
    const colV = front - side * walk;
    ancientColumnRow(s, f.at(m(-u1), m(colV)), f.at(m(u1), m(colV)), 20, y0 + m(0.12), m(4), m(0.27), "tuscan", p.trav, p.marble, f.yaw);
    block(0, colV, 4.12, 2 * u1 + 0.8, 0.6, 0.55, p.trav);
    const shed = rectAt(f, -u1, u1, Math.min(front, colV - side * 0.4), Math.max(front, colV - side * 0.4));
    prism(s, shed, y0 + m(4.67), y0 + m(4.85), p.roof, p.roof);
  }
  // The two gates: brick piers and an arch between the shop ranges.
  for (const end of [-1, 1] as const) {
    const half = V - shop, at = end * (U - 0.8);
    for (const v of [-1, 1] as const) block(at, v * (half + 2) / 2, 0, 1.6, half - 2, 6.6, p.brick);
    archThrough(s, f, y0, 0, 2, 3.4, 6.6, 1.6, p.brick, p.trav, { ring: 0.5, off: at, crossV: true });
    block(at, 0, 6.6, 2, 2 * half, 0.45, p.trav);
    block(at, 0, 7.05, 1.4, 5.4, 1.1, p.brick);
    block(at, 0, 8.15, 1.7, 5.8, 0.35, p.trav);
    stepsDown(s, map, f, y0 + m(0.12), end * U, 0, end > 0 ? "u+" : "u-", 6, p.trav);
  }
  // Down the middle: the round fountain house and two long basins.
  const [cx, cz] = f.at(0, 0);
  lathe(s, cx, cz, [[m(3.4), y0 + m(0.12)], [m(3.4), y0 + m(0.8)], [m(3), y0 + m(0.8)], [m(3), y0 + m(0.55)]], 16, p.trav);
  cap(s, arcAt(f, 0, 0, 3, 0, 342, 19), y0 + m(0.6), p.water);
  for (let i = 0; i < 8; i++) {
    const [u, v] = [2.6 * Math.cos((i * Math.PI) / 4), 2.6 * Math.sin((i * Math.PI) / 4)], [x, z] = f.at(m(u), m(v));
    ancientColumn(s, x, y0 + m(0.5), z, m(0.2), m(4), "corinthian", p.marble, p.trav, f.yaw);
  }
  lathe(s, cx, cz, [[m(3), y0 + m(4.5)], [m(3), y0 + m(5)], [m(3.2), y0 + m(5)], [0, y0 + m(6.9)]], 16, p.roof);
  for (const u of [-20, 20]) { block(u, 0, 0.12, 13, 2.6, 0.62, p.trav); block(u, 0, 0.5, 12.2, 1.9, 0.27, p.water); }
  return y0 + MACELLUM_LIVIAE_TOP;
}

/** Nymphaeum of Severus Alexander (AD 226): the display end of the Aqua Iulia, a marble front of two storeys with a
 *  great niche between two open arches that hold the Domitianic trophies, water falling to a wide basin. */
export function drawNymphaeumAlexandri(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.1), p.trav, 0.94);
  // The tapering brick body with the settling tanks, its tiled lean-to at the back.
  const body = [f.at(m(-9), m(-11.8)), f.at(m(9), m(-11.8)), f.at(m(12.5), m(2)), f.at(m(-12.5), m(2))];
  prism(s, body, y0, y0 + m(8.2), p.brick, p.coccio);
  for (const e of edgesOf(body)) {
    band(s, e, y0 + m(7.7), m(0.5), 0.12, p.trav);
    if (e.length < m(16)) for (const t of [0.25, 0.5, 0.75]) opening(s, e, { at: e.length * t, y: y0 + m(1), width: m(1.7), height: m(4.4), head: "round", glass: p.dark, frame: p.trav, arcSteps: 4 });
  }
  block(0, -5.4, 8.2, 17, 11.6, 2.4, p.brick);
  block(0, -5.4, 10.6, 17.6, 12.2, 0.35, p.roof);
  // Upper storey: the great niche and the two trophy arches behind Corinthian columns.
  const top = 14.2, d = 4.6, vc = -0.2;
  for (const [u, long] of [[-11.8, 1.4], [-4.6, 2.2], [4.6, 2.2], [11.8, 1.4]] as const) block(u, vc, 8.2, long, d, top - 8.2, p.marble);
  for (const e of [-1, 1] as const) {
    archThrough(s, f, y0 + m(8.2), e * 8.4, 2.7, 2.6, top - 8.2, d, p.marble, p.giallo, { ring: 0.4, off: vc });
    marbleTrophy(block, e * 8.4, vc + 0.4, 8.2, 4.4, p.marble, p.trav);
  }
  archThrough(s, f, y0 + m(8.2), 0, 3.5, 2.2, top - 8.2, d, p.marble, p.giallo, { ring: 0.5, off: vc });
  block(0, vc - 2, 8.2, 7, 0.6, 5.7, p.porphyry);
  for (const u of [-12.1, -5.3, -3.9, 3.9, 5.3, 12.1]) {
    const [x, z] = f.at(m(u), m(2.75));
    ancientColumn(s, x, y0 + m(8.2), z, m(0.34), m(5.4), "corinthian", p.giallo, p.marble, f.yaw);
    block(u, 2.6, 7.4, 1.1, 1.3, 0.8, p.marble);
    block(u, 2.6, 13.6, 1, 1.2, 0.6, p.marble);
  }
  // The attic with its inscription, statues of the emperor's house and a gilt four-horse chariot over the middle.
  block(0, vc, top, 25.4, d + 0.9, 0.7, p.marble);
  block(0, vc, top + 0.7, 24.4, d - 0.3, 2.6, p.marble);
  for (const h of [15.5, 16.2, 16.9]) block(0, vc + d / 2 - 0.1, h, 14, 0.08, 0.36, p.gilt);
  block(0, vc, 17.5, 25, d + 0.4, 0.5, p.marble);
  ancientQuadriga(s, f.at(0, m(vc)), y0 + m(18), f.yaw + Math.PI / 2, 1, p.gilt);
  for (const u of [-10.6, -6.4, 6.4, 10.6]) {
    standingStatue(s, { at: f.at(m(u), m(vc)), y: y0 + m(18), yaw: f.yaw + Math.PI / 2, heightM: 2.6, pose: Math.abs(u) > 8 ? "armed" : "draped", attribute: Math.abs(u) > 8 ? "spear-shield" : "patera", body: p.marble, pedestalH: 0.4, pedestalStone: p.trav });
  }
  // The lower front: a marble wall with five spouts, the cascade shelf and a wide rounded basin.
  block(0, 2.5, 0, 25, 1, 7.4, p.marble);
  for (const u of [-9.6, -4.8, 0, 4.8, 9.6]) {
    block(u, 3.03, 1.4, 2.6, 0.14, 4.8, Math.abs(u) === 4.8 ? p.porphyry : p.giallo);
    block(u, 3.2, 5.6, 1, 0.5, 0.5, p.bronze);
    block(u, 3.5, 1.6, 0.7, 0.1, 4.1, p.water);
  }
  block(0, 4, 0, 24, 2.2, 1.9, p.trav); block(0, 4.05, 1.9, 23, 1.7, 0.08, p.water);
  const pool = [f.at(m(-14.5), m(5.1)), f.at(m(14.5), m(5.1)), ...Array.from({ length: 13 }, (_, i) => f.at(m(14.5 * Math.cos((i * Math.PI) / 12)), m(5.6 + 6 * Math.sin((i * Math.PI) / 12))))];
  walls(s, pool, y0, y0 + m(0.95), p.marble);
  cap(s, pool, y0 + m(0.95), p.marble, 1);
  cap(s, [f.at(m(-13.8), m(5.3)), f.at(m(13.8), m(5.3)), ...Array.from({ length: 13 }, (_, i) => f.at(m(13.8 * Math.cos((i * Math.PI) / 12)), m(5.6 + 5.4 * Math.sin((i * Math.PI) / 12))))], y0 + m(0.98), p.water, 1.04);
  for (const e of [-1, 1] as const) recliningRiverGod(s, f.at(m(e * 9), m(4.1)), y0 + m(1.95), f.yaw + (e > 0 ? Math.PI : 0), 3, p.marble, p.water, p.gilt);
  return y0 + NYMPHAEUM_ALEXANDRI_TOP;
}

/** The hall of Maecenas: a half-sunk garden hall of reticulate tufa under a tiled gable, its stepped apse to the
 *  west-north-west, a ramp and a small porch at the other end. */
export function drawAuditoriumMaecenatis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, apse = V - 0.35, hall0 = -U + apse;
  retainingPlinth(s, map, outer, y0, p.tufa);
  gabledHall(s, f, y0, [hall0, U - 3.4, -V, V], 6.2, 2.7, p, { sillM: 3.6, windowM: [1.3, 1.6], pitchM: 3.4, wall: p.tufa });
  // The apse: low wall, a ring of niched windows and a half cone of tiles.
  const ring = arcAt(f, hall0, 0, apse, 90, 270, 10);
  prism(s, ring, y0, y0 + m(5.6), p.tufa, p.roof);
  pyramid(s, arcAt(f, hall0, 0, apse + 0.3, 90, 270, 10), y0 + m(5.6), y0 + m(8), p.roof, f.at(m(hall0), 0));
  edgesOf(ring).forEach((e, i) => {
    if (e.length > m(3)) return;
    band(s, e, y0 + m(5.2), m(0.4), 0.1, p.trav);
    if (i % 2 === 1) opening(s, e, { at: e.length / 2, y: y0 + m(3.2), width: m(0.9), height: m(1.5), head: "round", glass: p.dark, frame: p.trav, arcSteps: 4 });
  });
  // The porch over the ramp: four stuccoed columns and a gable, painted red dado.
  const porch = rectAt(f, U - 3.4, U, -3.2, 3.2);
  for (const u of [U - 0.4]) for (const v of [-2.8, -1, 1, 2.8]) { const [x, z] = f.at(m(u), m(v)); ancientColumn(s, x, y0, z, m(0.26), m(4), "tuscan", p.stucco, p.trav, f.yaw); }
  block(U - 0.4, 0, 4, 0.7, 6.4, 0.5, p.stucco);
  ridgeRoof(s, porch, y0 + m(4.5), m(1.4), p.roof, p.stucco);
  for (const v of [-1, 1] as const) block(U - 1.9, v * 3.05, 0, 3, 0.25, 1.1, p.red);
  block(U - 3.36, 0, 0, 0.12, 2.6, 3.6, p.bronze);
  stepsDown(s, map, f, y0, U, 0, "u+", 6, p.trav);
  return y0 + AUDITORIUM_TOP;
}
