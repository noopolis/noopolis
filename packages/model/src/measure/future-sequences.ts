import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import { joinedContributions } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

// Surface forms only. "We can" can be about ability, and "I'll" can be a
// prediction, quotation, joke or promise. An agreement can also be ironic.
export function futureCues(text: string) {
  const s = text.toLowerCase().trim().replaceAll("’", "'").replace(/\s+/gu, " ");
  const future = /\b(?:i'll|i will|we'll|we will|we can|let's|(?:i'm|i am|we're|we are) going to) (?!not\b|never\b)\p{L}/u.test(s);
  const opening = /^(?:ok(?:ay)?|all ?right|sure(?: thing)?|got it|sounds (?:good|great|perfect)|great|perfect|yes|yeah|yep|of course)(?:$|[\s,.!?:;\u2014…])/u.test(s);
  return { future, opening };
}

/** One opportunity per three adjacent turns with two local speaker
 * changes. Report each maximal run once, even if many triples overlap.
 * Simultaneous starts qualify for adjacency, not for a claim of reply. */
function sequences<T extends ContextLine>(lines: readonly T[]) {
  type Entry = { line: T; opening: boolean };
  type State = { last: T; switched: boolean; run: Entry[] };
  const rooms = new Map<string, State>(), rows: Entry[][] = [];
  let futures = 0, openings = 0, both = 0, opportunities = 0, triples = 0, longest = 0;
  for (const line of lines) {
    const previous = rooms.get(line.room);
    if (!line.speaker || !line.room || !Number.isFinite(line.start) || previous && line.start < previous.last.start)
      throw Error("Invalid room, speaker or order of contributions");
    const switched = !!previous && previous.last.speaker !== line.speaker && line.start - previous.last.start <= 30;
    if (switched && previous?.switched) opportunities++;
    const { future, opening } = futureCues(line.text);
    if (opening) openings++;
    const run = future && switched && previous ? previous.run : [];
    if (future) {
      futures++;
      if (opening) both++;
      run.push({ line, opening });
      longest = Math.max(longest, run.length);
      if (run.length === 3) rows.push(run);
      if (run.length >= 3) triples++;
    }
    rooms.set(line.room, { last: line, switched, run });
  }
  return { rows, summary: { lines: lines.length, openings, futures, both, opportunities, triples, runs: rows.length, longest } };
}

export const futureCounts = (lines: readonly ContextLine[]) => sequences(lines).summary;

type Point = { t: number; seq?: number };
const before = (a: Point, b: Point) => a.t < b.t || a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq;

export function futureSequences(trace: BehaviorTrace, lines: readonly (ContextLine & { s: SpeechEvent })[],
  shown: (from: SpeechEvent, to: SpeechEvent) => string | null) {
  const { rows, summary } = sequences(lines);
  const physical = trace.action.filter(a => a.outcomeSource === "explicit"
    && ["go", "leave", "hand", "take", "use"].includes(a.requestedVerb ?? a.verb));
  return { summary, joined: futureCounts(joinedContributions(lines)), rows: rows.map(run => {
    const first = run[0]!.line.s, last = run.at(-1)!.line.s;
    const agents = [...new Set(run.map(e => e.line.speaker))];
    const attempts = physical.filter(a => agents.includes(a.agent) && before(first, a) && before(a, last));
    const links = run.slice(1).map(({ line }, i) => shown(run[i]!.line.s, line.s));
    return { earlier: first.t, t: last.t, place: first.place, room: first.room, agents,
      turns: run.map(({ line, opening }) => ({ agent: line.speaker, t: line.start, seq: line.s.seq, opening })),
      shown: links, attempts: attempts.map(a => ({ agent: a.agent, t: a.t, seq: a.seq, verb: a.requestedVerb ?? a.verb, ok: a.ok })) };
  }) };
}
