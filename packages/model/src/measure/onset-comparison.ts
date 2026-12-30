import reference from "./onset-reference.json" with { type: "json" };
import lengths from "./turn-length-reference.json" with { type: "json" };
import { lengthDistance, turnProfile } from "./turn-profile.ts";
import { summarizeTiming, timingDistance, type SpeechInterval } from "./conversation-timing.ts";

/** Grids are fixed at annotation extraction time. No pooling across corpora or resolutions.
 * References contain only aggregate counts from development recordings. See docs/interaction-calibration.md. */
export function compareOnsets(onsets: number[], resolutionSec: number | undefined) {
  return reference.filter(ref => ref.stepSec === resolutionSec).map(ref => {
    const observed = Object.entries(ref.counts).flatMap(([value, count]) => Array<number>(count).fill(Number(value)));
    return { source: ref.source, recordings: ref.recordings, stepSec: ref.stepSec, reference: summarizeTiming(observed),
      distance: timingDistance(observed, onsets) };
  });
}

/** Length is sensitive to transcript segmentation. Keep both readings and their denominators visible. */
export function compareTurnLengths(rows: readonly SpeechInterval[], step: number | undefined) {
  return [null, 6].map(join => {
    const profile = turnProfile(rows, join);
    const ref = lengths.find(r => r.joinWithinSec === join && (join === null || r.stepSec === step));
    return { ...profile, reference: ref ?? null, distance: ref ? lengthDistance(profile.all.counts, ref.counts) : null };
  });
}
