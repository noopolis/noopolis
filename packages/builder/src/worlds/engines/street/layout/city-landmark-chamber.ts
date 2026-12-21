// What an assembly chamber holds: rows of seats fanned round the speaker's place, raked a little, cut by aisles,
// and an emblem hung flat on a wall (a coat of arms, a heraldic eagle). Shape only; each landmark gives its measures,
// its emblem's outline and its colours.
import { earClip, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface FanSeating {
  // The speaker's place the rows curve round, and the heading the seats face (atan2 of z over x).
  x: number;
  z: number;
  heading: number;
  // The first and last row's distance from that place, how many rows, and half the fan's opening angle.
  near: number;
  far: number;
  rows: number;
  spread: number;
  // A seat's width along its row, each row's rise over the one before, and how many aisles part the fan.
  seat: number;
  rise: number;
  aisles: number;
  chair: Material;
  desk: Material;
  // Where a seat may stand (inside the hall).
  keep?: (x: number, z: number) => boolean;
}

/** Draws the rows: per row a raked step, then per seat a chair with a low writing desk in front of it. Returns how
 * many seats it drew. */
export function fanSeating(m: CitySolids, fan: FanSeating, y = 0): number {
  const back = fan.heading + Math.PI, keep = fan.keep ?? (() => true);
  const aisles = Array.from({ length: fan.aisles }, (_, j) => (j + 1) / (fan.aisles + 1));
  let drawn = 0;
  for (let row = 0; row < fan.rows; row++) {
    const r = fan.near + (fan.far - fan.near) * row / Math.max(1, fan.rows - 1), floor = y + fan.rise * row;
    const count = Math.max(1, Math.floor(2 * fan.spread * r / fan.seat));
    for (let i = 0; i < count; i++) {
      const t = (i + .5) / count, a = back - fan.spread + 2 * fan.spread * t;
      // Aisles run along the radii at even fractions of the fan.
      if (aisles.some((f) => Math.abs(t - f) * 2 * fan.spread * r < fan.seat * .6)) continue;
      const cx = fan.x + r * Math.cos(a), cz = fan.z + r * Math.sin(a);
      if (!keep(cx, cz)) continue;
      const yaw = a + Math.PI / 2, depth = fan.seat * .9;
      if (row) m.box(cx, y, cz, fan.seat * 1.02, floor - y, depth * 1.6, fan.desk, yaw);
      const dx = fan.x + (r - depth * .55) * Math.cos(a), dz = fan.z + (r - depth * .55) * Math.sin(a);
      m.box(dx, floor, dz, fan.seat * .96, fan.seat * .55, depth * .32, fan.desk, yaw);
      m.box(cx, floor, cz, fan.seat * .72, fan.seat * .42, depth * .62, fan.chair, yaw);
      const bx = fan.x + (r + depth * .32) * Math.cos(a), bz = fan.z + (r + depth * .32) * Math.sin(a);
      m.box(bx, floor + fan.seat * .42, bz, fan.seat * .72, fan.seat * .55, depth * .14, fan.chair, yaw);
      drawn++;
    }
  }
  return drawn;
}

export interface WallEmblem {
  // Its outline across (-0.5 to 0.5) and up (0 to 1), counter-clockwise or not.
  outline: readonly Point2[];
  // The middle of its foot, the way its face looks (a unit plan vector), its width and height.
  x: number;
  y: number;
  z: number;
  normal: Point2;
  width: number;
  height: number;
  color: Material;
}

/** Hangs the emblem flat, both of its faces drawn, a hair off the wall. */
export function wallEmblem(m: CitySolids, emblem: WallEmblem): void {
  const [nx, nz] = emblem.normal, ux = -nz, uz = nx;
  const at = ([s, t]: Point2, off: number): Point3 =>
    [emblem.x + ux * s * emblem.width + nx * off, emblem.y + t * emblem.height, emblem.z + uz * s * emblem.width + nz * off];
  for (const tri of earClip(emblem.outline)) {
    m.face(tri.map((p) => at(p, .04)), emblem.color, .95);
    m.face([...tri].reverse().map((p) => at(p, .02)), emblem.color, .8);
  }
}
