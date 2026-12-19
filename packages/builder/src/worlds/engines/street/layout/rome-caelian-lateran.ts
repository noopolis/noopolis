// AD 320 Lateran works (Regio II): the Constantinian basilica in its last building season (apse and nave walls up, the
// west half roofed, the east end still in trusses and scaffold), the round baptistery, the building yard in the
// atrium's place, and the ground of the Castra Nova of the Equites Singulares, pulled down after AD 312 for it.
// Reconstructions from the Lanciani plate 37 outline and the Liber Pontificalis dimensions; the Lateran Baptistery
// shape under Constantine is debated (an octagon only came with Sixtus III), so it is drawn as a round drum.
import { ancientPaint, illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { subRect } from "./ancient-building-kit.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { band, edgesOf, facing, landmarkBaseY, lathe, opening, prism, ridgeRoof, pyramid, retainingPlinth, type Edge, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;
export const LATERAN_TOP = m2u(34.5);
export const BAPTISTERY_TOP = m2u(15.2);
export const WORKS_TOP = m2u(15.5);
export const CASTRA_NOVA_TOP = m2u(1.4);

/** An outward-facing wall edge of a frame's rectangle: `side` 0 east, 1 west, 2 south (+v), 3 north (-v). */
export function frameEdge(f: LandmarkFrame, side: 0 | 1 | 2 | 3, uHalf = f.halfU, vHalf = f.halfV): Edge {
  const [a, b, u, n, length]: [Point2, Point2, Point2, Point2, number] = side === 0
    ? [f.at(uHalf, -vHalf), f.at(uHalf, vHalf), f.v, f.u, 2 * vHalf]
    : side === 1 ? [f.at(-uHalf, vHalf), f.at(-uHalf, -vHalf), [-f.v[0], -f.v[1]], [-f.u[0], -f.u[1]], 2 * vHalf]
      : side === 2 ? [f.at(uHalf, vHalf), f.at(-uHalf, vHalf), [-f.u[0], -f.u[1]], f.v, 2 * uHalf]
        : [f.at(-uHalf, -vHalf), f.at(uHalf, -vHalf), f.u, [-f.v[0], -f.v[1]], 2 * uHalf];
  return { a, b, length, u, n };
}

/** A monopitch roof slope between two long edges at heights yOut and yIn over u0..u1, as one lit quad. */
function shed(m: CitySolids, f: LandmarkFrame, u0: number, u1: number, vOut: number, vIn: number, yOut: number, yIn: number, color: Material): void {
  const p = (u: number, v: number, y: number): Point3 => { const [x, z] = f.at(u, v); return [x, y, z]; };
  m.face([p(u0, vOut, yOut), p(u1, vOut, yOut), p(u1, vIn, yIn), p(u0, vIn, yIn)], color, 0.84 + 0.12 * facing([f.v[0] * Math.sign(vOut), f.v[1] * Math.sign(vOut)]));
}

/** A timber truss: two rafters meeting at the ridge over a tie beam, `thick` wide along u. */
function truss(m: CitySolids, f: LandmarkFrame, u: number, vHalf: number, yEave: number, rise: number, wood: Material): void {
  const p = (du: number, v: number, y: number): Point3 => { const [x, z] = f.at(u + du, v); return [x, y, z]; };
  const t = m2u(0.22), w = m2u(0.45);
  for (const side of [-1, 1]) m.face([p(-t, side * vHalf, yEave), p(t, side * vHalf, yEave), p(t, 0, yEave + rise), p(-t, 0, yEave + rise)], wood, 0.9);
  const [x, z] = f.at(u, 0);
  m.box(x, yEave - w, z, 2 * t, w, 2 * vHalf, wood, f.yaw);
  m.box(x, yEave, z, 2 * t, rise * 0.55, w, wood, f.yaw);
}

/** Scaffold of round poles and board decks along an edge from `from` to `to` (metres along it), `levels` decks high. */
function scaffold(m: CitySolids, e: Edge, y0: number, from: number, to: number, levelM: number, levels: number, wood: Material): void {
  const pitch = 3.2, n = Math.max(2, Math.round((to - from) / pitch));
  for (let i = 0; i <= n; i++) {
    const t = from + ((to - from) * i) / n, px = e.a[0] + e.u[0] * t + e.n[0] * m2u(1.5), pz = e.a[1] + e.u[1] * t + e.n[1] * m2u(1.5);
    m.box(px, y0, pz, m2u(0.16), m2u(levelM * levels), m2u(0.16), wood);
  }
  const cx = e.a[0] + e.u[0] * (from + to) / 2 + e.n[0] * m2u(1.5), cz = e.a[1] + e.u[1] * (from + to) / 2 + e.n[1] * m2u(1.5);
  for (let l = 1; l <= levels; l++) {
    m.box(cx, y0 + m2u(levelM * l), cz, m2u(to - from), m2u(0.14), m2u(0.2), wood, Math.atan2(e.u[1], e.u[0]));
    m.box(cx - e.n[0] * m2u(0.7), y0 + m2u(levelM * l) - m2u(0.05), cz - e.n[1] * m2u(0.7), m2u(to - from), m2u(0.06), m2u(1.4), wood, Math.atan2(e.u[1], e.u[0]));
  }
}

/** The Constantinian Lateran basilica (98 x 55 m): five aisles, apse to the west, west half roofed, east end in trusses. */
export function drawLateranBasilica(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, S = ROME_STONES, L = ROME_MARBLE_LOOK;
  const brick = ancientPaint("latericium", B.brick), roof = ancientPaint("terracotta", B.roof), trav = ancientPaint("limestone", B.trim);
  const wood = ancientPaint("timber", L.timber), gilt = ancientPaint("bronze", S.giltBronze);
  const U = f.halfU, V = f.halfV, apseD = m2u(14), naveV = V * 0.435, innerV = V * 0.66, workU = U * 0.12;
  const bodyU0 = -U + apseD;
  const hOut = y0 + m2u(12.5), hIn = y0 + m2u(19), hNave = y0 + m2u(28.5), rise = m2u(5.5);

  retainingPlinth(m, map, outer, y0, brick);
  prism(m, subRect(f, bodyU0, U, -V, V), y0, hOut, brick, roof);
  prism(m, subRect(f, bodyU0, U, -innerV, innerV), hOut, hIn, brick, roof);
  prism(m, subRect(f, bodyU0, U, -naveV, naveV), hIn, hNave, brick, roof);
  // Roofs: the aisles and the nave are tiled to workU (west of it) and open rafters and trusses east of it.
  for (const s of [-1, 1]) {
    shed(m, f, bodyU0, workU, s * V, s * innerV, hOut, hOut + m2u(1.4), roof);
    shed(m, f, bodyU0, workU, s * innerV, s * naveV, hIn, hIn + m2u(1.6), roof);
  }
  ridgeRoof(m, subRect(f, bodyU0, workU, -naveV, naveV), hNave, rise, roof, brick);
  for (let u = workU + m2u(3); u < U - m2u(2); u += m2u(5.6)) {
    truss(m, f, u, naveV, hNave, rise, wood);
    truss(m, f, u, innerV, hIn, m2u(1.6), wood);
    truss(m, f, u, V, hOut, m2u(1.4), wood);
  }
  // The apse: a half drum of brick under a half cone of tiles, windows in the curve.
  const R = naveV, arc: Point2[] = [];
  for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 + (Math.PI * i) / 8; arc.push(f.at(bodyU0 + R * Math.cos(a) * 0.98, R * Math.sin(a))); }
  prism(m, arc, y0, hNave, brick, roof);
  pyramid(m, arc, hNave, hNave + rise * 0.9, roof, f.at(bodyU0 - m2u(1), 0));
  for (const e of edgesOf(arc)) {
    if (e.length < m2u(2)) continue;
    opening(m, e, { at: e.length / 2, y: y0 + m2u(18), width: m2u(2.0), height: m2u(5.6), head: "round", glass: illuminated(B.dark, false), frame: trav, arcSteps: 4 });
  }
  // Windows: round-headed lights in the outer aisle wall and the nave clerestory, a great portal and five doors east.
  const south = frameEdge(f, 2, U, V), north = frameEdge(f, 3, U, V), east = frameEdge(f, 0, U, V);
  for (const [e, offset] of [[south, 0], [north, bodyU0 + U]] as const) {
    for (let at = m2u(5); at < U - bodyU0 - m2u(3); at += m2u(7)) {
      opening(m, e, { at: at + offset, y: y0 + m2u(5.5), width: m2u(1.7), height: m2u(4.2), head: "round", glass: B.dark, frame: trav, arcSteps: 4 });
    }
    band(m, e, hOut - m2u(0.8), m2u(0.8), 0.14, trav);
  }
  for (let k = -2; k <= 2; k++) {
    opening(m, east, { at: east.length / 2 + k * m2u(7.6), y: y0, width: m2u(k === 0 ? 4.4 : 2.6), height: m2u(k === 0 ? 7.6 : 4.6), head: "round", glass: B.dark, frame: trav, arcSteps: 5 });
  }
  band(m, east, hNave - m2u(0.9), m2u(0.9), 0.16, trav);
  // Scaffold on the east front; a gilt finial marks the west gable (the roof carried no cross).
  scaffold(m, east, y0, m2u(2), east.length - m2u(2), 4.6, 5, wood);
  const [gx, gz] = f.at(-U + m2u(3), 0);
  m.box(gx, hNave + rise * 0.9, gz, m2u(0.7), m2u(0.9), m2u(0.7), gilt, f.yaw);
  return y0 + LATERAN_TOP + m2u(2);
}

/** The baptistery: a round brick drum under a low timber cone, a porch to the east, eight small windows. */
export function drawLateranBaptistery(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), roof = ancientPaint("terracotta", B.roof), marble = ancientPaint("whiteMarble", L.marble);
  const gilt = ancientPaint("bronze", S.giltBronze), trav = ancientPaint("limestone", B.trim);
  const R = Math.min(f.halfU, f.halfV) * 0.98;
  retainingPlinth(m, map, outer, y0, brick);
  lathe(m, f.cx, f.cz, [[R * 1.05, y0 - m2u(1)], [R * 1.05, y0 + m2u(1.4)], [R, y0 + m2u(1.4)], [R, y0 + m2u(9.2)], [R * 1.05, y0 + m2u(9.2)], [R * 1.05, y0 + m2u(9.9)]], 20, brick);
  lathe(m, f.cx, f.cz, [[R * 1.03, y0 + m2u(5)], [R * 1.03, y0 + m2u(5.5)]], 20, trav);
  lathe(m, f.cx, f.cz, [[R * 1.08, y0 + m2u(9.9)], [R * 0.55, y0 + m2u(12.6)], [R * 0.12, y0 + m2u(14.2)]], 20, roof);
  lathe(m, f.cx, f.cz, [[R * 0.14, y0 + m2u(13.9)], [R * 0.1, y0 + m2u(14.9)], [0, y0 + m2u(15.3)]], 8, gilt);
  for (let i = 0; i < 8; i++) {
    const a = f.yaw + Math.PI / 8 + (i * Math.PI) / 4, x = f.cx + Math.cos(a) * R * 1.005, z = f.cz + Math.sin(a) * R * 1.005;
    m.box(x, y0 + m2u(5.8), z, m2u(0.4), m2u(2.4), m2u(1.2), illuminated(B.dark, false), a);
  }
  // Porch east: two porphyry columns and a gabled lean-to over the door toward the basilica.
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw);
  const rm = R * M;
  for (const s of [-1, 1]) fr.box(rm + 2.4, s * 1.8, 0, 0.7, 0.7, 5.4, ancientPaint("colouredMarble", S.porphyry));
  fr.box(rm + 2.4, 0, 5.4, 3.0, 5.2, 0.5, marble);
  fr.box(rm + 1.0, 0, 5.9, 4.0, 5.6, 0.4, roof);
  return y0 + BAPTISTERY_TOP;
}

/** The building yard in the atrium's place: kilns, brick and timber stacks, column drums, a crane and workshop sheds. */
export function drawLateranWorks(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), wood = ancientPaint("timber", L.timber), roof = ancientPaint("terracotta", B.roof);
  const marble = ancientPaint("whiteMarble", L.marble), granite = ancientPaint("limestone", S.greyGranite), lime = ancientPaint("plaster", "#e8e2d2");
  const sand = ancientPaint("cocciopesto", B.sand), tufa = ancientPaint("greyTuff", ROME_TUFF_LOOK.wall);
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw), W = f.halfU * M, D = f.halfV * M;
  retainingPlinth(m, map, outer, y0, tufa);
  fr.box(0, 0, 0, 2 * W * 0.98, 2 * D * 0.98, 0.15, sand);
  // Timber hoarding round the yard, open on the east side toward the Via Tusculana.
  fr.box(0, -D + 0.1, 0, 2 * W, 0.2, 2.6, wood);
  fr.box(0, D - 0.1, 0, 2 * W, 0.2, 2.6, wood);
  fr.box(-W + 0.1, 0, 0, 0.2, 2 * D, 2.6, wood);
  for (const s of [-1, 1]) fr.box(W - 0.1, s * (D * 0.6 + 2), 0, 0.2, D * 0.8 - 4, 2.6, wood);
  // Two lime kilns: brick cones with a stoking mouth, and a mortar pit with slaked lime.
  for (const [ku, kv] of [[-W * 0.55, -D * 0.55], [-W * 0.3, -D * 0.6]] as const) {
    const [x, z] = fr.at(ku, kv);
    lathe(m, x, z, [[m2u(3.2), y0], [m2u(2.6), y0 + m2u(4.5)], [m2u(1.4), y0 + m2u(6.4)], [m2u(1.0), y0 + m2u(6.4)]], 10, brick);
    fr.box(ku, kv + 2.7, 0, 1.0, 0.5, 1.4, illuminated("#ff9a3c"));
  }
  fr.box(-W * 0.05, -D * 0.55, 0, 4.2, 3.0, 0.5, lime);
  // Stacks: brick, split timber, marble blocks from the Castra Nova, and an unbuilt atrium colonnade (drums and bases).
  for (let i = 0; i < 4; i++) for (let c = 0; c < 6; c++) fr.box(-W * 0.78 + i * 2.3, D * 0.55, c * 0.42, 2.0, 1.2, 0.4, brick);
  for (let i = 0; i < 3; i++) for (let c = 0; c < 5; c++) fr.box(W * 0.1 + i * 2.2, D * 0.62, c * 0.34, 4.6, 0.5, 0.32, wood);
  for (const [bu, bv, bw, bd, bh] of [[W * 0.45, -D * 0.55, 3.0, 1.5, 1.2], [W * 0.62, -D * 0.4, 2.2, 1.4, 1.0], [W * 0.3, -D * 0.3, 2.6, 1.3, 0.9]] as const) fr.box(bu, bv, 0, bw, bd, bh, marble);
  for (let i = 0; i < 7; i++) {
    const [x, z] = fr.at(-W * 0.2 + i * 3.1, 0);
    lathe(m, x, z, [[m2u(0.7), y0], [m2u(0.6), y0 + m2u(i < 4 ? 5.2 : 0.8)]], 8, i % 2 ? granite : marble);
    fr.box(-W * 0.2 + i * 3.1, 0, 0, 1.5, 1.5, 0.4, marble);
  }
  // Workshop sheds (stone-cutters, carpenters, smith) and a polyspaston crane on the east gate.
  for (const [su, sv, sw] of [[-W * 0.78, D * 0.1, 7.2], [W * 0.05, D * 0.06, 6.4], [W * 0.62, D * 0.62, 6.0]] as const) {
    fr.box(su, sv, 0, sw, 5.2, 2.8, wood);
    fr.box(su, sv, 2.8, sw + 0.8, 6.0, 0.35, roof);
  }
  const [cx, cz] = fr.at(W * 0.82, 0);
  m.box(cx, y0, cz, m2u(0.55), m2u(13), m2u(0.55), wood, f.yaw);
  m.box(cx - Math.cos(f.yaw) * m2u(4), y0 + m2u(12.4), cz - Math.sin(f.yaw) * m2u(4), m2u(11), m2u(0.4), m2u(0.4), wood, f.yaw);
  m.box(cx - Math.cos(f.yaw) * m2u(8), y0 + m2u(8), cz - Math.sin(f.yaw) * m2u(8), m2u(0.1), m2u(4.4), m2u(0.1), ancientPaint("bronze", S.bronze), f.yaw);
  return y0 + WORKS_TOP;
}

/** The Castra Nova of the Equites Singulares AD 320: foundations robbed to brick courses, spoil heaps, the line of the wall. */
export function drawCastraNovaRuin(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b);
  const tufa = ancientPaint("greyTuff", ROME_TUFF_LOOK.wall), brick = ancientPaint("latericium", ROME_BRICK_LOOK.brick);
  const earth = ancientPaint("cocciopesto", "#a8896a");
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw), W = f.halfU * M, D = f.halfV * M;
  retainingPlinth(m, map, outer, y0, tufa);
  fr.box(0, 0, 0, 2 * W * 0.96, 2 * D * 0.94, 0.12, earth);
  // The enclosure wall and the rows of barrack cells, cut to their first courses.
  for (const s of [-1, 1]) { fr.box(0, s * (D - 0.5), 0.12, 2 * W - 1, 1.0, 0.7, tufa); fr.box(s * (W - 0.5), 0, 0.12, 1.0, 2 * D - 1, 0.7, tufa); }
  for (const s of [-1, 1]) {
    for (let i = -6; i <= 6; i++) fr.box(i * (W / 6.4), s * D * 0.5, 0.12, 0.6, D * 0.5, 0.55, brick);
    fr.box(0, s * D * 0.25, 0.12, 2 * W * 0.9, 0.6, 0.5, brick);
  }
  fr.box(0, 0, 0.12, W * 0.5, D * 0.34, 0.9, tufa);
  // Spoil heaps and the tipped stacks of reused brick.
  for (const [hu, hv, r] of [[-W * 0.7, D * 0.1, 6], [W * 0.35, -D * 0.1, 5], [W * 0.7, D * 0.2, 4]] as const) {
    const [x, z] = fr.at(hu, hv);
    lathe(m, x, z, [[m2u(r), y0 + 0.1], [m2u(r * 0.5), y0 + m2u(1.1)], [0, y0 + m2u(1.5)]], 9, earth);
  }
  return y0 + CASTRA_NOVA_TOP;
}
