import reference from "./onset-reference.json" with { type: "json" };

/** Same-channel speech only. Adjacent speaker changes are not evidence of replies. */
export interface SpeechInterval {
  speaker: string;
  room: string;
  start: number;
  /** Omit when only the onset is observed. Never synthesize this from a word count. */
  end?: number;
}

export interface SpeakerSwitch {
  room: string;
  speaker: string;
  previous: string;
  start: number;
  onset: number;
  /** Signed end-to-start interval. Negative values indicate overlapping annotations. */
  gap?: number;
}

/** Preserves input units, ties, overlaps and long silences. Supply one recording at a time. */
export function speakerSwitches(intervals: readonly SpeechInterval[]): SpeakerSwitch[] {
  const last = new Map<string, SpeechInterval>(), switches: SpeakerSwitch[] = [];
  for (const row of intervals) {
    if (!row.speaker || !row.room || !Number.isFinite(row.start) ||
        (row.end !== undefined && (!Number.isFinite(row.end) || row.end < row.start))) {
      throw Error("Invalid speech interval");
    }
    const prev = last.get(row.room);
    if (prev && prev.start > row.start) throw Error("Speech intervals out of order");
    if (prev && row.speaker !== prev.speaker) {
      switches.push({
        speaker: row.speaker, previous: prev.speaker, start: row.start, room: row.room,
        onset: row.start - prev.start,
        ...(prev.end !== undefined && { gap: row.start - prev.end }),
      });
    }
    last.set(row.room, row);
  }
  return switches;
}

/** Empirical two-sample KS distance. Descriptive only. No independence assumption or p-value. */
export function timingDistance(a: readonly number[], b: readonly number[]): number | null {
  if (!a.length || !b.length) return null;
  if (!a.every(Number.isFinite) || !b.every(Number.isFinite)) throw Error("Non-finite timing");
  const x = [...a].sort((s, t) => s - t), y = [...b].sort((s, t) => s - t);
  let i = 0, j = 0, max = 0;
  while (i < x.length || j < y.length) {
    const value = Math.min(x[i] ?? Infinity, y[j] ?? Infinity);
    while (i < x.length && x[i] === value) ++i;
    while (j < y.length && y[j] === value) ++j;
    max = Math.max(max, Math.abs(i / x.length - j / y.length));
  }
  return max;
}

export function summarizeTiming(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (q: number) => sorted[Math.ceil(q * sorted.length) - 1] ?? null;
  return { samples: sorted.length, min: sorted[0] ?? null, p50: rank(0.5), p95: rank(0.95), max: rank(1),
    negative: sorted.filter(v => v < 0).length, tied: sorted.filter(v => v === 0).length };
}

/** Grids are fixed at annotation extraction time. No pooling across corpora or resolutions.
 * References contain only aggregate counts from development recordings. See docs/interaction-calibration.md. */
export function compareOnsets(onsets: number[], resolutionSec: number | undefined) {
  return reference.filter(ref => ref.stepSec === resolutionSec).map(ref => {
    const observed = Object.entries(ref.counts).flatMap(([value, count]) => Array<number>(count).fill(Number(value)));
    return { source: ref.source, recordings: ref.recordings, stepSec: ref.stepSec, reference: summarizeTiming(observed),
      distance: timingDistance(observed, onsets) };
  });
}
