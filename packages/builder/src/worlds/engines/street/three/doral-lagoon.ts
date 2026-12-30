import type { Point2 } from "../../../shared/layout/index.ts";
import { Surface, surfaceOf } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { rgb, type GroundSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { Layer } from "./city-ground-layers.ts";

// Station in map units, half width in metres. The narrow point lies between
// the palm at (-113.3,25.6) and the lamp at (-111.1,26). Leave both in place.
const stations = [
  [-115.3, 47.6, 2.45], [-115.6, 45.6, 2.76], [-114.55, 39, 2.69],
  [-113.4, 33, 2.48], [-112.2, 26, 1.83], [-111.25, 20, 1.89],
  [-110.59, 15, 2.28], [-110.5, 12, 2.11], [-111.3, 5.4, 2.1],
] as const;
const blacktop = rgb("#47494c"), white = rgb("#dad7cc"), yellow = rgb("#d5a840");
export const bridgeYaw = Math.atan2(-13, 2.35);
export const bridgeCentre: Point2 = [-113.496, 33.5];

// Take the whole crossing out of the service road, including its approaches.
// The last cross section on either end shares the adjacent paving's tangent.
export function lagoonRoad(sink: GroundSink, line: readonly Point2[], half: number, y: number, light: Rgb): Point2[][] | undefined {
  const start = line.findIndex(([x, z]) => x === -115.3 && z === 47.6);
  if (start < 1 || line[start + 3]?.[0] !== -111.3 || line[start + 3]?.[1] !== 5.4 || !line[start + 4]) return;
  const road = stations.map(([x, z, width], i) => {
    const end = i === stations.length - 1;
    const a = i === 0 ? line[start - 1]! : end ? stations[i]! : stations[i - 1]!;
    const b = i === 0 ? stations[0] : end ? line[start + 4]! : stations[i + 1]!;
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return { x, z, heading, w: !i || end ? half * CITY_UNIT : width };
  });
  const point = (i: number, d: number, lift: number): Point3 => {
    const { x, z, heading } = road[i]!;
    return [x - d * Math.sin(heading) / CITY_UNIT, y + lift, z + d * Math.cos(heading) / CITY_UNIT];
  };
  for (let i = 1; i < road.length; i++) {
    const a = road[i - 1]!, b = road[i]!, angle = Math.atan2(b.z - a.z, b.x - a.x);
    const blend = i === 1 || i === road.length - 1;
    const steps = blend ? 12 : 1;
    const strip = (from: number, to: number, left: number, right: number, color: Rgb, paint = true) => {
      const lift = paint ? .004 : .001;
      const at = (u: number, v: number, t: number): Point3 => {
        const p = point(i - 1, u, lift), q = point(i, v, lift);
        return [p[0] + (q[0] - p[0]) * t, p[1], p[2] + (q[2] - p[2]) * t];
      };
      for (let j = 0; j < steps; j++) {
        const t = j / steps, k = (j + 1) / steps;
        const fade = blend ? Math.pow(i === 1 ? 1 - t : k, 3) : 0;
        const tone = (n: number) => color[n]! * (1 - fade) + light[n]! * fade;
        sink.quad(paint ? Layer.paint : Layer.main, at(from, left, t), at(from, left, k), at(to, right, k), at(to, right, t),
          [tone(0), tone(1), tone(2)], surfaceOf(paint ? Surface.paint : Surface.asphalt, angle));
      }
    };
    strip(-a.w, a.w, -b.w, b.w, blacktop, false);
    for (const side of [-1, 1]) {
      strip(side * (a.w - .23), side * (a.w - .12), side * (b.w - .23), side * (b.w - .12), white);
      strip(side * .055, side * .15, side * .055, side * .15, yellow);
    }
  }
  return [line.slice(0, start + 1), line.slice(start + 3)];
}
