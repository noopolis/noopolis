// Local metre coordinates for monuments positioned in scene units.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

export function ancientFrame(m: CitySolids, centre: Point2, base: number, yaw: number) {
  const c = Math.cos(yaw) / M, s = Math.sin(yaw) / M;
  const at = (u: number, v: number): Point2 => [centre[0] + c * u - s * v, centre[1] + s * u + c * v];
  function box(u: number, v: number, h: number, length: number, width: number, height: number, color: Material) {
    const [x, z] = at(u, v);
    m.box(x, base + h / M, z, length / M, height / M, width / M, color, yaw);
  }
  return { m, at, box, base, yaw };
}
