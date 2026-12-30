import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

/** Strongest documented access by anyone. The named listener may have heard less. */
export function normalSpeechHearing(s: SpeechEvent) {
  if (s.kind !== "say" || s.volume !== "normal") return null;
  if (!s.line) return "unknown";
  if (s.heardClear) return "clear";
  if (s.heardPartial) return "partialOnly";
  if (!s.hearingUnknown) return s.heardGist ? "voiceOnly" : "unheard";
  const bands = Object.values(s.heardBy ?? {});
  return bands.includes("pending") && !bands.includes("unknown") ? "unfinished" : "unknown";
}

type At = { t: number; seq?: number };
const before = (a: At, b: At) => a.t < b.t || (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

/** Context for reviewing a failed word-level contact. Only link the opposite
 * direction if that listener actually spoke to the speaker and the speaker
 * received the words in the prompt. Do not infer intent, attention or success. */
export function audienceContext(trace: BehaviorTrace, s: SpeechEvent, links: ReadonlyMap<string, readonly string[]>) {
  const to = s.to, inputs = s.line && links.get(s.line);
  const prior = to && inputs && trace.speech.findLast(e => e.kind === "say" && e.agent === to && e.to === s.agent
    && !!e.place && s.place === e.place && !!e.line && inputs.includes(e.line)
    && before(e, s) && s.t - e.t <= 12);
  const encounter = to && trace.state.findLast(e => e.kind === "encounter" && before(e, s) && s.t - e.t <= 5
    && ((e.agent === s.agent && e.withAgent === to) || (e.agent === to && e.withAgent === s.agent)));
  const moves = to ? trace.state.filter(e => (e.agent === to || e.agent === s.agent) && before(e, s)
    && (prior ? before(prior, e) : s.t - e.t <= 5) && ["spot", "go", "arrive"].includes(e.kind))
    .map(e => ({ agent: e.agent, t: e.t, clock: e.clock, kind: e.kind, place: e.place, spot: e.spot })) : [];
  const during = to ? trace.state.filter(e => (e.agent === to || e.agent === s.agent) && before(s, e)
    && (s.t === e.t || e.t < (s.endSec ?? s.t)) && ["spot", "go", "arrive"].includes(e.kind))
    .map(e => ({ agent: e.agent, t: e.t, clock: e.clock, kind: e.kind, place: e.place, spot: e.spot })) : [];
  const earlier = Math.min(s.t, prior ? prior.t : s.t, encounter ? encounter.t : s.t, ...moves.map(e => e.t));
  const heard = to ? s.heardBy?.[to] ?? null : null;
  const context = [
    prior && "heard a direct line from " + to + " " + (s.t - prior.t) + "s earlier",
    encounter && "encounter with " + to + " " + (s.t - encounter.t) + "s earlier",
    ...moves.map(e => e.agent + " " + (e.kind === "spot" ? "moved to " + e.spot : e.kind === "arrive" ? "arrived" : "left")),
    ...during.map(e => e.agent + " moved after onset at " + e.clock),
  ].filter(Boolean).join(", ");
  return { earlier, context, heard, moves, during, previous: prior ? { line: prior.line, t: prior.t, clock: prior.clock } : null,
    encounter: encounter ? { t: encounter.t, clock: encounter.clock, where: encounter.where } : null };
}
