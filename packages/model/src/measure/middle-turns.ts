import type { SpeechInterval } from "./conversation-timing.ts";

type Event = SpeechInterval & { estimatedSpeechSec?: number };
type End = number | null;
type Turn = { first: Event; last: Event; words: number; measured: End; modeled: End };
type Timing = "overlap" | "separate" | "margin" | "unresolved" | "unknown";

function timing(prior: End, here: Turn, until: End, following: number): Timing {
  if (prior === null || until === null) return "unknown";
  if (until <= here.first.start) return "unresolved";
  const gap = Math.min(here.first.start - prior, following - until);
  return gap < 0 ? "overlap" : gap >= 1 - 1e-9 ? "margin" : "separate";
}
const latest = (a: End, b: End): End => a === null || b === null ? null : Math.max(a, b);
const modeled = (e: Event) => e.estimatedSpeechSec !== undefined && Number.isFinite(e.estimatedSpeechSec) && e.estimatedSpeechSec > 0
  ? e.start + e.estimatedSpeechSec : null;
const counted = (words: number) => Number.isSafeInteger(words) && words > 0;

/** The middle contribution of A, B, A. Preserve intervening voices and the
 * latest end of all preceding speech in the channel. Units are seconds.
 * No annotation implies an addressee, an answer or comprehension. */
export function middleTurns(input: readonly Event[], joinWithinSec: number | null,
  links?: ReadonlyMap<string, readonly string[]>) {
  if (joinWithinSec !== null && (!Number.isFinite(joinWithinSec) || joinWithinSec < 0)) throw Error("Invalid join window");
  const rooms = new Map<string, Turn[]>();
  for (const e of input) {
    const group = rooms.get(e.room) ?? [], prior = group.at(-1);
    if (!e.speaker || !e.room || !Number.isFinite(e.start) || (prior && e.start < prior.last.start)
      || (e.end !== undefined && (!Number.isFinite(e.end) || e.end < e.start))) throw Error("Invalid turn order or location");
    if (prior && prior.first.speaker === e.speaker && joinWithinSec !== null && e.start - prior.last.start <= joinWithinSec) {
      prior.words += e.words ?? NaN;
      prior.last = e;
      prior.measured = latest(prior.measured, e.end ?? null);
      prior.modeled = latest(prior.modeled, modeled(e));
    } else group.push({ first: e, last: e, words: e.words ?? NaN, measured: e.end ?? null, modeled: modeled(e) });
    rooms.set(e.room, group);
  }
  const rows: {
    id?: string; room: string; agent: string; other: string; earlier: number; t: number; last: number; next: number;
    words: number; linked: boolean | null; recorded: Timing; modeled: Timing;
  }[] = [];
  for (const [room, group] of rooms) {
    let measured: End = -Infinity, estimated: End = -Infinity;
    for (let i = 1; i + 1 < group.length; i++) {
      const a = group[i - 1], b = group[i], c = group[i + 1];
      if (!a || !b || !c) continue;
      measured = latest(measured, a.measured);
      estimated = latest(estimated, a.modeled);
      if (a.last.speaker === b.first.speaker || a.last.speaker !== c.first.speaker
          || b.first.start - a.last.start > 30 || c.first.start - b.last.start > 30
          || ![a, b, c].every(t => counted(t.words))) continue;
      const linked = links && a.last.id && b.first.id && b.last.id && c.first.id
        ? !!links.get(b.first.id)?.includes(a.last.id) && !!links.get(c.first.id)?.includes(b.last.id) : null;
      rows.push({ ...(b.first.id && { id: b.first.id }), room, agent: b.first.speaker, other: a.last.speaker, earlier: a.last.start, t: b.first.start,
        last: b.last.start, next: c.first.start, words: b.words, linked,
        recorded: timing(measured, b, b.measured, c.first.start),
        modeled: timing(estimated, b, b.modeled, c.first.start) });
    }
  }
  rows.sort((a, b) => a.t - b.t);
  const tally = (set: typeof rows) => ({ n: set.length, brief: set.filter(r => r.words <= 3).length });
  const describe = (source: "recorded" | "modeled") => {
    const separate = rows.filter(r => r[source] === "margin" || r[source] === "separate");
    return { separate: tally(separate), linkedSeparate: tally(separate.filter(r => r.linked)),
      margin: tally(rows.filter(r => r[source] === "margin")), overlap: tally(rows.filter(r => r[source] === "overlap")),
      unresolved: tally(rows.filter(r => r[source] === "unresolved")), unknown: tally(rows.filter(r => r[source] === "unknown")) };
  };
  return { rows, joinWithinSec, all: tally(rows), linked: tally(rows.filter(r => r.linked)),
    recorded: describe("recorded"), modeled: describe("modeled") };
}
