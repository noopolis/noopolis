// Closes a photographed house's roof behind its front (Detailed look only). The photo's gable is often lower than the
// built roof, whose front wall the photo replaces: without this one looks past the gable into the open roof.
import { CITY_UNIT } from "@noopolis/model";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { PhotoFacadeEdge } from "../../../shared/three/index.ts";
import type { Shell } from "./city-backdrop-buildings.ts";
import { runOf, splitAtRidge } from "./city-backdrop-roof-line.ts";
import { wallLight, type BackdropSink } from "./city-backdrop-sink.ts";
import { plainCovers } from "./city-roof-covers.ts";

// How far behind the front the face stands, clear of the gable's cap and the depth of its windows, how far it goes on below
// the lowest end of the gable, and the pitch its tiles are laid for, close to upright. Metres, metres, rise over run.
const BEHIND = 0.3, BELOW = 1.5, PITCH = 4;
// A fall of the roof line of about 0.5 m on both sides is a notch when it is no wider than about 2 m (units).
const STEP = 0.2, GAP = 0.85;

/** The roof line of an edge without its notches. Where two surveyed roof parts do not meet, the line falls on both sides of
 *  the gap and one sees the back of the roof: the gap gets the line between the ends beside it. A valley has no such step. */
export function bridgeNotches(tops: readonly (readonly [number, number])[], widths: readonly number[]): [number, number][] {
  return tops.map(([p, r], i) => {
    const left = tops[i - 1]?.[1] ?? p, right = tops[i + 1]?.[0] ?? r;
    return widths[i]! < GAP && left > p + STEP && right > r + STEP ? [left, right] : [p, r];
  });
}

/** A face in the roof's own tiles behind each photo edge, from under the gable up to the roof line. It shows only where the
 *  roof stands over the photo. */
export function closeRoofBehind(sink: BackdropSink, shell: Shell, edges: readonly PhotoFacadeEdge[]): void {
  const ring = shell.building.rings[0] ?? [], { color, cover } = (shell.covers ?? plainCovers(shell.roof)).pitched;
  for (const edge of edges) {
    const a = ring[edge.e], b = ring[(edge.e + 1) % ring.length];
    if (!a || !b || !edge.gable.length) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = edge.flip ? -1 : 1;
    // Out of the wall, as the photo faces.
    const nx = -(b[1] - a[1]) / length * side, nz = (b[0] - a[0]) / length * side, back = BEHIND / CITY_UNIT;
    const foot = shell.floor + Math.max(0, Math.min(edge.h, ...edge.gable) - BELOW) / CITY_UNIT;
    const light = 0.9 * wallLight(nx, nz), lay = { cover, gx: -nx * PITCH, gz: -nz * PITCH };
    const points = splitAtRidge(shell, a, b);
    const tops = bridgeNotches(points.slice(1).map((r, i) => runOf(shell, points[i]!, r, true)),
      points.slice(1).map((r, i) => Math.hypot(r[0] - points[i]![0], r[1] - points[i]![1])));
    for (let i = 0; i + 1 < points.length; i++) {
      const p = points[i]!, r = points[i + 1]!, [hp, hr] = tops[i]!;
      if (Math.max(hp, hr) <= foot) continue;
      const at = ([x, z]: Point2, y: number): readonly [number, number, number] => [x - nx * back, y, z - nz * back];
      sink.quad(at(p, foot), at(r, foot), at(r, Math.max(foot, hr)), at(p, Math.max(foot, hp)), color, light, lay);
    }
  }
}
