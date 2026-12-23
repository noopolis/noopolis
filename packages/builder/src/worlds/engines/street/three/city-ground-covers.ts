// Gardens, yards and squares on a hill, for a city whose streets lie close on it (terrain.streetStep). Each is cut out of
// the land its tile has drawn and lies a hand over that very surface, so bare earth never comes through it.
import type { WorkSteps } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { surfaceOf } from "../../../shared/three/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { GROUND_Y, coverY } from "../layout/city-map-levels.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { triangulate, type GroundSink, type Point3 } from "./city-backdrop-sink.ts";
import { Layer, type GroundPalette } from "./city-ground-layers.ts";
import { RoadCover, splitBy } from "./city-ground-walk-cut.ts";

// Land this far under the hill is the bed of a river: a square on the bank stays up.
const BED = 0.7;

/** Lays each cover on the land its tile has drawn, as far as that land reaches. */
export function* drawCoversOnLandInSteps(sink: GroundSink, covers: readonly MapCover[], palette: GroundPalette, map: CityMap): WorkSteps<void> {
  const filed = new RoadCover(), owner = new Map<object, number>(), pieces: Point3[][][] = covers.map(() => []);
  covers.forEach((cover, i) => {
    for (const corners of triangulate(cover.rings)) {
      const triangle = filed.add(...corners);
      if (triangle) owner.set(triangle, i);
    }
  });
  yield;
  sink.carve(Layer.land, (...corners) => {
    for (const triangle of filed.near(corners.map(([x, , z]): Point2 => [x, z]))) {
      const within = splitBy(corners, triangle, 1e-6)?.within;
      if (within) pieces[owner.get(triangle)!]!.push(within);
    }
    return null;
  });
  for (const [i, { kind }] of covers.entries()) {
    const look = palette.cover[kind], surface = surfaceOf(look.surface, Math.PI / 4), lift = coverY(kind) - GROUND_Y + terrainLayerLift(Layer.cover);
    const over = ([x, y, z]: Point3): Point3 => {
      const hill = GROUND_Y + map.groundOffset(x, z);
      return [x, (y < hill - BED ? hill : y) + lift, z];
    };
    for (const piece of pieces[i]!) {
      const raised = piece.map(over);
      for (let k = 1; k + 1 < raised.length; k++) sink.triangle(Layer.cover, raised[0]!, raised[k]!, raised[k + 1]!, look.color, surface);
    }
    if (i % 10 === 9) yield;
  }
}
