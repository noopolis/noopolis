// Chimneys on a surveyed roof: the 3D city model leaves them out, so each large pitched slope of an older house carries
// a brick stack near its ridge, where the flues of the flats below come up together.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { planeAt, roofHeight, shoelace, type RoofModel } from "../layout/city-map-roof-model.ts";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { hashOf, rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { box, CHIMNEYS_UNTIL } from "./city-canal-gables.ts";
import { PITCHED } from "./city-roof-covers.ts";

const BRICK: readonly Rgb[] = ["#6d4537", "#7b5344", "#8a7a6c", "#5f4238"].map(rgb), CAP = rgb("#8d8a84");
// Half a stack's width and depth, how far it stands over the roof and how thick its cap is (units).
const HALF: Point2 = [0.13, 0.24], RISE = 0.45, CAP_HIGH = 0.05;
// A slope smaller than this (square units) carries none; two stacks stand at least APART; a house has at
// most MOST, and one lower than LOWEST is a shed.
const LEAST = 5, APART = 3, MOST = 5, LOWEST = 2;

/** Where a building's chimneys stand: just under the ridge of its large pitched slopes, along the ridge's run. */
export function chimneysOf(building: MapBuilding, model: RoofModel): { at: Point2; along: Point2 }[] {
  if ((building.use !== "house" && building.use !== "shop") || building.year >= CHIMNEYS_UNTIL) return [];
  const out: { at: Point2; along: Point2 }[] = [];
  for (const { planes, region, paint } of model.pieces) {
    const plane = planes[0]!, slope = Math.hypot(plane.gx, plane.gz);
    if (!paint || !region || planes.length > 1 || slope < PITCHED || slope > 2 || Math.abs(shoelace(region)) < LEAST) continue;
    const along: Point2 = [-plane.gz / slope, plane.gx / slope], up: Point2 = [plane.gx / slope, plane.gz / slope];
    const high = Math.max(...region.map((p) => planeAt(plane, p[0], p[1]))), top = region.filter((p) => high - planeAt(plane, p[0], p[1]) < 0.4);
    const runs = top.map((p) => p[0] * along[0] + p[1] * along[1]), share = 0.25 + hashOf(building.index * 31 + out.length) % 50 / 100;
    const run = Math.min(...runs) + (Math.max(...runs) - Math.min(...runs)) * share, crest = Math.max(...top.map((p) => p[0] * up[0] + p[1] * up[1])) - 0.3;
    const at: Point2 = [along[0] * run + up[0] * crest, along[1] * run + up[1] * crest];
    const free = planeAt(plane, ...at) > LOWEST && [at, ...cornersOf(at, along, 1.4)].every((p) => inFootprint(p, building.rings) && Math.abs(roofHeight(model, p[0], p[1]) - planeAt(plane, at[0], at[1])) < 0.8);
    if (free && out.every((o) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) > APART)) out.push({ at, along });
    if (out.length === MOST) break;
  }
  return out;
}

const cornersOf = ([x, z]: Point2, [ax, az]: Point2, grow: number): Point2[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Point2 =>
  [x + ax * HALF[1] * grow * i! - az * HALF[0] * grow * j!, z + az * HALF[1] * grow * i! + ax * HALF[0] * grow * j!]);

/** Draws a building's chimneys, each from under the roof up to its cap. */
export function drawChimneys(sink: BackdropSink, building: MapBuilding, model: RoofModel): void {
  for (const { at, along } of chimneysOf(building, model)) {
    const foot = Math.min(...cornersOf(at, along, 1).map((p) => roofHeight(model, p[0], p[1]))) - 0.05, high = roofHeight(model, at[0], at[1]) + RISE;
    const from = (y: number, grow: number): Point3[] => cornersOf(at, along, grow).map(([x, z]) => [x, GROUND_Y + y, z]);
    box(sink, from(foot, 1), high - foot, BRICK[hashOf(building.index * 17) % BRICK.length]!);
    box(sink, from(high, 1.12), CAP_HIGH, CAP);
  }
}
