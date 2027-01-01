// Where Berlin's baked map draws the cars at two places that a bake once got wrong: beside their simulated line, but on the
// road, in their lane and clear of those that come towards them. Metres from the map's north-west corner.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { VEHICLE_SIZES, type Point2 } from "../../../shared/layout/index.ts";
import { cityCarRoutes } from "./city-car-routes.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { pointInRing } from "./city-map-plane.ts";
import { decodeSurveyIndex, decodeSurveyTile, type CitySurveyIndexFile, type CitySurveyTile, type CitySurveyTileFile } from "./city-map-survey.ts";
import { shiftIn } from "./city-survey-shift.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import { emergencyRoutes } from "./emergency-routes.ts";

const home = new URL("../../../../../../registry/cities/berlin/", import.meta.url), json = <T>(file: string): T => JSON.parse(readFileSync(new URL(file, home), "utf8")) as T;
const index = decodeSurveyIndex(json<CitySurveyIndexFile>("street.json")), tiles = new Map<string, CitySurveyTile>();
const tileAt = ([x, z]: Point2): CitySurveyTile => {
  const column = Math.floor((x - index.origin[0]) / index.tileSize), row = Math.floor((z - index.origin[1]) / index.tileSize), name = `${column}_${row}`;
  const tile = tiles.get(name) ?? decodeSurveyTile(json<CitySurveyTileFile>(`street/${name}.json`), index, column, row);
  tiles.set(name, tile);
  return tile;
};
/** What lies on top at a point: the last area of the file. */
const ground = (p: Point2): string | undefined => tileAt(p).areas.findLast(({ rings: [outer, ...holes] }) => pointInRing(p, outer!) && !holes.some((hole) => pointInRing(p, hole)))?.use;
const patrols = emergencyRoutes(cityMap("berlin"), undefined, RESIDENT_SCALE).map(({ curve }) => curve.points);
const cars = cityCarRoutes("berlin", json<BakedCityTrafficFile>("traffic.json")).map(({ points }) => points);

interface Drawn { route: number; at: Point2; along: Point2; aside: number }
/** The places, half a metre apart, of all vehicles that pass within `reach` metres of a spot. */
function drawnNear(lines: readonly ArrayLike<number>[], [sx, sz]: Point2, reach: number): Drawn[] {
  return lines.flatMap((points, route) => Array.from({ length: points.length / 2 - 1 }, (_, i) => {
    const [ax, az, bx, bz] = [0, 1, 2, 3].map((k) => points[2 * i + k]!) as [number, number, number, number], far = Math.hypot(bx - ax, bz - az) * CITY_UNIT, steps = Math.ceil(far * 2);
    return Array.from({ length: far > .001 ? steps : 0 }, (_, k): Drawn[] => {
      const x = ax + (bx - ax) * k / steps, z = az + (bz - az) * k / steps, step: [number, number] = [0, 0];
      if (Math.hypot(x - sx, z - sz) * CITY_UNIT > reach) return [];
      const { corner, size, roadShift } = tileAt([x, z]);
      if (roadShift) shiftIn(roadShift, (x - corner[0]) / size, (z - corner[1]) / size, step);
      return [{ route, at: [x + step[0] / CITY_UNIT, z + step[1] / CITY_UNIT], along: [(bx - ax) * CITY_UNIT / far, (bz - az) * CITY_UNIT / far], aside: Math.hypot(...step) }];
    }).flat();
  }).flat());
}
const { width } = VEHICLE_SIZES.sedan;

describe("Berlin draws its cars", () => {
  test("in their lane and on the road at Schinkelplatz, emergency cars too", () => {
    for (const lines of [cars, patrols]) {
      const drawn = drawnNear(lines, [-1.963, 51.115], 20), half = VEHICLE_SIZES.van.width / 2 / CITY_UNIT;
      expect(drawn.length).toBeGreaterThan(20);
      expect(Math.max(...drawn.map(({ aside }) => aside))).toBeLessThan(1);
      const sides = drawn.flatMap(({ at: [x, z], along: [dx, dz] }) => [-half, 0, half].map((v): Point2 => [x - dz * v, z + dx * v]));
      expect([...new Set(sides.map(ground))]).toEqual(["road"]);
    }
  });
  test("clear of the cars that come towards them in Reinhardtstraße", () => {
    const drawn = drawnNear(cars, [-476.156, -197.342], 40);
    // A route against itself is no meeting: one of them has a kink here and turns back for a metre.
    const gaps = drawn.flatMap(({ route, at: [x, z], along: [dx, dz] }) => drawn.flatMap((other) => {
      const px = (other.at[0] - x) * CITY_UNIT, pz = (other.at[1] - z) * CITY_UNIT;
      return route !== other.route && dx * other.along[0] + dz * other.along[1] < -.95 && Math.abs(px * dx + pz * dz) < 1 ? [Math.abs(px * dz - pz * dx)] : [];
    }));
    expect(gaps.length).toBeGreaterThan(50);
    expect(Math.min(...gaps)).toBeGreaterThan(width);
  });
});
