import type { BehaviorTrace, BodySpan, SpeechEvent } from "./behavior-types.ts";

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

// The final orientation is the speaker's observation, not proof of anyone's
// hearing. Use only the structured suffix, never dialogue or a missing list.
export function rangeNotice(row: string) {
  const m = /^Now at .+?\. (Awake and in sight within speaking range: .+\.|No one awake in sight within speaking range\. Distant contacts need a message\.)(?: (?:Voices overlap|Someone is still talking)\. You can wait to listen, interject briefly, or carry on\.)?$/u.exec(row);
  return m?.[1] ? m[1].startsWith("No one") ? "none" : "nearby" : "unknown";
}

export function speakerObservation(trace: BehaviorTrace, s: SpeechEvent) {
  const wake = trace.sense.findLast(w => w.agent === s.agent && w.t === s.t && before(w, s));
  if (!wake?.promptRecorded) return "unknown";
  const rows = wake.text.split("\n");
  if (wake.waitClock && /^Earlier you chose to wait (?:until \d\d:\d\d(?: tomorrow)?\.|for \d+s\. (?:\d+s left|Time is up)\.)$/u.test(rows.at(-1) ?? "")) rows.pop();
  return rangeNotice(rows.at(-1) ?? "");
}

/** Context for reviewing a failed word-level contact. Only link the opposite
 * direction if that listener actually spoke to the speaker and the speaker
 * received the words in the prompt. Do not infer intent, attention or success. */
export function audienceContext(trace: BehaviorTrace, s: SpeechEvent, links: ReadonlyMap<string, readonly string[]>,
  notice: ReturnType<typeof speakerObservation>) {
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
    notice === "none" ? "prompt showed nobody in range" : notice === "nearby" && "prompt listed someone in range",
    prior && "heard a direct line from " + to + " " + (s.t - prior.t) + "s earlier",
    encounter && "encounter with " + to + " " + (s.t - encounter.t) + "s earlier",
    ...moves.map(e => e.agent + " " + (e.kind === "spot" ? "moved to " + e.spot : e.kind === "arrive" ? "arrived" : "left")),
    ...during.map(e => e.agent + " moved after onset at " + e.clock),
  ].filter(Boolean).join(", ");
  return { earlier, context, heard, moves, during, previous: prior ? { line: prior.line, t: prior.t, clock: prior.clock } : null,
    encounter: encounter ? { t: encounter.t, clock: encounter.clock, where: encounter.where } : null };
}

/** Compare the explicit addressee with recorded positions. Place boundaries
 * describe the scene, and only the hearing receipts tell us who heard words. */
export function addressedPlaces(trace: BehaviorTrace, speech: readonly SpeechEvent[] = trace.speech) {
  const bodies = new Map<string, BodySpan[]>();
  for (const span of trace.body?.spans ?? []) {
    const spans = bodies.get(span.agent);
    if (spans) spans.push(span);
    else bodies.set(span.agent, [span]);
  }
  const stable = (id: string, tick: number) => {
    if (tick < 1 || !Number.isSafeInteger(tick) || tick + 1 >= (trace.body?.frames ?? 0)) return;
    const spans = bodies.get(id);
    if (!spans) return;
    let previous;
    for (let frame = tick - 1; frame <= tick + 1; frame++) {
      const body = spans.find(s => s.begin <= frame && frame < s.end);
      if (!body?.place || body.activity === "walking" || (previous &&
        (body.place !== previous.place || body.room !== previous.room || body.sleeping !== previous.sleeping))) return;
      previous = body;
    }
    return previous;
  };
  const rows = [];
  for (const s of speech) {
    if (s.kind !== "say" || !s.to || s.to === s.agent) continue;
    const speaker = s.recordedTick === undefined ? undefined : stable(s.agent, s.recordedTick);
    const target = s.recordedTick === undefined ? undefined : stable(s.to, s.recordedTick);
    const location = !speaker || !target || speaker.place !== s.place ? "uncertain"
      : target.place !== speaker.place ? "elsewhere" : "same place";
    const band = s.heardBy?.[s.to];
    const access = !s.line || band === "unknown" || band === "pending" || (!band && s.hearingUnknown) ? "unknown"
      : band === "clear" || band === "partial" ? "words" : "no words";
    const bystander = Object.entries(s.heardBy ?? {}).some(([id, how]) =>
      id !== s.to && id !== s.agent && (how === "clear" || how === "partial"));
    rows.push({ agent: s.agent, to: s.to, t: s.t, earlier: s.t, clock: s.clock, line: s.line ?? null, location, access, bystander });
  }
  const elsewhere = rows.filter(r => r.location === "elsewhere");
  return { rows, summary: { addressed: rows.length, uncertain: rows.filter(r => r.location === "uncertain").length,
    elsewhere: elsewhere.length, elsewhereUnknown: elsewhere.filter(r => r.access === "unknown").length,
    elsewhereWithWords: elsewhere.filter(r => r.access === "words").length,
    elsewhereOnlyBystander: elsewhere.filter(r => r.access === "no words" && r.bystander).length } };
}
