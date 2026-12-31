// Shared pieces of the AD 320 Esquiline Part B exteriors: the paints, metre boxes in a landmark's own axes, arcs,
// vaulted passages, gabled halls with a half-round apse, and the marble trophies of the great fountain. Pure CitySolids.
import { ancientPaint, illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { band, edgesOf, opening, prism, pyramid, ridgeRoof, type Edge, type LandmarkFrame } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const m = (metres: number): number => metres / CITY_UNIT;
export const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Points of an arc in a frame's axes, from metres. */
export const arcAt = (f: LandmarkFrame, cu: number, cv: number, r: number, fromDeg: number, toDeg: number, steps: number): Point2[] =>
  Array.from({ length: steps + 1 }, (_, i): Point2 => {
    const a = rad(fromDeg + ((toDeg - fromDeg) * i) / steps);
    return f.at(m(cu + r * Math.cos(a)), m(cv + r * Math.sin(a)));
  });

/** A rectangle u0..u1 by v0..v1 in a frame's axes, from metres. */
export const rectAt = (f: LandmarkFrame, u0: number, u1: number, v0: number, v1: number): Point2[] =>
  [f.at(m(u0), m(v0)), f.at(m(u1), m(v0)), f.at(m(u1), m(v1)), f.at(m(u0), m(v1))];

export const romePaints = () => ({
  brick: ancientPaint("latericium", ROME_BRICK_LOOK.brick), roof: ancientPaint("terracotta", ROME_BRICK_LOOK.roof),
  trav: ancientPaint("limestone", ROME_BRICK_LOOK.trim), rough: ancientPaint("limestone", ROME_TRAVERTINE_LOOK.stone),
  marble: ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble), tufa: ancientPaint("greyTuff", ROME_TUFF_LOOK.wall),
  stucco: ancientPaint("plaster", ROME_STONES.stucco), red: ancientPaint("plaster", ROME_STONES.pompeianRed),
  // A shaft, a slab or a basin is one stone: the coloured marble finish is a wall of many stones.
  porphyry: ancientPaint("whiteMarble", ROME_STONES.porphyry), giallo: ancientPaint("whiteMarble", ROME_STONES.gialloAntico),
  granite: ancientPaint("limestone", ROME_STONES.greyGranite), pink: ancientPaint("limestone", ROME_STONES.pinkGranite),
  gilt: ancientPaint("bronze", ROME_STONES.giltBronze), bronze: ancientPaint("bronze", ROME_STONES.bronze),
  coccio: ancientPaint("cocciopesto", "#bc7f66"), floor: ancientPaint("tesserae", "#d9cfb8"), hedge: "#4f7340",
  water: ROME_BRICK_LOOK.water, dark: ROME_BRICK_LOOK.dark, wood: ancientPaint("timber", ROME_MARBLE_LOOK.timber),
});
export type RomePaints = ReturnType<typeof romePaints>;

export type Block = (u: number, v: number, h: number, long: number, wide: number, high: number, color: Material) => void;
/** Boxes in a frame's axes: centre (u, v), foot `h` over y0, all in metres. */
export const blocksOn = (s: CitySolids, f: LandmarkFrame, y0: number): Block => (u, v, h, long, wide, high, color) => {
  const [x, z] = f.at(m(u), m(v));
  s.box(x, y0 + m(h), z, m(long), m(high), m(wide), color, f.yaw);
};

/** Travertine steps from a threshold at y0 down to the sloping ground outside it: the foot of the door at `door`, the way
 *  out along the unit normal `out`, `wideM` metres wide, as many as the ground asks for. Draws nothing where it already meets the threshold.
 *  `cheeks` closes their two ends, which a flight running on round a building does not show. */
export function stepsFrom(s: CitySolids, map: CityMap, y0: number, door: Point2, out: Point2, wideM: number, stone: Material, cheeks = true): void {
  if (!map.hasTerrain) return;
  const tread = 0.36, riser = 0.19, light = 0.86 + 0.08 * out[1];
  for (let i = 0; i < 60; i++) {
    const k = m((i + 0.5) * tread), x = door[0] + out[0] * k, z = door[1] + out[1] * k, low = (GROUND_Y + map.groundOffset(x, z) - y0) * CITY_UNIT, top = -riser * i;
    if (top - low < 0.04) return;
    const p = (along: -1 | 1, side: -1 | 1, h: number): Point3 => [x + (out[0] * along * m(tread) - out[1] * side * m(wideM)) / 2, y0 + m(h), z + (out[1] * along * m(tread) + out[0] * side * m(wideM)) / 2];
    s.face([p(-1, -1, top), p(1, -1, top), p(1, 1, top), p(-1, 1, top)], stone);
    s.face([p(1, -1, low - 0.4), p(1, 1, low - 0.4), p(1, 1, top), p(1, -1, top)], stone, light);
    if (cheeks) for (const side of [-1, 1] as const) s.face([p(-1, side, low - 0.4), p(1, side, low - 0.4), p(1, side, top), p(-1, side, top)], stone, 0.78);
  }
}

/** The same steps from the foot of a door at (u, v) of a frame, in metres, out along one of its axes. */
export function stepsDown(s: CitySolids, map: CityMap, f: LandmarkFrame, y0: number, u: number, v: number, out: "u+" | "u-" | "v+" | "v-", wideM: number, stone: Material): void {
  const sign = out[1] === "+" ? 1 : -1, axis = out[0] === "u" ? f.u : f.v;
  stepsFrom(s, map, y0, f.at(m(u), m(v)), [axis[0] * sign, axis[1] * sign], wideM, stone);
}

/** The steps before a door in the middle of a wall edge, or `at` along it. */
export function stepsAt(s: CitySolids, map: CityMap, y0: number, e: Edge, at: number, wideM: number, stone: Material, cheeks = true): void {
  stepsFrom(s, map, y0, [e.a[0] + e.u[0] * at, e.a[1] + e.u[1] * at], e.n, wideM, stone, cheeks);
}

/** A vaulted passage through a block, `at` metres along u: soffit and both faces, from its springing up to `topM`.
 *  `crossV` turns the passage to run along u, `at` metres along v. */
export function archThrough(
  s: CitySolids, f: LandmarkFrame, y0: number, at: number, halfM: number, springM: number, topM: number, depthM: number, stone: Material, trim: Material,
  o: { ring?: number; off?: number; crossV?: boolean } = {},
): void {
  const steps = 8, d = depthM / 2, off = o.off ?? 0;
  const p = (u: number, v: number, h: number): Point3 => {
    const [x, z] = o.crossV ? f.at(m(off + v), m(at + u)) : f.at(m(at + u), m(off + v));
    return [x, y0 + m(h), z];
  };
  for (let i = 0; i < steps; i++) {
    const a0 = Math.PI - (i * Math.PI) / steps, a1 = Math.PI - ((i + 1) * Math.PI) / steps;
    const u0 = halfM * Math.cos(a0), u1 = halfM * Math.cos(a1), h0 = springM + halfM * Math.sin(a0), h1 = springM + halfM * Math.sin(a1);
    s.face([p(u0, -d, h0), p(u1, -d, h1), p(u1, d, h1), p(u0, d, h0)], trim, 0.72);
    for (const v of [-d, d]) s.face([p(u0, v, h0), p(u1, v, h1), p(u1, v, topM), p(u0, v, topM)], stone, v < 0 ? 0.84 : 0.96);
    // The voussoir ring stands a little proud of the face.
    const k = 1 + (o.ring ?? 0.75) / halfM;
    for (const v of [-d - 0.08, d + 0.08]) {
      s.face([p(u0, v, h0), p(u1, v, h1), p(u1 * k, v, springM + (h1 - springM) * k), p(u0 * k, v, springM + (h0 - springM) * k)], trim, v < 0 ? 0.88 : 1);
    }
  }
}

/** A brick hall u0..u1 by v0..v1 under a tiled gable, with round-headed windows along its long walls and, when `apse`
 *  is set, a half-round apse of that radius past its low or high end along u. */
export function gabledHall(
  s: CitySolids, f: LandmarkFrame, y0: number, box: readonly [u0: number, u1: number, v0: number, v1: number], eaveM: number, riseM: number, p: RomePaints,
  o: { apse?: number; apseEnd?: -1 | 1; sillM?: number; windowM?: readonly [wide: number, high: number]; pitchM?: number; wall?: Material; lit?: boolean } = {},
): void {
  const [u0, u1, v0, v1] = box, ring = rectAt(f, u0, u1, v0, v1), wall = o.wall ?? p.brick, [ww, wh] = o.windowM ?? [1.6, 2.6], sill = o.sillM ?? eaveM - wh - 1.2, pitch = o.pitchM ?? 5;
  prism(s, ring, y0, y0 + m(eaveM), wall, p.roof);
  ridgeRoof(s, ring, y0 + m(eaveM), m(riseM), p.roof, wall);
  const wide = m(Math.min(u1 - u0, v1 - v0));
  for (const e of edgesOf(ring)) {
    band(s, e, y0 + m(eaveM - 0.5), m(0.5), 0.12, p.trav);
    if (e.length <= wide * 1.02) continue;
    const n = Math.max(1, Math.floor(e.length / m(pitch)));
    for (let i = 0; i < n; i++) opening(s, e, { at: ((i + 0.5) * e.length) / n, y: y0 + m(sill), width: m(ww), height: m(wh), head: "round", glass: illuminated(p.dark, !!o.lit), frame: p.trav, arcSteps: 4 });
  }
  if (!o.apse) return;
  const end = o.apseEnd ?? 1, cu = end > 0 ? u1 : u0, cv = (v0 + v1) / 2, mid = end > 0 ? 0 : 180, ringA = arcAt(f, cu, cv, o.apse, mid - 90, mid + 90, 10), top = y0 + m(eaveM - 0.8);
  prism(s, ringA, y0, top, wall, p.roof);
  pyramid(s, arcAt(f, cu, cv, o.apse + 0.3, mid - 90, mid + 90, 10), top, top + m(riseM * 0.85), p.roof, f.at(m(cu), m(cv)));
  edgesOf(ringA).forEach((e, i) => {
    if (e.length > m(o.apse!)) return;
    band(s, e, top - m(0.45), m(0.45), 0.1, p.trav);
    if (i % 3 === 1) opening(s, e, { at: e.length / 2, y: y0 + m(sill), width: Math.min(m(ww), e.length * 0.62), height: m(wh), head: "round", glass: illuminated(p.dark, !!o.lit), frame: p.trav, arcSteps: 4 });
  });
}

/** A marble trophy: cuirass, helmet, cloak and barbarian shields hung on a trunk, `highM` metres tall. */
export function marbleTrophy(block: Block, u: number, v: number, h: number, highM: number, stone: Material, shade: Material): void {
  const k = highM / 4.5;
  block(u, v, h, 2.6 * k, 1.2 * k, 0.5 * k, shade);
  block(u, v, h + 0.5 * k, 0.5 * k, 0.5 * k, 3.4 * k, shade);
  block(u, v, h + 1.7 * k, 1.1 * k, 0.8 * k, 1.5 * k, stone);
  block(u, v, h + 1.2 * k, 1.3 * k, 0.9 * k, 0.6 * k, shade);
  block(u, v, h + 3.5 * k, 0.6 * k, 0.6 * k, 0.6 * k, stone);
  block(u, v, h + 4.1 * k, 0.16 * k, 0.8 * k, 0.4 * k, shade);
  for (const side of [-1, 1]) {
    block(u + side * 1.1 * k, v + 0.25 * k, h + 1.4 * k, 0.8 * k, 0.25 * k, 1.7 * k, stone);
    block(u + side * 0.95 * k, v + 0.45 * k, h + 0.5 * k, 1 * k, 0.22 * k, 1.1 * k, shade);
    block(u + side * 1.45 * k, v, h + 2.6 * k, 0.14 * k, 0.14 * k, 1.6 * k, shade);
  }
}
