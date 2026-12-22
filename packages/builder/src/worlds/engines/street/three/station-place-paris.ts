// Station frame, viaduct clearance and structural soffit for Paris Metro Line 6 Bir-Hakeim.
// Detailed-look surfaces render via the Cycles dual-GI baked GLB landmark.
import { renderLook } from "../../../core/index.ts";
import type { CityMap, MapBuilding, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { ringCentre } from "../layout/city-map-plane.ts";
import type { Point2 } from "../layout/street-path-types.ts";
import {
  BIR_HAKEIM_JOIN_LEN_M, birHakeimRailPoint, resolveBirHakeimTrackFrame, worldToBirHakeimLocal, type BirHakeimTrackFrame,
} from "../layout/paris-bir-hakeim-track.ts";
import { rgb, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";

const metres = (m: number): number => m / CITY_UNIT;
const DECK_UNDERSIDE = rgb("#4e4a44");

export type BirHakeimFrame = BirHakeimTrackFrame;

/** True when a Paris platform cover belongs to Bir-Hakeim elevated station (Detailed look only). */
export function isParisBirHakeimPlatform(map: CityMap, cover: MapCover): boolean {
  if (renderLook() !== "detailed") return false;
  const frame = resolveBirHakeimTrackFrame(map);
  return Boolean(frame && frame.covers.includes(cover));
}

/** True when a map point falls inside Bir-Hakeim's elevated canopy footprint (Detailed look only). */
export function insideParisBirHakeimCanopy(map: CityMap, x: number, z: number): boolean {
  if (map.city !== "paris" || renderLook() !== "detailed") return false;
  const f = resolveBirHakeimTrackFrame(map);
  if (!f) return false;
  const s = ((x - f.cx) * f.ux + (z - f.cz) * f.uz) * CITY_UNIT;
  const t = ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * CITY_UNIT;
  return Math.abs(s) <= f.halfLenM + 5.0 && Math.abs(t) <= f.outerHalfM + 4.5;
}

// The widest a crown may reach towards the middle of the tracks: clear of the trains, which end 2.82 m out.
const TREE_CLEAR_M = 3.4;

/** The crown width of a street tree beside Line 6, kept off the trains as the real ones are cut (Detailed look only). */
export function birHakeimCrownWidth(map: CityMap, tree: { x: number; z: number; height: number; width: number }): number {
  if (map.city !== "paris" || renderLook() !== "detailed") return tree.width;
  const f = resolveBirHakeimTrackFrame(map);
  if (!f) return tree.width;
  const [s, t] = worldToBirHakeimLocal(f, tree.x, tree.z);
  if (Math.abs(s) > f.halfLenM + 80 || Math.abs(t) > 20 || Math.abs(t) <= TREE_CLEAR_M) return tree.width;
  return Math.min(tree.width, 2 * (Math.abs(t) - TREE_CLEAR_M) / (tree.height * CITY_UNIT));
}

/** True when a mapped Paris building sits directly on the elevated Line 6 viaduct corridor past Bir-Hakeim's gable (Detailed look only). */
export function isParisBirHakeimViaductBlocker(map: CityMap, b: MapBuilding): boolean {
  if (map.city !== "paris" || renderLook() !== "detailed") return false;
  const f = resolveBirHakeimTrackFrame(map);
  if (!f) return false;
  const ring = b.rings[0];
  if (!ring || ring.length < 3) return false;
  const ctr = ringCentre(ring);
  const s = ((ctr[0] - f.cx) * f.ux + (ctr[1] - f.cz) * f.uz) * CITY_UNIT;
  const t = ((ctr[0] - f.cx) * f.vx + (ctr[1] - f.cz) * f.vz) * CITY_UNIT;
  return s > f.halfLenM - 2.0 && s < f.halfLenM + 26.0 && Math.abs(t) < 8.5;
}

function pt(f: BirHakeimFrame, sM: number, tM: number, hM: number): Point3 {
  const su = metres(sM), tu = metres(tM);
  return [f.cx + f.ux * su + f.vx * tu, f.platY + metres(hM), f.cz + f.uz * su + f.vz * tu];
}

interface BentRail {
  readonly line: { points: Point2[]; at: number[] };
  readonly segments: number[];
  readonly inner: (x: number, z: number, nx: number, nz: number) => boolean;
}
interface RailLine { readonly points: readonly Point2[]; readonly at: readonly number[] }

/**
 * A mapped Line 6 rail bent to meet the rails of the hall at both gables (Detailed look only), with the segments of
 * `segments` that lie outside the hall and the side the other rail runs on (`inner`, across a segment). Undefined for every other rail, which draws as mapped.
 */
export function birHakeimRailLine(map: CityMap, line: RailLine, segments: readonly number[]): BentRail | undefined {
  if (map.city !== "paris" || renderLook() !== "detailed") return undefined;
  const f = resolveBirHakeimTrackFrame(map);
  if (!f) return undefined;
  const local = line.points.map((p) => worldToBirHakeimLocal(f, p[0], p[1]));
  let axis: 1 | -1 | undefined;
  for (let i = 0; i + 1 < local.length && !axis; i++) {
    const [sa, ta] = local[i]!, [sb, tb] = local[i + 1]!;
    if (sa === sb || sa * sb > 0) continue;
    const t = ta + (tb - ta) * (sa / (sa - sb));
    if (Math.abs(t) < f.outerHalfM) axis = t > 0 ? 1 : -1;
  }
  if (!axis) return undefined;
  const reach = f.halfLenM + BIR_HAKEIM_JOIN_LEN_M, kept = new Set(segments);
  const points: Point2[] = [birHakeimRailPoint(f, line.points[0]!, axis)], at = [line.at[0]!], outside: number[] = [];
  for (let i = 0; i + 1 < local.length; i++) {
    const a = line.points[i]!, b = line.points[i + 1]!, sa = local[i]![0], sb = local[i + 1]![0];
    // Cut at both gables, and every 10 m along the joins so the bend is smooth.
    const cuts = [1];
    for (let s = f.halfLenM; s <= reach; s += 10) for (const cut of [s, -s]) {
      const u = (cut - sa) / (sb - sa);
      if (u > 1e-6 && u < 1 - 1e-6) cuts.push(u);
    }
    let from = 0;
    for (const u of cuts.sort((p, q) => p - q)) {
      const middle = sa + (sb - sa) * (from + u) / 2;
      if (kept.has(i) && Math.abs(middle) > f.halfLenM) outside.push(points.length - 1);
      points.push(birHakeimRailPoint(f, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], axis));
      at.push(line.at[i]! + (line.at[i + 1]! - line.at[i]!) * u);
      from = u;
    }
  }
  const across = axis;
  const inner = (x: number, z: number, nx: number, nz: number): boolean =>
    Math.abs(worldToBirHakeimLocal(f, x, z)[0]) <= reach + 10 && (nx * f.vx + nz * f.vz) * across < 0;
  return { line: { points, at }, segments: outside, inner };
}

// The soffit stays between the two stairwells, which reach below it.
const SOFFIT_HALF_M = 5.6;

/** Draws only the submerged structural viaduct soffit so the Cycles-baked GLB owns all visible Bir-Hakeim surfaces. */
export function drawParisBirHakeimStation(sink: BackdropSink, map: CityMap, cover: MapCover): void {
  const f = resolveBirHakeimTrackFrame(map);
  if (!f || f.covers.indexOf(cover) !== 0) return;
  const s0 = -f.halfLenM, s1 = f.halfLenM, tw = SOFFIT_HALF_M;
  sink.quad(pt(f, s0, -tw, -1.28), pt(f, s1, -tw, -1.28), pt(f, s1, tw, -1.28), pt(f, s0, tw, -1.28), DECK_UNDERSIDE, 0.72);
}

/** Exports resolved Bir-Hakeim frame for verification tests, GLB placement and matched-camera proofs. */
export function parisBirHakeimFrameForTest(map: CityMap): BirHakeimFrame | null {
  return resolveBirHakeimTrackFrame(map);
}
