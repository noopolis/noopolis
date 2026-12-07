// Trams ride the tracks as drawn: every traced tram path runs along the lines the tracks' bed and rails are drawn on
// (city-rail-drawn.ts), through their curves, joins and switches.
import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { drawnRailPoints, isTramTrack } from "./city-rail-drawn.ts";
import { cityTransit } from "./city-transit-data.ts";
import { traceTramCircuitOnRails } from "./city-tram-track.ts";
import type { Point2 } from "./street-path-types.ts";

// How far a tram's path may stray from the drawn track's middle: well inside a rail's width.
const ON_TRACK = 0.01;

describe("tram paths on the drawn tracks", () => {
  for (const city of ["amsterdam", "berlin", "florence"]) {
    it(`${city}: every traced tram path stays on a drawn track`, () => {
      const map = cityMap(city), tracks = map.rails.filter(isTramTrack).map((rail) => drawnRailPoints(map.rails, rail));
      const offTrack = (p: Point2): number => {
        let best = Infinity;
        for (const line of tracks)
          for (let i = 0; i + 1 < line.length; i++) {
            const a = line[i]!, b = line[i + 1]!;
            if (Math.min(a[0], b[0]) - best > p[0] || Math.max(a[0], b[0]) + best < p[0]) continue;
            best = Math.min(best, projectOnSegment(p, a, b).distance);
          }
        return best;
      };
      let traced = 0, worst = 0, at: Point2 = [0, 0];
      for (const line of cityTransit(city)?.lines ?? []) {
        if (line.mode !== "tram" || line.underground) continue;
        const circuit = traceTramCircuitOnRails(map, line.points, line.stops);
        if (!circuit) continue;
        traced++;
        for (const run of [...circuit.forward, ...circuit.reverse])
          for (let i = 0; i + 1 < run.length; i++)
            for (const t of [0, 0.25, 0.5, 0.75]) {
              const p: Point2 = [run[i]![0] + (run[i + 1]![0] - run[i]![0]) * t, run[i]![1] + (run[i + 1]![1] - run[i]![1]) * t];
              const d = offTrack(p);
              if (d > worst) [worst, at] = [d, p];
            }
      }
      expect(traced).toBeGreaterThan(0);
      expect(worst, `${city} tram path strays ${worst.toFixed(3)} from the drawn track at ${JSON.stringify(at)}`).toBeLessThanOrEqual(ON_TRACK);
    }, 300_000);
  }
});
