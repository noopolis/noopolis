import type { CitySolids } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ancientFrame } from "./ancient-frame.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

// The soffit runs all the way through. Both spandrels close cleanly in uniform stone without vertical striping.
export function barrelVault(m: CitySolids, centre: Point2, yaw: number, spring: number,
  width: number, depth: number, crown: number, stone: string, soffitStone = stone) {
  const { at } = ancientFrame(m, centre, spring, yaw);
  const point = (angle: number, side: number, height?: number): Point3 => {
    const [x, z] = at(Math.cos(angle) * width / 2, side * depth / 2);
    return [x, height ?? spring + Math.sin(angle) * width / (2 * M), z];
  };
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 12, b = (i + 1) * Math.PI / 12;
    m.face([point(a, -1), point(a, 1), point(b, 1), point(b, -1)], soffitStone, .59 + .14 * Math.cos(a));
    m.face([point(a, 1), point(b, 1), point(b, 1, crown), point(a, 1, crown)], stone, .96);
    m.face([point(b, -1), point(a, -1), point(a, -1, crown), point(b, -1, crown)], stone, .8);
  }
}
