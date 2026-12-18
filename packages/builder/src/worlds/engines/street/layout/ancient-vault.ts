import type { CitySolids } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ancientFrame } from "./ancient-temple.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

// The soffit runs all the way through. Both spandrels close against a common horizontal course.
export function barrelVault(m: CitySolids, centre: Point2, yaw: number, spring: number,
  width: number, depth: number, crown: number, stone: string, trim: string) {
  const { at } = ancientFrame(m, centre, spring, yaw);
  const point = (angle: number, side: number, height?: number): Point3 => {
    const [x, z] = at(Math.cos(angle) * width / 2, side * depth / 2);
    return [x, height ?? spring + Math.sin(angle) * width / (2 * M), z];
  };
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 12, b = (i + 1) * Math.PI / 12;
    m.face([point(a, -1), point(a, 1), point(b, 1), point(b, -1)], stone, .59 + .14 * Math.cos(a));
    for (const side of [-1, 1]) {
      m.face([point(a, side), point(b, side), point(b, side, crown), point(a, side, crown)],
        i % 2 ? trim : stone, side === 1 ? .96 : .8);
    }
  }
}
