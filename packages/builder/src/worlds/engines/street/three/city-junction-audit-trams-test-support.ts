// Tram track smoothness for the junction audit, on the lines its bed and rails are drawn along: where a track turns
// sharply from one piece to the next (within a track or where two meet end to end), and where tracks meet at a switch
// or crossing with a piece that no other piece runs straight on from.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { drawnRailPoints, isTramTrack } from "../layout/city-rail-drawn.ts";

const keyOf = ([x, z]: Point2): string => `${Math.round(x * 500)},${Math.round(z * 500)}`;

/** The tram tracks' kinks (joints turning more than `limitDeg`) and the switches or crossings with a piece no other
 *  piece runs on from within `limitDeg` of straight. */
export function tramKinks(map: CityMap, limitDeg: number): { kinks: Point2[]; switches: Point2[] } {
  const limit = Math.cos((limitDeg * Math.PI) / 180), kinks: Point2[] = [], switches: Point2[] = [];
  // The unit headings of the pieces leaving each point.
  const leaving = new Map<string, { at: Point2; out: Point2[] }>();
  const add = (at: Point2, to: Point2): void => {
    const l = Math.hypot(to[0] - at[0], to[1] - at[1]);
    if (l < 1e-6) return;
    const node = leaving.get(keyOf(at)) ?? { at, out: [] };
    node.out.push([(to[0] - at[0]) / l, (to[1] - at[1]) / l]);
    leaving.set(keyOf(at), node);
  };
  for (const rail of map.rails) {
    if (!isTramTrack(rail)) continue;
    const line = drawnRailPoints(map.rails, rail);
    line.forEach((p, i) => {
      if (line[i - 1]) add(p, line[i - 1]!);
      if (line[i + 1]) add(p, line[i + 1]!);
    });
  }
  for (const { at, out } of leaving.values()) {
    if (out.length === 2) {
      // Running on through the point turns by the angle between one piece and the reverse of the other.
      if (-(out[0]![0] * out[1]![0] + out[0]![1] * out[1]![1]) < limit) kinks.push(at);
    } else if (out.length > 2 && out.some((d, i) => !out.some((e, j) => j !== i && -(d[0] * e[0] + d[1] * e[1]) >= limit))) {
      switches.push(at);
    }
  }
  return { kinks, switches };
}
