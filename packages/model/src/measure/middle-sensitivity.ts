import type { SpeechEvent } from "./behavior-types.ts";
import type { SpeechInterval } from "./conversation-timing.ts";
import { middleTurns } from "./middle-turns.ts";

type Timed = SpeechInterval & { estimatedSpeechSec?: number };
type Row = ReturnType<typeof middleTurns>["rows"][number];
type Source = "recorded" | "modeled";
const clear = (timing: Row[Source]) => timing === "margin" || timing === "separate";
const speeds = [2.65, 3.30, 3.94];

export function speechSegments(spoken: readonly SpeechEvent[]) {
  return spoken.map(s => ({
    ...(s.line && { id: s.line }),
    room: [s.place, s.room || s.spot].join("/"), speaker: s.agent, start: s.t, words: s.words,
    ...(s.estimatedSpeechSec !== undefined && { estimatedSpeechSec: s.estimatedSpeechSec }),
    ...(s.endSec !== undefined && { end: s.endSec }),
  }));
}

// Recompute all intervals in each channel before taking a subset. In
// particular, a third person's long contribution can overlap A, B and A.
// A private position index works even if a simulation lacks line IDs.
export function middleSensitivity(input: readonly Timed[], reference: Source, pair?: readonly [string, string]) {
  const keep = (r: Row) => !pair || (r.agent === pair[0] && r.other === pair[1]) || (r.agent === pair[1] && r.other === pair[0]);
  const original = input.map((s, i) => ({ ...s, id: String(i) }));
  const fixed = middleTurns(original, null).rows.filter(keep);
  const ids = new Set(fixed.map(r => r.id));
  const floor = original.map(s => ({ ...s, start: Math.floor(s.start),
    ...(s.end !== undefined && { end: Math.floor(s.end) }) }));
  const describe = (source: Source, rows: Row[], pace: number | null) => {
    const current = new Map(rows.filter(keep).map(r => [r.id, r]));
    const extra = [...current.values()].filter(r => !ids.has(r.id));
    const count = (short: boolean) => {
      const total = { n: 0, original: 0, eligible: 0, kept: 0, lost: 0, gained: 0,
        unknownBefore: 0, unknownAfter: 0, newlyKnown: 0, noLongerKnown: 0, unresolved: 0, extra: 0 };
      for (const r of fixed) {
        if ((r.words <= 3) !== short) continue;
        const match = current.get(r.id);
        if (!match || match.agent !== r.agent || match.other !== r.other || match.room !== r.room || match.words !== r.words)
          throw Error("Floored starts changed a fixed A–B–A sequence");
        const a = r[reference], b = match[source];
        total.n++;
        if (a === "unknown") total.unknownBefore++;
        if (b === "unknown") total.unknownAfter++;
        if (b === "unresolved") total.unresolved++;
        if (clear(a)) total.original++;
        if (clear(b)) total.eligible++;
        if (clear(a) && clear(b)) total.kept++;
        else if (clear(a)) {
          if (b === "unknown") total.noLongerKnown++;
          else total.lost++;
        } else if (clear(b)) {
          if (a === "unknown") total.newlyKnown++;
          else total.gained++;
        }
      }
      // Flooring can shorten a gap from just over 30 seconds to 30.
      // These sequences never enter either side of the paired counts.
      total.extra = extra.filter(r => (r.words <= 3) === short).length;
      return total;
    };
    return { pace, brief: count(true), longer: count(false) };
  };
  const floorOnly = describe(reference, middleTurns(floor, null).rows, null);
  const estimates = speeds.map(pace => {
    const simulated = floor.map(({ id, speaker, room, start, words }) => ({
      id, speaker, room, start, ...(words !== undefined && { words }),
      ...(words && words > 0 && { estimatedSpeechSec: Math.max(1, Math.round(words / pace)) }),
    }));
    return describe("modeled", middleTurns(simulated, null).rows, pace);
  });
  return { reference, floorOnly, estimates };
}

export function simulationTiming(speech: readonly SpeechEvent[], pair?: readonly [string, string]) {
  const spoken = speech.filter(s => s.kind === "say");
  const timed = spoken.filter(s => s.place && (s.room || s.spot));
  const lines = speechSegments(timed);
  return { starts: spoken.length, missingLocation: spoken.length - timed.length,
    observedEnds: timed.filter(s => s.endSec !== undefined).length,
    estimatedEnds: timed.filter(s => s.estimatedSpeechSec !== undefined).length,
    all: middleSensitivity(lines, "modeled"),
    ...(pair && { pair: { members: pair, timing: middleSensitivity(lines, "modeled", pair) } }) };
}
