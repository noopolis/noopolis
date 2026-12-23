// The contact wire over surveyed tram tracks, held as in Berlin's narrow streets by wires spanned from house to house,
// or from a mast the survey measured where no house stands near.
import { isTramTrack } from "../layout/city-rail-drawn.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { CitySurveyTile } from "../layout/city-map-survey.ts";
import { shiftIn } from "../layout/city-survey-shift.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, type BackdropSink } from "./city-backdrop-sink.ts";
import { beam, lerp2, spots } from "./city-detail-parts.ts";
import type { DetailIndex, TileItems } from "./city-detail-index.ts";
import { wayFrame } from "./city-detail-streets.ts";

const WIRE = rgb("#2b2b2b"), metres = (m: number): number => m / CITY_UNIT;
const SPAN_EVERY = metres(27), REACH = metres(17), RISE = metres(1.1);

const step: [number, number] = [0, 0];
// A point of a mapped track moved onto the street's own rails.
function onTrack({ trackShift, corner, size }: CitySurveyTile, [x, z]: Point2): Point2 {
  if (!trackShift) return [x, z];
  shiftIn(trackShift, (x - corner[0]) / size, (z - corner[1]) / size, step);
  return [x + metres(step[0]), z + metres(step[1])];
}

/** A tile's pieces of a mapped track, each run of them as one line on the street's own rails. */
export function trackRuns(tile: CitySurveyTile, points: readonly Point2[], segments: readonly number[]): Point2[][] {
  const runs: Point2[][] = [];
  let last = -2;
  for (const i of segments) {
    const a = points[i]!, b = points[i + 1]!, pieces = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / metres(1.6)));
    if (i !== last + 1) runs.push([onTrack(tile, a)]);
    for (let k = 1; k <= pieces; k++) runs.at(-1)!.push(onTrack(tile, lerp2(a, b, k / pieces)));
    last = i;
  }
  return runs;
}

// Where a span wire ends on one side of the tracks: on a house wall, else at a mast.
function anchor(index: DetailIndex, masts: readonly Point2[], at: Point2, out: Point2): Point2 | undefined {
  for (let d = metres(3); d < REACH; d += metres(.3)) {
    const p: Point2 = [at[0] + out[0] * d, at[1] + out[1] * d];
    if (index.inBuilding(p[0], p[1])) return p;
  }
  let best: Point2 | undefined, gap = metres(9);
  for (const mast of masts) {
    const dx = mast[0] - at[0], dz = mast[1] - at[1], across = dx * out[0] + dz * out[1], along = Math.abs(dx * out[1] - dz * out[0]);
    if (across < metres(1.6) || across > REACH || along > gap) continue;
    [best, gap] = [mast, along];
  }
  return best;
}

/** Draws the tile's contact and span wires, the contact wire at height `y`. */
export function drawTramWires(sink: BackdropSink, index: DetailIndex, items: TileItems, tile: CitySurveyTile, y: number): void {
  const masts = tile.objects.filter(({ kind }) => kind === "mast" || kind.startsWith("lamp-")).map(({ at }) => at);
  for (const { line: n, segments } of items.rails) {
    if (!isTramTrack(index.rails[n]!)) continue;
    const line = index.railLines[n]!;
    for (const run of trackRuns(tile, line.points, segments)) for (let i = 0; i + 1 < run.length; i += 4) {
      const a = run[i]!, b = run[Math.min(i + 4, run.length - 1)]!;
      beam(sink, [a[0], y, a[1]], [b[0], y, b[1]], metres(.02), WIRE);
    }
    for (const i of segments) {
      for (const [t] of spots(line.at, i, SPAN_EVERY, SPAN_EVERY / 2)) {
        const [mapped, along] = wayFrame(line, i, t), at = onTrack(tile, mapped), right: Point2 = [-along[1], along[0]];
        // One wire carries every track of the street, drawn from the track with no other on its right.
        const probe: Point2 = [mapped[0] + right[0] * metres(3.1), mapped[1] + right[1] * metres(3.1)];
        if (index.nearest(probe[0], probe[1], metres(1.6), (it) => it.rails, index.railLines, (k) => k !== n && isTramTrack(index.rails[k]!))) continue;
        const from = anchor(index, masts, at, right), to = anchor(index, masts, at, [-right[0], -right[1]]);
        if (!from || !to) continue;
        beam(sink, [from[0], y + RISE, from[1]], [at[0], y + metres(.16), at[1]], metres(.014), WIRE);
        beam(sink, [at[0], y + metres(.16), at[1]], [to[0], y + RISE, to[1]], metres(.014), WIRE);
      }
    }
  }
}
