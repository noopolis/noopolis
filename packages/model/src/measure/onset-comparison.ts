import reference from "./onset-reference.json" with { type: "json" };
import { summarizeTiming, timingDistance } from "./conversation-timing.ts";

/** Grids are fixed at annotation extraction time. No pooling across corpora or resolutions.
 * References contain only aggregate counts from development recordings. See docs/interaction-calibration.md. */
export function compareOnsets(onsets: number[], resolutionSec: number | undefined) {
  return reference.filter(ref => ref.stepSec === resolutionSec).map(ref => {
    const observed = Object.entries(ref.counts).flatMap(([value, count]) => Array<number>(count).fill(Number(value)));
    return { source: ref.source, recordings: ref.recordings, stepSec: ref.stepSec, reference: summarizeTiming(observed),
      distance: timingDistance(observed, onsets) };
  });
}
