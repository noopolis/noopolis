import { Surface } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { VIADUCT_TRACK_Y as railY } from "../layout/city-map-levels.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, type BackdropSink, type GroundSink, type Point3 } from "./city-backdrop-sink.ts";
import { beam, edgeFace, jitter, lerp2, spots, stripPiece } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import type { Line } from "./city-detail-index.ts";
import { BAY, EAST, WEST, columns, metres, stationFrame, stationPoint } from "./berlin-friedrichstrasse.ts";

const CAP = rgb("#a39680"), RUST = rgb("#644433"), IRON = rgb("#423e3a"), CHAIRS = rgb("#443930");
const STONE = rgb("#554c44"), OIL = rgb("#443a34"), INSULATOR = rgb("#ada595");
const WIRE = rgb("#413934"), HANGER = rgb("#5d6464");

// Dust and aggregate lie just above the solid deck ballast and below the ties.
// The top layer of the detail tile draws the accessible paving over this bed.
export function islandBallast(ground: GroundSink, line: Line, segments: readonly number[]): void {
  const edges = ribbonEdges(line.points, metres(1.7)), y = railY - metres(0.197);
  for (const i of segments) {
    const a = edges[0][i]!, b = edges[0][i + 1]!, c = edges[1][i + 1]!, d = edges[1][i]!;
    ground.quad(Layer.track, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]],
      jitter(STONE, hashOf(i), 0.03), Surface.gravel);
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
    for (const [t, k] of spots(line.at, i, metres(0.6))) {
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
        // Fractured aggregate between ties, clustered on the shoulders.
        if (side !== (k % 2 ? 1 : -1)) continue;
        const h = hashOf(71 * k + side), v = side * metres(0.26 + (h % 108) / 100);
        const mid = at(0.29, v, -0.173), d = metres(0.035 + (h % 51) / 1000);
        const color = jitter(STONE, h, 0.33);
        sink.triangle(at(0.21, v - d, -0.2), mid, at(0.32, v + d, -0.2), color);
        sink.triangle(at(0.21, v - d, -0.2), mid, at(0.39, v - d, -0.2), color, 0.68);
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
