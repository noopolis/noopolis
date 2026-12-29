import { Surface, surfaceOf } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { VIADUCT_TRACK_Y as railY } from "../layout/city-map-levels.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, type BackdropSink, type GroundSink, type Point3 } from "./city-backdrop-sink.ts";
import { beam, edgeFace, jitter, lerp2, pieces, spots, stripPiece } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import type { Line } from "./city-detail-index.ts";
import { BAY, EAST, WEST, columns, metres, stationFrame, stationPoint } from "./berlin-friedrichstrasse.ts";
import { mastsBy } from "./berlin-station-regional.ts";
import { renderLook } from "../../../core/index.ts";

const CAP = rgb("#a39680"), RUST = rgb("#644433"), IRON = rgb("#423e3a"), CHAIRS = rgb("#443930");
const STONE = rgb("#4d4741"), TROUGH = rgb("#38322d"), OIL = rgb("#3d342e"), INSULATOR = rgb("#ada595");
const WIRE = rgb("#413934"), HANGER = rgb("#5d6464");

// Organic crushed-stone ballast in the viaduct trough: darker oiled centre
// between rails and weathered grey-brown shoulders, avoiding grid-speck gravel.
export function islandBallast(ground: GroundSink, line: Line, segments: readonly number[]): void {
  const y = railY - metres(0.197);
  const strips: readonly [number, number, readonly [number, number, number]][] = [
    [-1.7, -0.72, STONE],
    [-0.72, 0.72, TROUGH],
    [0.72, 1.7, STONE],
  ];
  const bands = strips.map(([lo, hi, color]) => ({
    edges: ribbonEdges(line.points, metres((hi - lo) / 2), metres((lo + hi) / 2)),
    color,
  }));
  for (const i of segments) {
    const a = line.points[i]!, b = line.points[i + 1]!;
    const surface = surfaceOf(Surface.asphalt, Math.atan2(b[1] - a[1], b[0] - a[0]));
    for (const [t0, t1, k] of pieces(line.at, i, metres(2.4))) {
      for (let s = 0; s < bands.length; s++) {
        const { edges, color } = bands[s]!;
        const p0 = lerp2(edges[0][i]!, edges[0][i + 1]!, t0);
        const p1 = lerp2(edges[0][i]!, edges[0][i + 1]!, t1);
        const p2 = lerp2(edges[1][i]!, edges[1][i + 1]!, t1);
        const p3 = lerp2(edges[1][i]!, edges[1][i + 1]!, t0);
        ground.quad(Layer.raisedTrack, [p0[0], y, p0[1]], [p1[0], y, p1[1]], [p2[0], y, p2[1]], [p3[0], y, p3[1]],
          jitter(color, hashOf(i * 53 + k * 17 + s * 7), 0.065), surface);
      }
    }
  }
}

export function islandRail(sink: BackdropSink, line: Line, segments: readonly number[], gauge: number): void {
  // A bottom-contact bar under a protective hood. Mitre the hood and both
  // rail feet at way bends instead of leaving a gap at each segment boundary.
  const hood = ribbonEdges(line.points, metres(0.115), metres(1.45));
  const bar = ribbonEdges(line.points, metres(0.065), metres(1.45));
  const oil = ribbonEdges(line.points, metres(0.42));
  const feet = [-gauge, gauge].map(v => ribbonEdges(line.points, metres(0.076), v));
  const height = (h: number) => railY + metres(h);
  for (const i of segments) {
    stripPiece(sink, ...hood, i, 0, 1, height(0.29), CAP);
    for (const e of hood) edgeFace(sink, e, i, height(0.185), height(0.29), CHAIRS);
    for (const e of bar) edgeFace(sink, e, i, height(0.115), height(0.19), IRON);
    const a = line.points[i]!, b = line.points[i + 1]!;
    const length = line.at[i + 1]! - line.at[i]!, dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    for (const [t] of spots(line.at, i, metres(4.8))) {
      const [x, z] = lerp2(a, b, t);
      const at = (v: number, h: number): Point3 => [x - dz * metres(v), height(h), z + dx * metres(v)];
      beam(sink, at(1.68, -0.22), at(1.68, 0.22), metres(0.122), IRON);
      beam(sink, at(1.68, 0.22), at(1.53, 0.22), metres(0.095), INSULATOR);
    }
    const [u] = stationFrame(lerp2(a, b, 0.5));
    if (u < WEST || u > EAST) continue;
    for (const foot of feet) stripPiece(sink, ...foot, i, 0, 1, height(-0.141), RUST);
    stripPiece(sink, ...oil, i, 0, 1, height(-0.193), OIL);
    for (const [t] of spots(line.at, i, metres(0.6))) {
      const [x, z] = lerp2(a, b, t);
      const at = (along: number, v: number, h: number): Point3 =>
        [x + dx * metres(along) - dz * v, height(h), z + dz * metres(along) + dx * v];
      for (const side of [-1, 1]) {
        const g = gauge * side;
        const seat = (l: number, w: number, h: number): Point3 => at(l, g + metres(w), h);
        for (const dir of [-1, 1]) {
          sink.quad(seat(-0.075, 0.17 * dir, -0.17), seat(0.075, 0.17 * dir, -0.17),
            seat(0.038, 0.036 * dir, -0.092), seat(-0.038, 0.036 * dir, -0.092), CHAIRS, 1.12);
        }
      }
    }
  }
}

export function inRegionalHall(point: Point2): boolean {
  const [u, v] = stationFrame(point);
  if (u < WEST - 4 || u > EAST + 4) return false;
  const [, divider, south] = columns(u);
  return v >= divider && v <= south + 1;
}

// Clip the hanger pattern to the actual regional track. Each insulator is
// tied to a crossbeam, with the messenger above a level contact wire.
export function regionalSpan(sink: BackdropSink, a: Point2, b: Point2, contact: number, messenger: number): boolean {
  if (!inRegionalHall(lerp2(a, b, 0.5))) return false;
  const [start, v0] = stationFrame(a), [end, v1] = stationFrame(b);
  beam(sink, [a[0], contact, a[1]], [b[0], contact, b[1]], metres(0.018), WIRE);
  beam(sink, [a[0], messenger, a[1]], [b[0], messenger, b[1]], metres(0.023), WIRE);
  // The real masts stand on the platforms and reach over the track; the other looks hang the wire from the roof.
  if (renderLook() === "detailed") {
    for (const [u, mast] of mastsBy((v0 + v1) / 2)) {
      if ((start <= u) === (end <= u)) continue;
      const v = v0 + (v1 - v0) * (u - start) / (end - start), at = (h: number) => stationPoint(u, v, h);
      beam(sink, stationPoint(u, mast, 7.4), at(6.6), metres(0.07), HANGER);
      beam(sink, stationPoint(u, mast, 6.2), at(5.75), metres(0.05), HANGER);
      beam(sink, at(5.5), at(6.6), metres(0.019), WIRE);
    }
    return true;
  }
  for (let u = WEST; u <= EAST; u += BAY * 2) {
    if ((start <= u) === (end <= u)) continue;
    const v = v0 + (v1 - v0) * (u - start) / (end - start);
    const at = (h: number) => stationPoint(u, v, h);
    beam(sink, at(5.5), at(6.6), metres(0.019), WIRE);
    beam(sink, at(6.6), at(7.43), metres(0.05), HANGER);
    beam(sink, at(6.88), at(7.21), metres(0.13), INSULATOR);
  }
  return true;
}
