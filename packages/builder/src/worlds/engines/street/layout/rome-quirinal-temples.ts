// AD 320 sanctuaries of the Quirinal, the Pincian and the Via Lata (Regiones VI and VII): the giant temple of Serapis with
// its stairs down the hill, Quirinus, the Flavian family, the Sun of Aurelian, Venus Erycina, Fortuna, Salus, Flora, the
// old Capitol, Semo Sancus, the altar of the great fire and a hall of Mithras. Fronts look along +u. Pure CitySolids.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { ancientPedimentRoof, ancientPodiumTemple, ancientTholosTemple, type AncientTempleOptions } from "./ancient-building-kit.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { ancientQuadriga, egyptianObelisk, egyptianSphinx, enthronedStatue, equestrianStatue, recliningRiverGod, standingStatue, type StandingStatueOptions } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { range } from "./rome-esquiline-b-gardens.ts";
import { arcAt, archThrough, blocksOn, m, rectAt, romePaints, stepsDown, type Block, type RomePaints } from "./rome-esquiline-b-kit.ts";
import { ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";

export const SERAPIS_TOP = m(38);
export const COURT_TOP = m(11);
export const SCALAE_TOP = m(3);
const SCALAE_CREST = 1.5;
export const QUIRINUS_TOP = m(23);
export const SMALL_TEMPLE_TOP = m(17);
export const GENS_FLAVIA_TOP = m(22);
export const ARA_TOP = m(3);
export const SOL_TOP = m(21);
export const ERYCINA_TOP = m(18);
export const MITHRAEUM_BARBERINI_TOP = m(7);

const EACH = [-1, 1] as const;
type Side = "u+" | "u-" | "v+" | "v-";

export interface CourtLook {
  /** Depth of the ranges, height of their columns and the gap between two of them, in metres. */
  deep: number; colM: number; gapM: number; order: "corinthian" | "ionic" | "tuscan";
  shaft: Material; wall: Material; gates: readonly Side[]; gateM?: number;
}

/** Four roofed ranges round an open court: a closed outer wall with niches, columns to the court, and gates with a gable.
 *  Returns the half sizes of the open court in metres. */
export function porticoCourt(s: CitySolids, map: CityMap, b: MapBuilding, p: RomePaints, o: CourtLook): { f: LandmarkFrame; y0: number; block: Block; U: number; V: number; cu: number; cv: number } {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, cu = U - o.deep, cv = V - o.deep, gate = (o.gateM ?? 5) / 2, eave = o.colM + 0.9, high = eave + 1.3;
  retainingPlinth(s, map, outer, y0, p.tufa);
  for (const side of ["u+", "u-", "v+", "v-"] as const) {
    const alongU = side[0] === "v", sign = side[1] === "+" ? 1 : -1, half = alongU ? U : V, lengthM = alongU ? cu : cv, wallAt = sign * ((alongU ? V : U) - 0.4), colAt = sign * ((alongU ? cv : cu) + 0.6);
    const put = (along: number, off: number, h: number, long: number, wide: number, tall: number, c: Material): void => (alongU ? block(along, off, h, long, wide, tall, c) : block(off, along, h, wide, long, tall, c));
    const strip = (a: number, c: number): readonly [number, number, number, number] => (alongU ? [-half, half, Math.min(a, c), Math.max(a, c)] : [Math.min(a, c), Math.max(a, c), -half, half]);
    const open = o.gates.includes(side);
    cap(s, rectAt(f, ...strip(sign * (alongU ? V : U), colAt - sign * 0.6)), y0 + m(0.14), p.trav, 0.97);
    if (!open) put(0, wallAt, 0, 2 * half, 0.8, high, o.wall);
    else {
      for (const e of EACH) put((e * (half + gate)) / 2, wallAt, 0, half - gate, 0.8, high, o.wall);
      archThrough(s, f, y0, 0, gate, Math.max(2.4, o.colM - gate), high + 0.6, 1.8, p.stucco, p.marble, { ring: 0.45, off: wallAt, crossV: !alongU });
      for (const e of EACH) put(e * (gate + 0.5), wallAt, 0, 1, 1.8, high + 0.6, p.marble);
      put(0, wallAt, high + 0.6, o.gateM ? o.gateM + 3 : 8, 2.4, 0.6, p.marble);
      put(0, wallAt, high + 1.2, (o.gateM ?? 5) + 1.4, 1.6, 0.9, p.stucco);
      const at = sign * (alongU ? V : U);
      stepsDown(s, map, f, y0 + m(0.14), alongU ? 0 : at, alongU ? at : 0, side, (o.gateM ?? 5) + 1, p.trav);
    }
    put(0, wallAt, high, 2 * half + 0.2, 1.1, 0.3, p.roof);
    const n = Math.max(3, Math.round((2 * lengthM + 1.2) / o.gapM) + 1), from: [number, number] = alongU ? [-lengthM - 0.6, colAt] : [colAt, -lengthM - 0.6], to: [number, number] = alongU ? [lengthM + 0.6, colAt] : [colAt, lengthM + 0.6];
    ancientColumnRow(s, f.at(m(from[0]), m(from[1])), f.at(m(to[0]), m(to[1])), n, y0 + m(0.14), m(o.colM), m(o.colM * 0.062), o.order, o.shaft, p.marble, f.yaw);
    put(0, colAt, o.colM + 0.14, 2 * lengthM + 2, 0.8, 0.7, p.marble);
    // The lean-to roof falls from the wall to the columns.
    const lip = colAt - sign * 0.5, q = (along: number, off: number, h: number): [number, number, number] => { const [x, z] = alongU ? f.at(m(along), m(off)) : f.at(m(off), m(along)); return [x, y0 + m(h), z]; };
    s.face([q(-half + 0.4, wallAt, high), q(half - 0.4, wallAt, high), q(lengthM + 0.1, lip, eave), q(-lengthM - 0.1, lip, eave)], p.roof, 0.86 + 0.06 * sign);
    // Painted panels on the back wall between the columns.
    for (let i = 0; i + 1 < n; i += 2) { const along = -lengthM + ((i + 0.5) * 2 * lengthM) / (n - 1); if (!open || Math.abs(along) > gate + 1.6) put(along, wallAt - sign * 0.43, 0.8, o.gapM * 0.62, 0.06, 2.4, i % 4 ? p.red : p.giallo); }
  }
  return { f, y0, block, U, V, cu, cv };
}

/** Templum Serapidis on the brow of the Quirinal: twelve giant columns of nearly 20 m across the front, the largest
 *  temple of the city, high over the Via Lata, with sphinxes before its stair. */
export function drawTemplumSerapidis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, pod = 2.6, col = 19.8, u1 = U - 6;
  retainingPlinth(s, map, outer, y0, p.brick);
  prism(s, rectAt(f, -U, u1, -V, V), y0, y0 + m(pod), p.marble, p.trav);
  for (let k = 0; k < 6; k++) block(u1 + 0.5 + k, 0, 0, 1, 2 * V - 5, pod * (1 - (k + 0.6) / 6.6), p.marble);
  for (const v of EACH) block(u1 + 3, v * (V - 1.2), 0, 6, 2.4, pod, p.marble);
  // The cella of brick faced in marble, its walls 6 m inside the columns.
  prism(s, rectAt(f, -U + 4, 12, -V + 11, V - 11), y0 + m(pod), y0 + m(pod + col), p.stucco, p.stucco);
  for (const e of edgesOf(rectAt(f, -U + 4, 12, -V + 11, V - 11))) for (const h of [pod + 5, pod + 10, pod + 15]) band(s, e, y0 + m(h), m(0.4), 0.16, p.marble);
  block(12.1, 0, pod, 0.5, 6.4, 12, p.bronze); block(12.2, 0, pod + 12, 0.8, 8.4, 0.9, p.marble);
  const row = (u: number): void => ancientColumnRow(s, f.at(m(u), m(-V + 2.4)), f.at(m(u), m(V - 2.4)), 12, y0 + m(pod), m(col), m(0.98), "corinthian", p.marble, p.marble, f.yaw);
  row(u1 - 2); row(u1 - 8);
  for (const v of EACH) ancientColumnRow(s, f.at(m(u1 - 14), m(v * (V - 2.4))), f.at(m(-U + 2.4), m(v * (V - 2.4))), 10, y0 + m(pod), m(col), m(0.98), "corinthian", p.marble, p.marble, f.yaw);
  const eave = pod + col, mid = (u1 - U) / 2;
  block(mid, 0, eave, U + u1 - 1, 2 * V - 1.6, 2.4, p.marble); block(mid, 0, eave + 2.4, U + u1 + 0.8, 2 * V, 1.5, p.trav);
  ancientPedimentRoof(s, rectAt(f, -U + 0.2, u1 - 0.2, -V + 0.4, V - 0.4), y0 + m(eave + 3.9), m(9.4), { roof: p.roof, rib: ROME_MARBLE_LOOK.roofRib, gable: p.marble, tympanum: ROME_STONES.tympanumOchre, gold: p.gilt, acroteria: true });
  enthronedStatue(s, { at: f.at(m(u1 - 0.7), 0), y: y0 + m(eave + 4), yaw: f.yaw, heightM: 4.6, body: p.gilt, throne: p.marble, headgear: "modius", pedestalH: 0 });
  for (const v of EACH) egyptianSphinx(s, f.at(m(u1 + 3), m(v * (V - 1.2))), y0 + m(pod + 0.01), f.yaw, 3.4, "#4d574a", p.marble);
  for (const v of EACH) egyptianObelisk(s, f.at(m(U + 7), m(v * 11)), y0, f.yaw, 9, p.pink, p.trav, p.gilt);
  return y0 + SERAPIS_TOP;
}

/** The court of Serapis: porticoes on three sides of the temple, open with gates to the hill road on the east. */
export function drawPorticusSerapidis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const p = romePaints(), f = eastFrame(b.rings[0] ?? []), northSouth = Math.abs(f.u[1]) > Math.abs(f.u[0]);
  // The court is longer from north to south, so its gate to the east lies on the long side.
  porticoCourt(s, map, b, p, { deep: 6, colM: 6.4, gapM: 3.6, order: "corinthian", shaft: p.granite, wall: p.brick, gates: [northSouth ? (f.v[0] > 0 ? "v+" : "v-") : "u+"], gateM: 7 });
  return landmarkBaseY(map, b) + COURT_TOP;
}

/** The stairs of Serapis: twin flights in brick towers that climb 20 m from the Campus to the temple hill. */
export function drawScalaeSerapidis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = eastFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  const half = V - 18, stages = 7, long = (2 * U) / stages, edge = (k: number): number => k * long - U;
  /** The highest ground on a line across v0..v1 at u, over the base of the stairs, in metres. */
  const ground = (u: number, v0: number, v1: number): number => map.hasTerrain ? Math.max(...[v0, (v0 + v1) / 2, v1].map((v) => { const [x, z] = f.at(m(u), m(v)); return (GROUND_Y + map.groundOffset(x, z) - y0) * CITY_UNIT; })) : 0;
  const foot = -(map.hasTerrain ? 27 : 1);
  for (const v of EACH) {
    const mid = v * (V - 9), v0 = Math.min(v * V, v * (V - 18)), v1 = Math.max(v * V, v * (V - 18));
    // The roofs of each tower climb with the hill from the Campus to the platform of the temple, a flight on each stage.
    const tops = Array.from({ length: stages }, (_, k) => Math.min(SCALAE_CREST, ground(edge(k + 1), v0, v1) + 4.6));
    tops.forEach((h, k) => {
      const ring = rectAt(f, edge(k), edge(k + 1), v0, v1), rise = (tops[k + 1] ?? h) - h;
      prism(s, ring, y0 + m(foot), y0 + m(h), p.brick, p.trav);
      for (const e of edgesOf(ring)) {
        band(s, e, y0 + m(h - 0.5), m(0.5), 0.2, p.trav);
        const side = e.n[0] * f.v[0] + e.n[1] * f.v[1];
        if (Math.abs(side) < 0.9) continue;
        const at = side > 0 ? v1 : v0, low = Math.max(ground(edge(k), at, at), ground(edge(k + 1), at, at));
        for (let y = h - 4.4; y > low + 0.3; y -= 5) opening(s, e, { at: e.length / 2, y: y0 + m(y), width: m(3.2), height: m(3.6), head: "round", glass: p.dark, frame: p.trav, arcSteps: 5 });
      }
      const n = Math.round(rise / 0.42);
      for (let i = 0; i < n; i++) block(edge(k) + ((i + 0.5) * long) / n, mid, h, long / n, 7, ((i + 1) * rise) / n, p.marble);
      for (const w of EACH) block((edge(k) + edge(k + 1)) / 2, mid + w * 8.6, h, long, 0.5, 1.1, p.marble);
    });
    const street = ground(-U, v0, v1);
    archThrough(s, f, y0 + m(street), mid, 2.8, 3.4, 8, 1.4, p.brick, p.trav, { ring: 0.6, off: -U - 0.7, crossV: true });
  }
  // The yard between the towers goes up in garden terraces with niches in their walls and the lying Nile and Tiber.
  let before = ground(-U, -half, half);
  stepsDown(s, map, f, y0 + m(before + 0.2), -U, 0, "u-", 2 * half, p.trav);
  for (let k = 0; k < stages; k++) {
    const level = Math.max(before + 0.2, ground(edge(k + 1), -half, half) + 0.2), u = edge(k), face = level - before;
    prism(s, rectAt(f, u, edge(k + 1), -half, half), y0 + m(foot), y0 + m(level), p.trav, p.trav);
    if (face > 2) for (const v of [-half + 3, half - 3]) { block(u - 0.1, v, before + 0.5, 0.3, 3, face - 0.9, p.marble); block(u - 0.22, v, before + 0.7, 0.2, 2.1, face - 1.4, p.red); }
    // A stair in the middle climbs from each terrace to the next.
    const n = Math.round(face / 0.3);
    if (face > 0.6 && k) for (let i = 0; i < n; i++) block(u - (i + 0.5) * 0.36, 0, before, 0.36, 4, face - (i * face) / n, p.marble);
    for (const v of EACH) block(u + long * 0.55, v * (half - 1.1), level, long * 0.7, 1.2, 0.8, p.hedge);
    before = level;
  }
  const basin = Math.max(ground(-U, -half, half), ground(edge(1), -half, half)) + 0.2;
  for (const v of EACH) recliningRiverGod(s, f.at(m(edge(1) - 4.6), m(v * 5)), y0 + m(basin + 0.7), f.yaw + Math.PI / 2, 4.2, p.marble, p.water, p.gilt);
  for (const v of EACH) block(edge(1) - 4.6, v * 5, basin, 3, 5.4, 0.7, p.trav);
  return y0 + SCALAE_TOP;
}

type TempleKind = "quirinus" | "salus" | "flora" | "capitolium" | "sancus" | "fortuna";
const TEMPLES: Readonly<Record<TempleKind, AncientTempleOptions>> = {
  quirinus: { podiumM: 3, colM: 10.4, riseM: 4.4, colsFront: 8, colsFlank: 15, order: "doric", peripteral: true, goldAcroteria: true },
  salus: { podiumM: 2.8, colM: 7.4, riseM: 3, colsFront: 6, order: "corinthian", goldAcroteria: true },
  flora: { podiumM: 2.2, colM: 5.6, riseM: 2.2, colsFront: 4, order: "ionic" },
  capitolium: { podiumM: 2.4, colM: 6.2, riseM: 3.2, colsFront: 4, order: "tuscan", goldAcroteria: true },
  sancus: { podiumM: 2, colM: 5, riseM: 2, colsFront: 4, order: "tuscan" },
  fortuna: { podiumM: 2.8, colM: 8, riseM: 3.8, colsFront: 6, colsFlank: 7, order: "corinthian", peripteral: true, goldAcroteria: true },
};

type Figure = Pick<StandingStatueOptions, "pose" | "attribute" | "headgear"> & { bronze?: boolean };
/** The two figures that flank the stair of each temple. */
const GUARDS: Readonly<Record<TempleKind, readonly [Figure, Figure]>> = {
  quirinus: [{ pose: "armed", attribute: "spear", headgear: "helmet", bronze: true }, { pose: "draped", attribute: "sceptre", headgear: "diadem" }],
  salus: [{ pose: "draped", attribute: "patera", headgear: "diadem" }, { pose: "draped", attribute: "serpent-staff" }],
  flora: [{ pose: "draped", attribute: "none", headgear: "diadem" }, { pose: "draped", attribute: "patera" }],
  capitolium: [{ pose: "draped", attribute: "sceptre", headgear: "diadem" }, { pose: "armed", attribute: "spear-shield", headgear: "helmet" }],
  sancus: [{ pose: "standing", attribute: "bow", bronze: true }, { pose: "draped", attribute: "scroll" }],
  fortuna: [{ pose: "draped", attribute: "cornucopia-rudder", headgear: "diadem" }, { pose: "draped", attribute: "cornucopia-rudder", headgear: "modius" }],
};

/** A podium temple of the hill with the guardian figures on its stair cheeks and an altar before it. */
export function drawQuirinalTemple(s: CitySolids, map: CityMap, b: MapBuilding, kind: TempleKind): number {
  const f0 = eastFrame(b.rings[0] ?? []), raw = ancientPodiumTemple(s, map, b, kind === "sancus" || kind === "capitolium" ? ROME_TRAVERTINE_LOOK : ROME_MARBLE_LOOK, { ...TEMPLES[kind], flipFront: isFlipped(b) }), p = romePaints();
  const { y0, top } = raw, U = f0.halfU * CITY_UNIT, V = f0.halfV * CITY_UNIT, pod = TEMPLES[kind].podiumM ?? 2;
  GUARDS[kind].forEach((g, i) => {
    const { bronze, ...figure } = g;
    standingStatue(s, { at: f0.at(m(U * 0.86), m((i ? 1 : -1) * V * 0.89)), y: y0 + m(pod), yaw: f0.yaw, heightM: 2.1, ...figure, body: bronze ? p.bronze : p.marble, accent: p.gilt, pedestalH: 0.6, pedestalStone: p.trav });
  });
  if (kind === "capitolium") ancientQuadriga(s, f0.at(m(U * 0.64), 0), top, f0.yaw, 0.7, p.roof);
  stepsDown(s, map, f0, y0 + m(0.1), U, 0, "u+", 2 * V * 0.78, p.trav);
  return top + m(kind === "capitolium" ? 2 : 0.6);
}
/** The shared temple kit reads the raw frame; a temple whose raw axis points west turns round to face +u. */
const isFlipped = (b: MapBuilding): boolean => landmarkFrame(b.rings[0] ?? []).u[0] < 0;

/** The court of Quirinus or of the Flavian house: marble porticoes with two gates. */
export function drawQuirinalPorticus(s: CitySolids, map: CityMap, b: MapBuilding, kind: "quirinus" | "flavia"): number {
  const p = romePaints(), { f, y0, cu, cv } = porticoCourt(s, map, b, p, kind === "quirinus"
    ? { deep: 7, colM: 5.4, gapM: 3.4, order: "corinthian", shaft: p.marble, wall: p.stucco, gates: ["u+", "u-"], gateM: 5 }
    : { deep: 7, colM: 5.4, gapM: 3.4, order: "corinthian", shaft: p.giallo, wall: p.stucco, gates: ["v+", "v-"], gateM: 5 });
  const gods = kind === "quirinus" ? ["spear", "sceptre", "shield", "patera"] as const : ["globe", "sceptre", "patera", "scroll"] as const;
  gods.forEach((attribute, i) => standingStatue(s, { at: f.at(m((i % 2 ? 1 : -1) * (cu - 2)), m((i > 1 ? 1 : -1) * (cv - 2))), y: y0, yaw: f.yaw + (i % 2 ? Math.PI : 0), heightM: 2.2, pose: attribute === "spear" || attribute === "shield" ? "armed" : "draped", attribute, body: p.marble, pedestalH: 1.2, pedestalStone: p.trav }));
  return y0 + COURT_TOP;
}

/** Templum Gentis Flaviae: the round marble tomb temple Domitian built over the house he was born in. */
export function drawGensFlavia(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const top = ancientTholosTemple(s, map, b, { ...ROME_MARBLE_LOOK, roof: ROME_STONES.giltBronze }), f = eastFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b), p = romePaints(), r = f.halfU * CITY_UNIT;
  for (const [i, v] of EACH.entries()) for (const u of EACH) standingStatue(s, { at: f.at(m(u * (r + 2.2)), m(v * 5)), y: y0, yaw: f.yaw + (u > 0 ? 0 : Math.PI), heightM: 2.4, pose: i ? "armed" : "draped", attribute: i ? "sceptre" : "patera", headgear: "diadem", body: i ? p.gilt : p.marble, pedestalH: 1.3, pedestalStone: p.trav });
  stepsDown(s, map, f, y0, r, 0, "u+", 7, p.trav);
  return Math.max(top, y0 + GENS_FLAVIA_TOP);
}

/** One of Domitian's altars of the great fire: a plain travertine block on a paved step behind a row of stone posts. */
export function drawAraIncendii(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.rough);
  block(0, 0, 0, 2 * U, 2 * V, 0.34, p.trav); block(0, 0, 0.34, 2 * U - 0.9, 2 * V - 0.9, 0.24, p.rough);
  block(0, 0, 0.58, 2 * U - 1.6, 2 * V - 1.5, 1.2, p.marble); block(0, 0, 1.78, 2 * U - 1.2, 2 * V - 1.1, 0.24, p.trav);
  block(0, V - 0.72, 0.9, 2.6, 0.06, 0.6, p.bronze); block(0, 0, 2.02, 1.2, 0.7, 0.16, "#3b332c");
  return y0 + ARA_TOP;
}

/** Templum Solis of Aurelian (AD 274): a great court with porticoes and curved niches, the round temple of the Sun in
 *  its middle, eight porphyry columns and the god in his chariot over the gate. */
export function drawTemplumSolis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const p = romePaints(), { f, y0, block, U, cu, cv } = porticoCourt(s, map, b, p, { deep: 9, colM: 7.6, gapM: 4.2, order: "corinthian", shaft: p.granite, wall: p.stucco, gates: ["u+", "u-"], gateM: 7 });
  ancientQuadriga(s, f.at(m(U - 0.6), 0), y0 + m(11.4), f.yaw, 1.2, p.gilt);
  for (const v of EACH) {
    block(0, v * (cv - 3), 0, 2 * cu - 12, 3, 0.55, p.hedge);
    for (const u of [-30, -15, 15, 30]) standingStatue(s, { at: f.at(m(u), m(v * (cv - 6.4))), y: y0, yaw: f.yaw - (v * Math.PI) / 2, heightM: 2.3, pose: Math.abs(u) > 20 ? "standing" : "draped", attribute: Math.abs(u) > 20 ? "globe" : "patera", headgear: "radiate", body: Math.abs(u) > 20 ? p.gilt : p.marble, pedestalH: 1.2, pedestalStone: p.trav });
  }
  // The round temple on a stepped base: a drum, a ring of porphyry columns and a gilded roof with the globe of the Sun.
  const at = (h: number): number => y0 + m(h), r = 17;
  lathe(s, f.cx, f.cz, [[m(r + 4), y0], [m(r + 4), at(1)], [m(r + 2.6), at(1)], [m(r + 2.6), at(2)], [m(r + 1.2), at(2)], [m(r + 1.2), at(3)], [m(9.4), at(3)]], 32, p.marble, f.yaw);
  lathe(s, f.cx, f.cz, [[m(10), at(3)], [m(10), at(13)]], 32, p.stucco, f.yaw);
  for (let i = 0; i < 24; i++) { const [x, z] = arcAt(f, 0, 0, r - 1, i * 15, i * 15, 1)[0]!; ancientColumn(s, x, at(3), z, m(0.62), m(9.6), "corinthian", i % 3 ? p.marble : p.porphyry, p.marble, f.yaw + (i * Math.PI) / 12); }
  lathe(s, f.cx, f.cz, [[m(r - 2), at(12.6)], [m(r), at(12.6)], [m(r), at(14)], [m(r + 0.5), at(14)], [m(r + 0.5), at(14.5)], [m(9), at(17)], [m(3), at(18.6)], [0, at(18.9)]], 32, p.gilt, f.yaw);
  lathe(s, f.cx, f.cz, [[m(0.3), at(18.6)], [m(1), at(19.6)], [m(0.3), at(20.6)], [0, at(20.7)]], 10, p.gilt);
  for (const u of EACH) block(u * 10, 0, 3, 0.4, 3.4, 6.4, p.bronze);
  block(cu - 12, 0, 0, 3.4, 5, 1.5, p.marble); block(cu - 12, 0, 1.5, 3.8, 5.4, 0.25, p.trav);
  for (const v of EACH) equestrianStatue(s, f.at(m(-cu + 9), m(v * 9)), y0, f.yaw + Math.PI, 1.3, p.gilt, p.trav);
  return y0 + SOL_TOP;
}

/** Aedes Veneris Erycinae in the gardens of Sallust: a round temple open on every side under a light dome. */
export function drawVenusErycina(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const top = ancientTholosTemple(s, map, b, ROME_MARBLE_LOOK, "corinthian"), f = eastFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b), p = romePaints(), r = f.halfU * CITY_UNIT;
  stepsDown(s, map, f, y0, r, 0, "u+", 6, p.trav);
  standingStatue(s, { at: f.at(m(r + 1.4), m(4.6)), y: y0, yaw: f.yaw, heightM: 2.4, pose: "draped", headgear: "diadem", body: p.marble, pedestalH: 1.2, pedestalStone: p.trav });
  return Math.max(top, y0 + ERYCINA_TOP);
}

/** The hall of Mithras in the Horti Barberini: a low half-sunk brick house with a tiled roof, only its small door shows. */
export function drawMithraeumBarberini(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.brick);
  range(s, f, y0, [-U, U, -V, V], 4.2, p, { rows: [[2.6, 0.8, 0.9]], pitchM: 3.6, rise: 2, lit: true });
  block(U + 0.02, 0, 0, 0.2, 1.7, 2.5, p.wood); block(U + 0.04, 0, 2.5, 0.4, 2.3, 0.35, p.trav); block(U + 0.1, 0, 2.95, 0.1, 1.2, 0.8, p.gilt);
  stepsDown(s, map, f, y0, U, 0, "u+", 2.6, p.trav);
  return y0 + MITHRAEUM_BARBERINI_TOP;
}
