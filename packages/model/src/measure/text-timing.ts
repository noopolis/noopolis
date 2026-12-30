import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent, TextDraft, TextPresentation } from "./behavior-types.ts";

const clean = (v: unknown) => typeof v === "string" ? v.trim() : "";
const number = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0;
type Moment = Pick<TextDraft, "agent" | "t" | "seq" | "clock" | "place">;

export function recordText(events: { textPresentations: TextPresentation[]; drafts: TextDraft[] }, e: Record<string, unknown>, at: Moment) {
  const kind = clean(e.kind), messageId = clean(e.messageId);
  if (at.agent && kind === "phone-presented" && (e.via === "prompt" || e.via === "read")) {
    events.textPresentations.push({
      agent: at.agent, t: at.t, seq: at.seq, clock: at.clock, messageId, from: clean(e.from), text: clean(e.text), via: e.via,
      ...(clean(e.readId) && { readId: clean(e.readId) }), ...(clean(e.sender) && { sender: clean(e.sender) }),
    });
  } else if (kind === "phone-draft" || kind === "phone-cancel") {
    events.drafts.push({ ...at, kind, messageId, to: clean(e.to), durationSec: number(e.durationSec),
      characters: number(e.characters), typingWpm: number(e.typingWpm) });
  }
}

const before = (a: { t: number; seq?: number }, b: { t: number; seq?: number }) =>
  a.t < b.t || (a.t === b.t && (a.seq ?? 0) < (b.seq ?? 0));

/** Check the simulator's declared duration. A typical human entry rate is
 * context for old recordings, never a constraint on spontaneous conversation. */
export function textTiming(trace: BehaviorTrace, sent: SpeechEvent[], verified: Set<string>) {
  const end = traceStart(trace) + trace.durationSec;
  const errors: { agent: string; clock: string; place: string; summary: string }[] = [];
  const starts = new Map<string, TextDraft>(), stopped = new Map<string, TextDraft>();
  const failed = new Set<string>();
  const flag = (e: Moment | SpeechEvent, id: string, reason: string) => {
    failed.add(id);
    errors.push({ agent: e.agent, clock: e.clock, place: e.place, summary: (id || "text") + " — " + reason });
  };
  for (const draft of trace.drafts ?? []) {
    const id = draft.messageId, map = draft.kind === "phone-draft" ? starts : stopped;
    if (!id || !draft.agent || !draft.to) flag(draft, id, "incomplete draft identity");
    if (map.has(id)) flag(draft, id, "duplicate draft event");
    else map.set(id, draft);
  }
  const messages = new Map(sent.map(e => [e.messageId, e]));
  for (const shown of trace.textPresentations ?? []) {
    const prior = starts.get(shown.messageId);
    if (prior && !messages.has(shown.messageId)) flag(prior, prior.messageId, "unsent draft presented as a message");
  }
  for (const [id, stop] of stopped) if (!starts.has(id)) flag(stop, id, "cancellation without a draft");
  for (const e of sent) if (e.composed && !starts.has(e.messageId ?? "")) flag(e, e.messageId ?? "", "send without a draft");
  const busy = new Map<string, TextDraft | SpeechEvent | null>();
  // A transport check can pass even if the sender claims success out loud
  // while still typing. Keep all opportunities, including unrelated talk.
  const pendingSpeech = [...starts].flatMap(([id, d]) => {
    const terminal = messages.get(id) ?? stopped.get(id);
    if (failed.has(id) || !d.agent || !d.to || terminal && (!before(d, terminal)
      || terminal.agent !== d.agent || terminal.to !== d.to)) return [];
    return trace.speech.filter(s => s.kind === "say" && s.agent === d.agent && before(d, s)
      && (!terminal || before(s, terminal))).map(s => {
      const prompt = trace.sense.findLast(w => w.agent === d.agent && before(d, w) && before(w, s));
      const reminder = !prompt?.promptRecorded ? null
        : /\b(?:you are typing a text to|your text to [^\n]+? is going out\.)/iu.test(prompt.text);
      // English review cues only. A reported action might refer to an earlier
      // message, or a person could simply be mistaken.
      const claim = /^(?:(?:well|yeah|yes|ok(?:ay)?|sure|yep|no)[,.! ]+)?(?:(?:i(?:['’]ve)?|we(?:['’]ve)?)[ ]+)?(?:(?:have|already|just)[ ]+)*(?:sent|told|texted|messaged|notified)\b/iu.test(s.text.trim())
        && !s.text.trim().endsWith("?");
      return { agent: d.agent, to: d.to, earlier: d.t, t: s.t, clock: s.clock, line: s.line, messageId: id,
        addressed: s.to ?? null, claim, reminder,
        terminal: terminal?.kind ?? null, terminalClock: terminal?.clock ?? null,
        secondsUntilOutcome: terminal ? terminal.t - s.t : null };
    });
  });
  const drafts = [...starts].map(([id, d]) => {
    const send = messages.get(id), cancel = stopped.get(id), terminal = send ?? cancel;
    const prior = busy.get(d.agent);
    if (prior !== undefined && (!prior || !before(prior, d))) flag(d, id, "overlapping drafts from one sender");
    busy.set(d.agent, terminal ?? null);
    if (!d.characters || !d.typingWpm || !d.durationSec || d.durationSec !== Math.ceil(d.characters * 12 / d.typingWpm)) {
      flag(d, id, "inconsistent typing duration");
    }
    if (send && cancel) flag(d, id, "cancelled text was sent");
    if (terminal && (!before(d, terminal) || terminal.agent !== d.agent || terminal.to !== d.to)) {
      flag(d, id, "wrong draft order or participants");
    }
    if (send && (send.t < d.t + d.durationSec || [...send.text].length !== d.characters)) {
      flag(d, id, "text sent before composition finished or length changed");
    }
    if (!terminal && d.t + d.durationSec < end && trace.simSecondsPerTick
      && d.t + Math.ceil(d.durationSec / trace.simSecondsPerTick) * trace.simSecondsPerTick < end) {
      flag(d, id, "no outcome by the last observed frame");
    }
    return { messageId: id, agent: d.agent, to: d.to, clock: d.clock, t: d.t, characters: d.characters,
      typingWpm: d.typingWpm, durationSec: d.durationSec, afterSec: terminal ? terminal.t - d.t : null,
      status: failed.has(id) ? "inconsistent" : send ? "sent" : cancel ? "cancelled" : "cutoff" };
  });
  // The first outgoing text after a verified display may be unrelated. Multiple
  // incoming texts before one send share a single opportunity. Keep the last.
  const seen = (trace.textPresentations ?? []).filter(e => verified.has(e.messageId) && !failed.has(e.messageId));
  const used = new Set<TextPresentation>();
  const returns = sent.flatMap(s => {
    if (!s.to || !s.messageId || failed.has(s.messageId)) return [];
    const incoming = seen.findLast(e => s.agent === e.agent && s.to === e.from && before(e, s));
    if (!incoming || used.has(incoming)) return [];
    used.add(incoming);
    const draft = starts.get(s.messageId), seconds = s.t - incoming.t, characters = [...s.text].length;
    return [{ earlier: incoming.t, t: s.t, clock: s.clock, agent: s.agent, to: s.to, messageId: s.messageId, characters, seconds,
      via: incoming.via, beganBeforeDisplay: draft ? before(draft, incoming) : null,
      startsAfterSec: draft ? draft.t - incoming.t : null, inSameTick: seconds === 0,
      impliedWpm: seconds > 0 ? Math.round(characters * 120 / seconds) / 10 : null }];
  });
  return { drafts, returns, pendingSpeech: pendingSpeech.filter(r => !failed.has(r.messageId)), errors, checked: drafts.filter(d => d.status === "sent" || d.status === "cancelled").length };
}
