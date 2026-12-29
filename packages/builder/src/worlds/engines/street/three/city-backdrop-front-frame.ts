// A wall edge as a frame to build on: the parts that stand out of a Berlin front are boxes and quads along it
// (city-backdrop-altbau.ts, city-backdrop-palace.ts).
import { facadeStyle, facadeWall } from "./city-backdrop-facades.ts";
import type { DressedShell } from "./city-backdrop-porteno.ts";
import { wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

export interface Frame { a: readonly [number, number]; ux: number; uz: number; nx: number; nz: number; light: number }
export const frameOf = (e: ExposedEdge): Frame => {
  const ux = (e.b[0] - e.a[0]) / e.length, uz = (e.b[1] - e.a[1]) / e.length;
  return { a: e.a, ux, uz, nx: uz, nz: -ux, light: wallLight(uz, -ux) };
};
export const at = (f: Frame, s: number, out: number, y: number): [number, number, number] =>
  [f.a[0] + f.ux * s + f.nx * out, y, f.a[1] + f.uz * s + f.nz * out];

// A box proud of the wall from s0 to s1 along it, `depth` out, from y0 to y1: top, front, underside and both ends.
export function ledge(sink: BackdropSink, f: Frame, s0: number, s1: number, depth: number, y0: number, y1: number, color: Rgb): void {
  sink.quad(at(f, s0, 0, y1), at(f, s1, 0, y1), at(f, s1, depth, y1), at(f, s0, depth, y1), color, 1);
  sink.quad(at(f, s0, depth, y0), at(f, s1, depth, y0), at(f, s1, depth, y1), at(f, s0, depth, y1), color, f.light);
  sink.quad(at(f, s1, 0, y0), at(f, s0, 0, y0), at(f, s0, depth, y0), at(f, s1, depth, y0), color, .62);
  sink.quad(at(f, s0, 0, y0), at(f, s0, depth, y0), at(f, s0, depth, y1), at(f, s0, 0, y1), color, f.light * .86);
  sink.quad(at(f, s1, depth, y0), at(f, s1, 0, y0), at(f, s1, 0, y1), at(f, s1, depth, y1), color, f.light * .86);
}

// The window columns of a front as the shader lays them out: the bay width and how many.
export function columns(shell: DressedShell & Partial<WallShell>, e: ExposedEdge): { bay: number; count: number } {
  const { bay } = facadeWall(facadeStyle(shell.building), shell.seed, e.length, shell.area, 1, false, shell.grid?.bay);
  const count = Math.max(1, Math.round(e.length / bay));
  return { bay: e.length / count, count };
}
