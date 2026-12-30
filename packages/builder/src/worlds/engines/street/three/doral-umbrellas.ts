// Octagonal pool shades. Radii, drops and the sliding collar are measured in metres.
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { rgb, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";

export const POOL_SHADES = [
  [-139.8, -0.8], [-133.2, -1.6], [-152.2, 9.1], [-148, 7.9], [-148.6, 3.9], [-137, -3.4], [-144.8, 5.3],
] as const;
const wood = rgb("#91603c"), brass = rgb("#ad8648"), canvas = rgb("#fff6e3"), lining = rgb("#e9d8b8"), binding = rgb("#285d60");
const unit = 1 / CITY_UNIT;

export function poolShade(sink: BackdropSink, x: number, z: number): void {
  const base = GROUND_Y + 0.047;
  const at = (turn: number, r: number, h: number): Point3 =>
    [x + Math.cos(turn) * r * unit, base + h * unit, z + Math.sin(turn) * r * unit];
  const lower = ([a, b, c]: Point3, drop: number): Point3 => [a, b - drop * unit, c];
  const peak = at(0, 0, 2.92), hub = lower(peak, .044), collar = at(0, 0, 2.12);
  block(sink, x, base, z, .56 * unit, .08 * unit, .56 * unit, rgb("#bba990"));
  beam(sink, at(0, 0, .08), peak, .068 * unit, wood);
  beam(sink, lower(collar, .055), collar, .115 * unit, brass);
  beam(sink, peak, at(0, 0, 3.015), .10 * unit, brass);
  // A low point in each panel gives the fabric a little slack between the ribs.
  for (let i = 0; i < 16; i++) {
    const turn = i * Math.PI / 8;
    const edge = (j: number) => at(j * Math.PI / 8, j % 2 ? 1.31 : 1.45, j % 2 ? 2.29 : 2.34);
    const a = edge(i), b = edge(i + 1), underA = lower(a, .032), underB = lower(b, .032);
    const light = .89 + .09 * Math.cos(turn - .7);
    sink.triangle(peak, b, a, canvas, light);
    sink.triangle(hub, underA, underB, lining, light * .84);
    sink.quad(a, b, underB, underA, binding, light);
    const hemA = lower(underA, .09), hemB = lower(underB, .09);
    sink.quad(underA, underB, hemB, hemA, canvas, light);
    sink.quad(underB, underA, hemA, hemB, lining, light * .8);
    if (i % 2 === 0) {
      beam(sink, hub, lower(underA, .013), .031 * unit, wood);
      beam(sink, collar, at(turn, .73, 2.56), .023 * unit, wood);
    }
  }
}
