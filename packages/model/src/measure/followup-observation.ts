import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, SpeechEvent } from "./behavior-types.ts";

const outside = /\b(?:I['’]ll|I will|I['’]m (?:going to|gonna)) (?:wait|stay|be|stand|meet you) (?:right )?(?:out front|outside)\b(?! (?:if|when|after|later|tomorrow|at \d))/iu;
const activity = (b: BodySpan) => !!(b.taskId || b.sleeping || b.activity && !/^(?:idle|wait|waiting|standing|none)$/iu.test(b.activity));
const later = (next: { t: number; seq?: number }, row: { t: number; seq?: number }) =>
  next.t > row.t || (next.t === row.t && (next.seq ?? 0) > (row.seq ?? 0));

/** Check only unqualified near-term references to waiting outside at a known site.
 * A walking speaker may mean a different destination. A doorway may be inside.
 * Retain the time spent outside rather than inferring that a meetup succeeded. */
export function outsidePlans(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, start = traceStart(trace), end = start + trace.durationSec;
  return trace.speech.flatMap(s => {
    if (s.kind === "post" || !s.text.split(/[.?!]+/u).some(sentence => outside.test(sentence)
        && !/\b(?:if|when|unless|later|after|tomorrow|tonight|until|at \d)\b/iu.test(sentence))) return [];
    const limit = Math.min(end, s.t + 300);
    let until = s.t, first: number | null = null, outsideSec = 0, stop = "gap";
    const prompts = trace.sense.filter(w => w.agent === s.agent && later(w, s) && w.t < limit);
    const spans = (trace.body?.spans ?? []).filter(b => b.agent === s.agent && start + b.end * step > s.t
      && start + b.begin * step < limit).sort((a, b) => a.begin - b.begin);
    for (const span of spans) {
      const at = start + span.begin * step;
      if (at > until) break;
      if (!s.place || s.place.startsWith("passing:") || (!span.place && s.t === until)) { stop = "unclear-destination"; break; }
      if (span.place !== s.place || span.activity === "walking") { stop = "departure"; break; }
      if (!span.room) break;
      const through = Math.min(start + span.end * step, limit);
      if (span.room === "outside" || span.zone === "outside") {
        first ??= until;
        outsideSec += through - until;
      }
      until = through;
      if (until >= limit) { stop = until === end ? "recording-ended" : "5-minutes"; break; }
    }
    const nextPrompt = prompts.find(w => w.t < until);
    return [{ agent: s.agent, to: s.to ?? "", place: s.place, t: s.t, clock: s.clock, until, observedSec: until - s.t,
      outsideSec, firstOutsideSec: first !== null ? first - s.t : null, nextPromptSec: nextPrompt ? nextPrompt.t - s.t : null, stop }];
  });
}

/** A conversational turn after choosing a new spot can displace the next physical decision.
 * Measure the subsequent wait for an opportunity to act. A silence or long dwell can be intentional.
 * Use observed turns and frames, independently of the scheduler's internal timers. */
export function conversationAfterMove(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, start = traceStart(trace), end = start + trace.durationSec;
  const rows = [];
  for (const move of trace.state) {
    if (move.kind !== "spot" || !move.agent || !move.place || !move.spot) continue;
    const agent = move.agent;
    const prompts = trace.sense.filter(w => w.agent === agent && later(w, move));
    const turn = prompts[0], next = prompts[1];
    if (!turn || !turn.heardLines?.length || turn.t - move.t > 30 || turn.place !== move.place) continue;
    const between = (e: { agent: string; t: number; seq?: number }) => e.agent === agent && later(e, turn) && (!next || later(next, e));
    const line: SpeechEvent | undefined = trace.speech.find(e => e.kind === "say" && between(e));
    if (!line || trace.action.some(e => between(e) && !["read", "say"].includes(e.verb))) continue;
    if (trace.state.some(e => e.agent === agent && later(e, move) && later(turn, e)
        && ["go", "arrive", "spot", "sleep"].includes(e.kind))) continue;
    const until = next?.t ?? end;
    const remaining = move.initial || !move.travelSec ? null : Math.max(0, move.t + move.travelSec - line.t);
    const spans = (trace.body?.spans ?? []).filter(b => b.agent === agent && start + b.end * step > line.t
      && start + b.begin * step < until).sort((a, b) => a.begin - b.begin);
    let through = line.t;
    for (const b of spans) {
      if (start + b.begin * step > through || b.place !== move.place || !b.room || activity(b)
          || ![b.zone, b.room].includes(move.room || move.spot)) break;
      through = Math.min(start + b.end * step, until);
    }
    const approachSec = Math.min(remaining ?? 0, through - line.t);
    rows.push({ agent, place: move.place, room: move.room, spot: move.spot, earlier: move.t, startClock: move.clock,
      remaining, approachSec,
      t: line.t, clock: line.clock, until, stillSec: through - line.t - approachSec, observedAfterSec: until - line.t,
      nextPromptSec: next ? until - line.t : null, censored: !next });
  }
  return rows;
}
