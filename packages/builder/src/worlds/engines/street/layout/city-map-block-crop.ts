// Reusable scene-bounds and block-corridor crop polygons for real-city maps: wraps a focal block, a destination
// block, and the street corridor connecting them into a simple counter-clockwise ring that `cropCityMap` and
// `mapArea: { polygon, crop: true }` consume directly. Pure geometry, city-agnostic.
import { CITY_UNIT, type MapArea } from "@noopolis/model";
import { orientRing } from "./city-map-clip.ts";
import type { City } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

const METRES_PER_DEG_LAT = 111_320;
const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

export interface CorridorCropOptions {
  /** Half-extent (in scene units) of the block around the start of the spine. */
  readonly startPad: number;
  /** Half-extent (in scene units) of the block around the end of the spine. */
  readonly endPad: number;
  /** Half-width (in scene units) of the connecting street corridor between the start and end blocks. */
  readonly corridorHalfWidth: number;
}

interface Segment {
  readonly ux: number;
  readonly uz: number;
  readonly nx: number;
  readonly nz: number;
}

function segmentFrame(a: Point2, b: Point2): Segment {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  return { ux: dx / len, uz: dz / len, nx: -dz / len, nz: dx / len };
}

/** Builds a simple counter-clockwise polygon covering a start block, connecting polyline corridor, and end block. */
export function corridorCropRing(spine: readonly Point2[], options: CorridorCropOptions): Point2[] {
  if (spine.length < 2) throw Error("corridorCropRing requires at least two spine points.");
  const { startPad, endPad, corridorHalfWidth } = options;
  const halfW = Math.min(corridorHalfWidth, startPad, endPad);
  const first = segmentFrame(spine[0]!, spine[1]!);
  const last = segmentFrame(spine[spine.length - 2]!, spine[spine.length - 1]!);
  const left: Point2[] = [];
  const right: Point2[] = [];

  const a0 = spine[0]!;
  left.push([a0[0] - first.ux * startPad + first.nx * startPad, a0[1] - first.uz * startPad + first.nz * startPad]);
  left.push([a0[0] + first.ux * startPad + first.nx * startPad, a0[1] + first.uz * startPad + first.nz * startPad]);
  left.push([a0[0] + first.ux * startPad + first.nx * halfW, a0[1] + first.uz * startPad + first.nz * halfW]);
  right.push([a0[0] - first.ux * startPad - first.nx * startPad, a0[1] - first.uz * startPad - first.nz * startPad]);
  right.push([a0[0] + first.ux * startPad - first.nx * startPad, a0[1] + first.uz * startPad - first.nz * startPad]);
  right.push([a0[0] + first.ux * startPad - first.nx * halfW, a0[1] + first.uz * startPad - first.nz * halfW]);

  for (let i = 1; i < spine.length - 1; i++) {
    const prev = segmentFrame(spine[i - 1]!, spine[i]!), next = segmentFrame(spine[i]!, spine[i + 1]!);
    const bx = prev.nx + next.nx, bz = prev.nz + next.nz, bl = Math.hypot(bx, bz) || 1;
    const mx = bx / bl, mz = bz / bl;
    const miter = halfW / Math.max(0.4, mx * prev.nx + mz * prev.nz);
    const p = spine[i]!;
    left.push([p[0] + mx * miter, p[1] + mz * miter]);
    right.push([p[0] - mx * miter, p[1] - mz * miter]);
  }

  const a1 = spine[spine.length - 1]!;
  left.push([a1[0] - last.ux * endPad + last.nx * halfW, a1[1] - last.uz * endPad + last.nz * halfW]);
  left.push([a1[0] - last.ux * endPad + last.nx * endPad, a1[1] - last.uz * endPad + last.nz * endPad]);
  left.push([a1[0] + last.ux * endPad + last.nx * endPad, a1[1] + last.uz * endPad + last.nz * endPad]);
  right.push([a1[0] - last.ux * endPad - last.nx * halfW, a1[1] - last.uz * endPad - last.nz * halfW]);
  right.push([a1[0] - last.ux * endPad - last.nx * endPad, a1[1] - last.uz * endPad - last.nz * endPad]);
  right.push([a1[0] + last.ux * endPad - last.nx * endPad, a1[1] + last.uz * endPad - last.nz * endPad]);

  return orientRing([...left, ...right.reverse()], true);
}

/** Converts a scene-unit crop ring back into WGS84 [lat, lon] pairs for a city's local projection. */
export function ringToLatLon(city: City, ring: readonly Point2[]): [number, number][] {
  const [lat0, lon0] = city.definition.map.origin;
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  return ring.map(([x, z]): [number, number] => [
    round6(lat0 - (z * CITY_UNIT) / METRES_PER_DEG_LAT),
    round6(lon0 + (x * CITY_UNIT) / (METRES_PER_DEG_LAT * cosLat)),
  ]);
}

/** Builds a cropping `MapArea` covering a start block, connecting corridor, and end block for `city`. */
export function blockCropArea(city: City, spine: readonly Point2[], options: CorridorCropOptions): MapArea {
  return { polygon: ringToLatLon(city, corridorCropRing(spine, options)), crop: true };
}
