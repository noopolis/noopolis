// Small solids the Amsterdam detail tiles are made of, written straight into a six-float backdrop sink: blocks,
// beams between two points, strips between ribbon edges, and faces borrowed from the street art's CitySolids.
import type { MeshFace } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { hashOf, wallLight, type BackdropSink, type FaceLay, type Point3, type Rgb } from "./city-backdrop-sink.ts";

// A stable seed from a map point, so the same place always draws the same way.
export const seedAt = (x: number, z: number, salt = 0): number =>
  hashOf(Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(z * 10), 19349663) ^ salt);

export const sodiumLamp = (east: number, south: number): boolean => seedAt(east, south) % 7 === 0;

// A colour a few percent lighter or darker by a seed.
export function jitter([r, g, b]: Rgb, seed: number, amount = 0.06): Rgb {
  const f = 1 + ((seed % 1024) / 1023 - 0.5) * 2 * amount;
  return [r * f, g * f, b * f];
}

// A box standing on y, centred on x and z, `w` along the heading `yaw` (radians from +x toward +z) and `d` across;
// the top and four sides, shaded like the backdrop's walls.
export function block(sink: BackdropSink, x: number, y: number, z: number, w: number, h: number, d: number, color: Rgb, yaw = 0): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), u = w / 2, v = d / 2;
  const at = (a: number, b: number, height: number): Point3 => [x + c * a - s * b, height, z + s * a + c * b];
  const corners: [number, number][] = [[-u, -v], [u, -v], [u, v], [-u, v]], top = y + h;
  sink.quad(at(-u, -v, top), at(u, -v, top), at(u, v, top), at(-u, v, top), color);
  for (let i = 0; i < 4; i++) {
    const [a0, b0] = corners[i]!, [a1, b1] = corners[(i + 1) % 4]!;
    const na = (b1 - b0), nb = -(a1 - a0), length = Math.hypot(na, nb) || 1;
    const nx = (c * na - s * nb) / length, nz = (s * na + c * nb) / length;
    // Self-lit glass encodes its emission mode in the blue channel.
    sink.quad(at(a0, b0, y), at(a1, b1, y), at(a1, b1, top), at(a0, b0, top), color, color[2] < 0 ? 1 : wallLight(nx, nz));
  }
}

const sideLight = [1.05, 0.82, 0.7, 0.9] as const;

// A square beam of side `size` from a to b: posts, arms, wires.
export function beam(sink: BackdropSink, a: Point3, b: Point3, size: number, color: Rgb): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], length = Math.hypot(dx, dy, dz);
  if (!length) return;
  // Two axes across the beam: one level, one as upright as the beam allows.
  let ux = -dz, uz = dx, ul = Math.hypot(ux, uz);
  if (ul < 1e-6) [ux, uz, ul] = [1, 0, 1];
  ux /= ul;
  uz /= ul;
  const vx = (dy * uz) / length, vy = (dz * ux - dx * uz) / length, vz = (-dy * ux) / length;
  const r = size / 2;
  const ring = (p: Point3): Point3[] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]): Point3 =>
    [p[0] + (ux * i! + vx * j!) * r, p[1] + vy * j! * r, p[2] + (uz * i! + vz * j!) * r]);
  const from = ring(a), to = ring(b);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    sink.quad(from[i]!, from[j]!, to[j]!, to[i]!, color, sideLight[i]!);
  }
}

// An upright post of square section on y.
export const post = (sink: BackdropSink, x: number, y: number, z: number, size: number, h: number, color: Rgb): void =>
  block(sink, x, y, z, size, h, size, color);

// A point part way along a segment.
export const lerp2 = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// The piece of a ribbon between fractions t0 and t1 of segment i, flat at y.
export function stripPiece(sink: BackdropSink, left: readonly Point2[], right: readonly Point2[], i: number, t0: number, t1: number,
  y: number, color: Rgb, finish?: FaceLay): void {
  const l0 = left[i], l1 = left[i + 1], r0 = right[i], r1 = right[i + 1];
  if (!l0 || !l1 || !r0 || !r1) return;
  const a = lerp2(l0, l1, t0), b = lerp2(l0, l1, t1), c = lerp2(r0, r1, t1), d = lerp2(r0, r1, t0);
  sink.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]], color, 1, finish);
}

// An upright face along segment i of one edge line, from y0 up to y1 (with optional sloped end heights for terrain).
export function edgeFace(sink: BackdropSink, edge: readonly Point2[], i: number, y0: number, y1: number, color: Rgb,
  endY0 = y0, endY1 = y1, finish?: FaceLay): void {
  const a = edge[i], b = edge[i + 1];
  if (!a || !b) return;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
  sink.quad([a[0], y0, a[1]], [b[0], endY0, b[1]], [b[0], endY1, b[1]], [a[0], y1, a[1]], color,
    wallLight(Math.abs(dz) / length, Math.abs(dx) / length), finish);
}

// The arc-length pieces of segment i of a line whose points sit at the cumulative lengths `at`: each piece is a
// [from, to) stretch of `step` aligned to the whole line, so pieces continue across tiles.
export function* pieces(at: readonly number[], i: number, step: number): Generator<[t0: number, t1: number, index: number]> {
  const s0 = at[i]!, s1 = at[i + 1]!, length = s1 - s0;
  if (length <= 0) return;
  for (let k = Math.floor(s0 / step); k * step < s1; k++) {
    const from = Math.max(s0, k * step), to = Math.min(s1, (k + 1) * step);
    if (to > from) yield [(from - s0) / length, (to - s0) / length, k];
  }
}

// Spots at multiples of `every` (shifted by `phase`) along segment i: the fraction of the segment and the spot's index.
export function* spots(at: readonly number[], i: number, every: number, phase = 0): Generator<[t: number, index: number]> {
  const s0 = at[i]!, s1 = at[i + 1]!, length = s1 - s0;
  if (length <= 0) return;
  for (let k = Math.ceil((s0 - phase) / every); k * every + phase < s1; k++) yield [(k * every + phase - s0) / length, k];
}

// Faces built by the street art (lanterns, bicycles), a lamp's glass keeping its emissive flag in a negative blue.
export function appendFaces(sink: BackdropSink, faces: readonly MeshFace[]): void {
  for (const { points, paint } of faces) {
    const [r, g, b] = paint.rgb, color: Rgb = [r, g, paint.selfLit ? -3 - b : paint.emissive ? -1 - b : b], first = points[0];
    if (!first) continue;
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [first, points[i]!, points[i + 1]!]) sink.vertex(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, color, 1);
  }
}
