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

/** The share of a run's length that lies on the other run's rails, sampled every half unit. */
function sharedShare(run: readonly Point2[][], other: readonly Point2[][]): number {
  let shared = 0, total = 0;
  for (const seg of run) {
    for (let i = 0; i + 1 < seg.length; i++) {
      const a = seg[i]!, b = seg[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
      for (let k = 0; k < n; k++) {
        const p: Point2 = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        total++;
        if (other.some((s) => s.some((q, j) => j + 1 < s.length && projectOnSegment(p, q, s[j + 1]!).distance < 0.3))) shared++;
      }
    }
  }
  return shared / Math.max(1, total);
}

// Trams keep to the right-hand track of a double track: two trams of a line meeting head-on on one track block each
// other until one backs a whole stop away. Leidsestraat's interlaced track and the unconnected Centraal approach are
// the only stretches Amsterdam's lines share.
it("each direction of a double-tracked tram line runs on its own track", () => {
  for (const [city, lines] of [["amsterdam", ["tram-2", "tram-5", "tram-12", "tram-17"]], ["florence", ["t1", "t2"]]] as const) {
    const map = cityMap(city), transit = cityTransit(city);
    for (const id of lines) {
      const line = transit?.lines.find((l) => l.id === id);
      expect(line, `${city} ${id} is baked`).toBeDefined();
      const circuit = traceTramCircuitOnRails(map, line!.points, line!.stops);
      expect(circuit, `${city} ${id} traces on the rails`).not.toBeNull();
      const share = sharedShare(circuit!.reverse, circuit!.forward);
      expect(share, `${city} ${id}: ${Math.round(share * 100)} % of the return run shares the outbound track`).toBeLessThanOrEqual(0.2);
    }
  }
}, 120_000);
