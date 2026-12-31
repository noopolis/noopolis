// The roofs of Rome in the Detailed look. A house the map gives no pitch (a court inside, or mapped flat) gets a low tiled
// roof on its walls: hipped over a closed block, and round a court two slopes, the larger one falling into the court.
// About one in ten stays a terrace. Every tiled slope of a tile then carries the way it lies in its colour, so its rows
// of tiles stand still whatever the camera does (shared/three/rome-roof-chunks.ts draws them). Other looks draw as before.
import { readRoofInk, RoofCover, roofInk, FINISH_OFFSET } from "../../../shared/three/index.ts";
import { ancientFinishId, type Point2 } from "../../../shared/layout/index.ts";
import { hashOf, rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { renderLook } from "../../../core/index.ts";

/** Rise over run of a Roman tile roof, about 21 degrees, and the most a roof rises over its walls, in units. */
export const ROMAN_PITCH = .38, MOST_RISE = 1.35;
const RIDGE = rgb("#9c6650"), CAP = .08;
/** A house lower than this lets its roof fall mostly into the court. */
const LOW_HOUSE = 4;

/** Whether a tile of this city is drawn now as Rome in the Detailed look. */
export const detailedRome = (city: string | undefined): boolean => city === "rome" && renderLook() === "detailed";

export interface RoofedShell { readonly building: MapBuilding; readonly top: number; readonly floor: number; readonly seed: number; readonly roof: Rgb }

/** Whether a house without a pitched roof on the map keeps a flat terrace. */
export const keepsTerrace = (seed: number): boolean => hashOf(seed + 71) % 10 === 0;

const mix = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const apart = (a: Point2, b: Point2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The slopes and ridges of the roof on a flat-topped house of four corners, with or without a court of four; none otherwise. */
export function romanRoof({ building, top, floor, seed }: RoofedShell): { slopes: Point3[][]; ridges: [Point3, Point3][] } | undefined {
  const [outer, court, ...more] = building.rings;
  if (outer?.length !== 4 || more.length || (court && court.length !== 4) || keepsTerrace(seed)) return undefined;
  const up = (p: Point2, y: number): Point3 => [p[0], y, p[1]];
  if (court) {
    const inner = outer.map((p) => court.reduce((best, q) => apart(p, q) < apart(p, best) ? q : best));
    if (new Set(inner).size < 4) return undefined;
    const wing = Math.min(...outer.map((p, i) => apart(p, inner[i]!))) / Math.SQRT2;
    const share = top - floor < LOW_HOUSE ? .38 : .5, y = top + Math.min(MOST_RISE, ROMAN_PITCH * wing / 2);
    const ridge = outer.map((p, i) => up(mix(p, inner[i]!, share), y)), slopes: Point3[][] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      slopes.push([up(outer[i]!, top), up(outer[j]!, top), ridge[j]!, ridge[i]!], [ridge[i]!, ridge[j]!, up(inner[j]!, top), up(inner[i]!, top)]);
    }
    return { slopes, ridges: ridge.map((p, i) => [p, ridge[(i + 1) % 4]!]) };
  }
  // The long sides are 0 to 1 and 2 to 3.
  const [a, b, c, d] = apart(outer[0]!, outer[1]!) >= apart(outer[1]!, outer[2]!) ? outer as [Point2, Point2, Point2, Point2] : [outer[1]!, outer[2]!, outer[3]!, outer[0]!];
  const half = Math.min(apart(b, c), apart(d, a)) / 2, long = Math.min(apart(a, b), apart(c, d));
  if (half < .4) return undefined;
  const hip = Math.min(.5, half / long), y = top + Math.min(MOST_RISE, ROMAN_PITCH * half), left = mix(a, d, .5), right = mix(b, c, .5);
  const r0 = up(mix(left, right, hip), y), r1 = up(mix(left, right, 1 - hip), y), [A, B, C, D] = [up(a, top), up(b, top), up(c, top), up(d, top)];
  return { slopes: [[A, B, r1, r0], [C, D, r0, r1], [B, C, r1], [D, A, r0]], ridges: hip < .5 ? [[r0, r1]] : [] };
}

/** Lays a tiled roof on a flat-topped house. False leaves the flat top to be drawn. */
export function drawRomanRoof(sink: BackdropSink, shell: RoofedShell): boolean {
  const made = romanRoof(shell);
  if (!made) return false;
  for (const [a, b, c, d] of made.slopes) {
    sink.triangle(a!, b!, c!, shell.roof);
    if (d) sink.triangle(a!, c!, d, shell.roof);
  }
  // A row of cover tiles along every ridge.
  for (const [a, b] of made.ridges) {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / length * CAP, nz = (b[0] - a[0]) / length * CAP;
    for (const side of [-1, 1]) sink.quad([a[0], a[1] + .05, a[2]], [b[0], b[1] + .05, b[2]], [b[0] + nx * side, b[1] - .02, b[2] + nz * side], [a[0] + nx * side, a[1] - .02, a[2] + nz * side], RIDGE);
  }
  return true;
}

const TILED = 2 * (FINISH_OFFSET + ancientFinishId.terracotta);
/** Six-float triangles whose tiled slopes carry how they lie: burnt clay by its colour or its finish, and pitched like a roof. */
export function laySlopes(vertices: Float32Array): Float32Array {
  for (let i = 0; i + 17 < vertices.length; i += 18) {
    const v = (k: number): number => vertices[i + k]!, tagged = v(3) >= TILED && v(3) <= TILED + 1, red = tagged ? v(3) - TILED : v(3), green = v(4), blue = v(5);
    if (red > 1 || blue < 0 || green < 0 || readRoofInk([red, green, blue])[1]) continue;
    if (!tagged && (red < green * 1.12 || red < blue * 1.25)) continue;
    const ax = v(6) - v(0), ay = v(7) - v(1), az = v(8) - v(2), bx = v(12) - v(0), by = v(13) - v(1), bz = v(14) - v(2);
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, flat = Math.hypot(nx, nz) / Math.abs(ny || 1e-9);
    if (flat < .1 || flat > 1.1) continue;
    const lay = { cover: RoofCover.tegula, gx: -nx / ny, gz: -nz / ny };
    for (let k = 0; k < 18; k += 6) {
      const [r, g, b] = roofInk([vertices[i + k + 3]! - (tagged ? TILED : 0), vertices[i + k + 4]!, vertices[i + k + 5]!], lay);
      vertices[i + k + 3] = r; vertices[i + k + 4] = g; vertices[i + k + 5] = b;
    }
  }
  return vertices;
}
