// A channel may be much narrower than a survey cell. Clip its footprint to each terrain triangle
// it crosses and interpolate the actual mesh height, including the blend at the city boundary.
import type { WorkSteps } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { Surface, terrainGroundFloats as stride } from "../../../shared/three/index.ts";
import { clipConvexPolygon } from "../layout/city-map-clip.ts";
import type { MapHorizon } from "../layout/city-map-data.ts";
import { HAZE, surveyWeight } from "./city-horizon-fade.ts";
import { triangulate, type Rgb } from "./city-backdrop-sink.ts";

export function* riverVertices(hz: MapHorizon, ground: Float32Array, color: Rgb): WorkSteps<number[]> {
  const out: number[] = [];
  if (!hz.river) return out;
  const { bounds: [x0, x1, z0, z1], cols, rows } = hz;
  const col = (x: number) => Math.floor((x - x0) * (cols - 1) / (x1 - x0));
  const row = (z: number) => Math.floor((z - z0) * (rows - 1) / (z1 - z0));
  const point = (i: number): Point2 => [ground[i]!, ground[i + 2]!];
  function drape(channel: Point2[], i: number): void {
    // The ground is wound up. Reverse it for the counter-clockwise clip in the x,z plane.
    const a = point(i), b = point(i + 2 * stride), c = point(i + stride);
    const piece = clipConvexPolygon(channel, [a, b, c]);
    if (piece.length < 3) return;
    const bx = b[0] - a[0], bz = b[1] - a[1], cx = c[0] - a[0], cz = c[1] - a[1];
    const det = bx * cz - bz * cx;
    const y = ground[i + 1]!, by = ground[i + 2 * stride + 1]! - y, cy = ground[i + stride + 1]! - y;
    const push = ([x, z]: Point2) => {
      const u = ((x - a[0]) * cz - (z - a[1]) * cx) / det;
      const v = ((z - a[1]) * bx - (x - a[0]) * bz) / det;
      const weight = surveyWeight(hz.bounds, x, z);
      const tint = (i: number) => HAZE[i]! + (color[i]! - HAZE[i]!) * weight;
      out.push(x, y + by * u + cy * v + .04 * weight, z, tint(0), tint(1), tint(2),
        weight < .2 ? Surface.grass : Surface.water, 0, 1, 0);
    };
    for (let k = 2; k < piece.length; k++) {
      push(piece[0]!); push(piece[k]!); push(piece[k - 1]!);
    }
  }
  let cells = 0;
  for (const triangle of triangulate([hz.river])) {
    const xs = triangle.map(([x]) => col(x)), zs = triangle.map(([, z]) => row(z));
    const endX = Math.min(cols - 2, Math.max(...xs)), endZ = Math.min(rows - 2, Math.max(...zs));
    for (let r = Math.max(0, Math.min(...zs)); r <= endZ; r++) {
      for (let c = Math.max(0, Math.min(...xs)); c <= endX; c++) {
        if (++cells % 512 === 0) yield;
        const i = (r * (cols - 1) + c) * 6 * stride;
        drape(triangle, i);
        drape(triangle, i + 3 * stride);
      }
    }
  }
  return out;
}
