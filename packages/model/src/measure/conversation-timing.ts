/** Same-channel speech only. Adjacent speaker changes are not evidence of replies. */
export interface SpeechInterval {
  id?: string;
  speaker: string;
  room: string;
  start: number;
  /** Omit when only the onset is observed. Never synthesize this from a word count. */
  end?: number;
  words?: number;
}

export interface SpeakerSwitch {
  previousId?: string;
  id?: string;
  room: string;
  speaker: string;
  previous: string;
  previousWords?: number;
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
        ...(row.id && { id: row.id }), ...(prev.id && { previousId: prev.id }),
        speaker: row.speaker, previous: prev.speaker, start: row.start, room: row.room,
        onset: row.start - prev.start,
        ...(prev.words !== undefined && { previousWords: prev.words }),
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

export function spokenWords(text: string) {
  return (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []).length;
}

/** Word counts divided by the time to the next onset. Concurrent speech can legitimately exceed an articulation rate. */
export function switchLoad(switches: readonly SpeakerSwitch[]) {
  return [[1, 3], [4, 7], [8, 15], [16, Infinity]].map(([lo = 1, hi = Infinity]) => {
    const subset = switches.filter(s => s.previousWords !== undefined && s.previousWords >= lo && s.previousWords <= hi);
    const onsets = subset.map(s => s.onset);
    const rates = subset.flatMap(s => s.onset > 0 && s.previousWords ? [s.previousWords / s.onset] : []);
    return { words: lo + (hi === Infinity ? "+" : "-" + hi), onsetSec: summarizeTiming(onsets),
      wordsPerOnsetSecond: summarizeTiming(rates) };
  });
}

/** Human controls only, milliseconds. Compare the same adjacent switches before and after rounding
 * starts to the recording grid. No addressee or intention is inferred from a speaker change. */
export function startTimeControl(rows: readonly SpeechInterval[], gridMs: number) {
  if (!Number.isSafeInteger(gridMs) || gridMs < 1) throw Error("Expected a positive grid in milliseconds");
  const switches = speakerSwitches(rows);
  const totals = { observed: 0, overlapping: 0, fastBeforeRounding: 0, flagged: 0, flaggedWithOverlap: 0,
    flaggedWithoutOverlap: 0, introducedByRounding: 0, hiddenByRounding: 0, tied: 0 };
  for (const s of switches) {
    if (!s.previousWords || s.gap === undefined || s.onset > 30000) continue;
    const overlap = s.gap < 0;
    const exact = 1000 * s.previousWords > 4 * s.onset;
    const elapsed = (Math.floor(s.start / gridMs) - Math.floor((s.start - s.onset) / gridMs)) * gridMs;
    const flagged = 1000 * s.previousWords > 4 * elapsed;
    totals.observed++;
    if (overlap) totals.overlapping++;
    if (exact) totals.fastBeforeRounding++;
    if (!elapsed) totals.tied++;
    if (flagged) {
      totals.flagged++;
      if (overlap) totals.flaggedWithOverlap++;
      else totals.flaggedWithoutOverlap++;
      if (!exact) totals.introducedByRounding++;
    } else if (exact) totals.hiddenByRounding++;
  }
  return totals;
}
