import type { SpeechInterval } from "./conversation-timing.ts";
import { summarizeTiming } from "./conversation-timing.ts";

/** Counts and ranges, never transcript text. Optional merging tests sensitivity to a transcriber's
 * choice to split a single speaker's contribution. Preserve ties and all intervening speakers. */
export function turnProfile(input: readonly SpeechInterval[], joinWithinSec: number | null = null) {
  if (joinWithinSec !== null && (!Number.isFinite(joinWithinSec) || joinWithinSec < 0)) throw Error("Invalid join window");
  type Turn = { speaker: string; last: number; words: number; afterSwitch: boolean };
  const previous = new Map<string, Turn>(), turns: Turn[] = [];
  for (const { room, speaker, start, words } of input) {
    const prev = previous.get(room);
    if (!room || !speaker || !Number.isFinite(start) || (prev && prev.last > start)) throw Error("Invalid turn order or location");
    if (words === undefined || !Number.isSafeInteger(words) || words < 1) throw Error("Missing turn words");
    if (prev && joinWithinSec !== null && prev.speaker === speaker && start - prev.last <= joinWithinSec) {
      prev.last = start;
      prev.words += words;
      continue;
    }
    const turn = { speaker, last: start, words,
      afterSwitch: !!prev && prev.speaker !== speaker && start - prev.last <= 30 };
    turns.push(turn);
    previous.set(room, turn);
  }
  const shape = (rows: Turn[]) => {
    const lengths = rows.map(t => t.words);
    const counts = [0, 0, 0, 0];
    for (const n of lengths) {
      const i = n <= 3 ? 0 : n <= 7 ? 1 : n <= 15 ? 2 : 3;
      counts[i] = (counts[i] ?? 0) + 1;
    }
    const { samples, p50, p95 } = summarizeTiming(lengths);
    return { samples, p50, p95, counts, shortFraction: samples ? (counts[0] ?? 0) / samples : null };
  };
  return { joinWithinSec, segments: input.length, bins: ["1-3", "4-7", "8-15", "16+"],
    all: shape(turns), afterSwitchWithin30Sec: shape(turns.filter(t => t.afterSwitch)) };
}

/** Total variation across the four word-count bins. Both samples must have at least one observation. */
export function lengthDistance(a: readonly number[], b: readonly number[]) {
  if (a.length !== 4 || b.length !== 4 || [...a, ...b].some(n => n < 0 || !Number.isSafeInteger(n))) {
    throw Error("Invalid turn counts");
  }
  const aTotal = a.reduce((n, k) => n + k, 0), bTotal = b.reduce((n, k) => n + k, 0);
  if (!aTotal || !bTotal) return null;
  return a.reduce((n, k, i) => n + Math.abs(k / aTotal - (b[i] ?? 0) / bTotal), 0) / 2;
}
