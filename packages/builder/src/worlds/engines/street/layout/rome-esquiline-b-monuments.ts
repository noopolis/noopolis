// AD 320 Esquiline Part B (Esquiline plateau and Sessorium, Regiones III and V) bespoke landmark exteriors: the domed
// decagon of the Horti Liciniani and the two gates of the Aurelian Wall on the plateau. Pure CitySolids.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { ancientColumn } from "./ancient-orders.ts";
import {
  band, edgesOf, landmarkBaseY, lathe, opening, pilaster, prism, pyramid, retainingPlinth, ridgeRoof, type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { archThrough, arcAt, blocksOn, m, rad, romePaints, stepsAt } from "./rome-esquiline-b-kit.ts";
import { ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const MINERVA_MEDICA_TOP = m(33.5);
export const PORTA_PRAENESTINA_TOP = m(25);

/** Raised brick ribs over a dome profile (metres: radius, height above y0), one at each phase step. */
function domeRibs(s: CitySolids, f: LandmarkFrame, y0: number, profile: readonly (readonly [number, number])[], count: number, wide: number, color: Material): void {
  for (let i = 0; i < count; i++) {
    const a = f.yaw + (i * 2 * Math.PI) / count, c = Math.cos(a), n = Math.sin(a);
    const p = (r: number, side: number, h: number): Point3 => [f.cx + m(r * c - side * wide * n), y0 + m(h), f.cz + m(r * n + side * wide * c)];
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, h0] = profile[k]!, [r1, h1] = profile[k + 1]!, lift = 0.22;
      s.face([p(r0 + lift, -0.5, h0), p(r0 + lift, 0.5, h0), p(r1 + lift, 0.5, h1 + lift), p(r1 + lift, -0.5, h1 + lift)], color, 0.98);
    }
  }
}

/** The hall of the Horti Liciniani (c. AD 300-320, "Minerva Medica"): a brick decagon with a drum of ten great windows
 *  under a ribbed dome 32 m high, apses on its sides, two exedrae on the long axis and a porch to the south-east. */
export function drawMinervaMedica(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), { dark } = p;
  retainingPlinth(s, map, outer, y0, p.brick);
  // The whole plan up to the springing of the apses, then the decagon alone up to the dome.
  prism(s, outer, y0, y0 + m(8.6), p.brick, p.coccio);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(8.1), m(0.5), 0.1, p.trav);
    if (e.length > m(2.9) && e.length < m(3.2)) opening(s, e, { at: e.length / 2, y: y0 + m(3.2), width: m(1.5), height: m(3.4), head: "round", glass: illuminated(dark, true), frame: p.trav, arcSteps: 4 });
  }
  const drum = Array.from({ length: 10 }, (_, i): Point2 => f.at(m(13.9 * Math.cos(rad(36 * i))), m(13.9 * Math.sin(rad(36 * i)))));
  prism(s, drum, y0 + m(8.6), y0 + m(22), p.brick, p.coccio);
  edgesOf(drum).forEach((e) => {
    opening(s, e, { at: e.length / 2, y: y0 + m(12.6), width: m(4.4), height: m(7.4), head: "round", glass: illuminated(dark, true), frame: p.trav, arcSteps: 6 });
    // The mullions of the glazed window, and the angle buttress beside it.
    for (const at of [-0.75, 0.75]) pilaster(s, e, e.length / 2 + m(at), y0 + m(12.6), m(5.6), m(0.18), 0.05, p.trav);
    pilaster(s, e, m(0.75), y0 + m(8.6), m(13.4), m(1.5), 0.28, p.brick);
    pilaster(s, e, e.length - m(0.75), y0 + m(8.6), m(13.4), m(1.5), 0.28, p.brick);
    band(s, e, y0 + m(11.7), m(0.45), 0.2, p.trav);
    band(s, e, y0 + m(21.3), m(0.7), 0.34, p.trav);
  });
  // The dome: stepped rings over the haunch, then the shell with its ten brick ribs.
  lathe(s, f.cx, f.cz, [[m(13.4), y0 + m(22)], [m(13.4), y0 + m(23.4)], [m(12.6), y0 + m(23.4)], [m(12.6), y0 + m(24.6)], [m(11.9), y0 + m(24.6)]], 30, p.brick, f.yaw);
  const shell = [[11.9, 24.6], [10.6, 27.2], [8.2, 29.6], [5, 31.2], [2, 31.9]] as const;
  lathe(s, f.cx, f.cz, [...shell.map(([r, h]): [number, number] => [m(r), y0 + m(h)]), [0, y0 + m(32)]], 30, p.coccio, f.yaw);
  domeRibs(s, f, y0, shell, 10, 0.9, p.brick);
  lathe(s, f.cx, f.cz, [[m(2.1), y0 + m(31.9)], [m(2.1), y0 + m(32.4)], [0, y0 + m(33)]], 10, p.brick, f.yaw);
  // Half cones of tile over the exedrae and the apses, a gabled roof over the porch.
  for (const side of [0, 180]) {
    const u = side ? -1 : 1;
    pyramid(s, arcAt(f, u * 15.6, 0, 10.35, side - 90, side + 90, 12), y0 + m(8.6), y0 + m(11.6), p.roof, f.at(m(u * 13.9), 0));
  }
  for (const deg of [54, 126, 234, 270, 306]) {
    const c = Math.cos(rad(deg)), n = Math.sin(rad(deg));
    pyramid(s, arcAt(f, 13.3 * c, 13.3 * n, deg === 270 ? 3.75 : 3.45, deg - 85, deg + 85, 6), y0 + m(8.6), y0 + m(11), p.roof, f.at(m(13.35 * c), m(13.35 * n)));
  }
  const porch: Point2[] = [f.at(m(-4.6), m(13.1)), f.at(m(4.6), m(13.1)), f.at(m(4.6), m(17.1)), f.at(m(-4.6), m(17.1))];
  ridgeRoof(s, porch, y0 + m(8.6), m(1.9), p.roof, p.stucco);
  const front = edgesOf(outer).reduce((best, e) => (e.length > best.length ? e : best));
  opening(s, front, { at: front.length / 2, y: y0, width: m(3.6), height: m(6.4), head: "round", glass: illuminated(dark, true), frame: p.marble, arcSteps: 6 });
  stepsAt(s, map, y0, front, front.length / 2, 5.4, p.trav);
  for (const at of [1.2, 7.46]) pilaster(s, front, m(at), y0, m(7.4), m(0.8), 0.22, p.porphyry);
  band(s, front, y0 + m(7.4), m(0.7), 0.3, p.marble);
  // Two gods of the garden on pedestals beside the porch.
  for (const side of [-1, 1] as const) {
    blocksOn(s, f, y0)(side * 6.3, 16, -1.6, 1.9, 1.9, 1.6, p.trav);
    standingStatue(s, {
      at: f.at(m(side * 6.3), m(16)), y: y0, yaw: f.yaw + Math.PI / 2, heightM: 2.3, pose: side < 0 ? "draped" : "athlete", attribute: side < 0 ? "patera" : "none",
      body: p.marble, pedestalH: 1.4, pedestalStone: p.trav,
    });
  }
  return y0 + MINERVA_MEDICA_TOP;
}

/** Porta Praenestina (AD 52): the travertine double arch of the Aqua Claudia and Anio Novus over the Via Praenestina and
 *  the Via Labicana, aedicules in its piers and three inscribed attics, in AD 320 the gate of the Aurelian Wall. */
export function drawPortaPraenestina(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints();
  const trim = p.trav, rough = p.rough, block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, D = f.halfV * 2 * CITY_UNIT, half = 3.2, arches = [-7.1, 7.1] as const, spring = 10.6, top = 15;
  const piers = [[-U, arches[0] - half], [arches[0] + half, arches[1] - half], [arches[1] + half, U]] as const;
  for (const [u0, u1] of piers) {
    const mid = (u0 + u1) / 2, long = u1 - u0;
    block(mid, 0, -1.6, long, D, top + 1.6, rough);
    block(mid, 0, -1.6, long + 0.3, D + 0.4, 2.6, trim);
    // The aedicule of each pier: a small arched window between rusticated half columns under a gable.
    for (const v of [-1, 1] as const) {
      block(mid, v * (D / 2 + 0.06), 4.6, 1.7, 0.2, 4.4, ROME_TRAVERTINE_LOOK.dark);
      for (const e of [-1, 1] as const) {
        const [cx, cz] = f.at(m(mid + e * 1.5), m(v * (D / 2 + 0.35)));
        ancientColumn(s, cx, y0 + m(4.2), cz, m(0.42), m(5.6), "corinthian", rough, trim, f.yaw);
      }
      block(mid, v * (D / 2 + 0.4), 3.5, 4.4, 0.9, 0.7, trim);
      block(mid, v * (D / 2 + 0.4), 9.8, 4.4, 0.9, 0.9, trim);
      block(mid, v * (D / 2 + 0.4), 10.7, 3, 0.7, 0.5, trim);
    }
  }
  for (const at of arches) archThrough(s, f, y0, at, half, spring, top, D, rough, trim);
  // The three attics with the inscriptions of Claudius, Vespasian and Titus carry the two water channels.
  block(0, 0, top, 2 * U + 0.8, D + 1.2, 0.7, trim);
  for (const [h, high] of [[15.7, 3], [18.9, 2.5], [21.6, 2.4]] as const) {
    block(0, 0, h, 2 * U, D - 0.4, high, rough);
    block(0, 0, h + high, 2 * U + 0.5, D + 0.3, 0.24, trim);
    for (const v of [-1, 1] as const) for (const row of [0.3, 0.55, 0.8]) block(0, v * (D / 2 - 0.18), h + high * row - 0.18, 2 * U * 0.86, 0.06, 0.3, p.bronze);
  }
  return y0 + PORTA_PRAENESTINA_TOP;
}
