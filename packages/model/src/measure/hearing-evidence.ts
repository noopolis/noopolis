import type { BehaviorTrace, SenseEvent, SpeechEvent } from "./behavior-types.ts";

type Raw = Record<string, unknown>;
const chars = (s: unknown) => typeof s === "string" ? s : "";
const tokens = (s: string) => s.split(/\s+/u).filter(Boolean);

/** Only expose masks that could actually have been produced from this utterance. */
function possibleMask(spoken: string, caught: string) {
  const source = tokens(spoken);
  let next = 0;
  for (const word of tokens(caught)) {
    if (word === "...") continue;
    const i = source.indexOf(word, next);
    if (i < 0) return false;
    next = i + 1;
  }
  return true;
}

/** Keep acoustic presence separate from evidence of words, including old traces in
 * which a partial acoustic band allowed every word to be masked. */
export function indexHearing(events: readonly Raw[], step?: number) {
  const index = new Map<string, Map<string, Raw>>();
  for (const [indexInLog, e] of events.entries()) {
    if ((e.kind !== "heard" && e.kind !== "listening") || !chars(e.line) || !chars(e.agent)) continue;
    const people = index.get(chars(e.line)) ?? new Map<string, Raw>();
    const person = chars(e.agent);
    if (e.kind === "heard" || !people.has(person)) {
      const timed = people.get(person)?.kind === "listening";
      people.set(person, timed ? { ...e, receivedSeq: indexInLog + 1 } : e);
    }
    index.set(chars(e.line), people);
  }
  return (line: string, speaker: string, text: string, tick?: number, estimate?: number) => {
    const heardBy = new Map<string, string>(), called: string[] = [];
    const receipts = new Map<string, NonNullable<SpeechEvent["receipts"]>[string]>();
    for (const [person, e] of index.get(line) ?? []) {
      if (person === speaker) continue;
      if (e.kind === "listening") { heardBy.set(person, "pending"); continue; }
      const raw = chars(e.band);
      const caught = typeof e.text === "string" ? e.text : raw === "clear" ? text : undefined;
      const voice = raw === "gist" || e.voiceOnly === true;
      const masked = !voice && caught !== undefined && !/[\p{L}\p{N}]/u.test(caught);
      const cut = e.interrupted === true && step && tick !== undefined && typeof e.tick === "number" ? (e.tick - tick) * step : 0;
      const early = cut > 0 && estimate !== undefined && cut < estimate;
      const possible = early ? tokens(text).slice(0, Math.floor(tokens(text).length * cut / estimate)).join(" ") : text;
      const invalid = !voice && !masked && caught !== undefined &&
        (raw === "clear" ? caught !== text || early : raw === "partial" && !possibleMask(possible, caught));
      const band = voice || masked ? "gist" : invalid || caught === undefined || (raw !== "clear" && raw !== "partial") ? "unknown" : raw;
      if (e.called === true) called.push(person);
      heardBy.set(person, band);
      receipts.set(person, { ...(band === "partial" && caught && { words: caught }),
        ...(typeof e.receivedSeq === "number" && { receivedSeq: e.receivedSeq,
          ...(step && tick !== undefined && typeof e.tick === "number" && e.tick >= tick && { receivedAfterSec: (e.tick - tick) * step }) }),
        ...(early && band === "partial" && { interruptedAfterSec: cut }),
        ...(chars(e.as) && { as: chars(e.as) }), ...(masked && { masked }), ...(invalid && { invalid }) });
    }
    const bands = [...heardBy.values()];
    return { line, called, heardBy: Object.fromEntries(heardBy), receipts: Object.fromEntries(receipts),
      heardClear: bands.filter(b => b === "clear").length, heardPartial: bands.filter(b => b === "partial").length,
      heardGist: bands.filter(b => b === "gist").length, hearingUnknown: bands.includes("unknown") || bands.includes("pending") };
  };
}

/** A partial receipt can end before the speaker finishes. Never use a truncated duration for
 * the speaker or any other listener. */
export const availableTo = (s: SpeechEvent, agent: string) => {
  const cut = s.receipts?.[agent]?.interruptedAfterSec;
  return cut !== undefined ? s.t + cut : s.endSec ?? s.t + (s.estimatedSpeechSec ?? 0);
};

const heardWords = (s: SpeechEvent, person: string) =>
  s.heardBy?.[person] === "clear" ? s.text : s.receipts?.[person]?.words;

export function beforeReceipt(w: Pick<SenseEvent, "agent" | "seq">, s: SpeechEvent) {
  const receipt = s.receipts?.[w.agent]?.receivedSeq;
  return w.seq !== undefined && receipt !== undefined && w.seq <= receipt;
}

/** An omitted ID can hide an early quotation. Check only unambiguous,
 * attributed cues in the wake format. A prior use of the same words, a quote
 * nested inside other text, or a legacy wake without cue IDs is inconclusive. */
function earlyQuotes(lines: Iterable<SpeechEvent>) {
  const byListener = new Map<string, { s: SpeechEvent; text: string }[]>();
  const first = new Set<string>();
  for (const s of lines) {
    if (!s.line || !s.text) continue;
    const key = JSON.stringify([s.agent, s.text]);
    if (first.has(key)) continue;
    first.add(key);
    for (const [agent, r] of Object.entries(s.receipts ?? {})) {
      if (!r.as) continue;
      const list = byListener.get(agent) ?? [];
      const full = r.as + " said: “" + s.text + "”";
      list.push({ s, text: full });
      if (r.words) list.push({ s, text: r.as + " (partly heard) said: “" + r.words + "”" });
      byListener.set(agent, list);
    }
  }
  return (w: SenseEvent) => {
    if (!w.heardLines || !w.text.includes("said: “")) return [];
    const rows = w.text.split("\n").map(row => row.replace(/^(?:New: )?(?:Earlier, )?/u, ""));
    return (byListener.get(w.agent) ?? []).filter(({ s, text }) =>
      s.line && !w.heardLines?.includes(s.line) && s.t <= w.t
      && (w.t < availableTo(s, w.agent) || beforeReceipt(w, s))
      && rows.some(row => row === text || row.startsWith(text + " ")));
  };
}

/** A line id identifies the intended delivery. Verify the actual rendered cue, in order,
 * allowing repeated words only when the corresponding quote occurs again. No prompt text leaves here. */
export function promptEvidence(trace: BehaviorTrace) {
  const lines = new Map<string, SpeechEvent>();
  const errors: { clock: string; agent: string; place: string; summary: string }[] = [];
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind !== "say" || !s.line) continue;
    if (lines.has(s.line)) errors.push({ clock: s.clock, place: s.place, agent: s.agent, summary: "duplicate spoken line " + s.line });
    lines.set(s.line, s);
    for (const [person, r] of Object.entries(s.receipts ?? {})) if (r.invalid) {
      errors.push({ clock: s.clock, place: s.place, agent: person, summary: "words incompatible with " + s.line });
    }
  }
  const unlisted = earlyQuotes(lines.values());
  for (const w of trace.sense) {
    for (const { s } of unlisted(w)) errors.push({ clock: w.clock, place: w.place, agent: w.agent,
      summary: s.line + " unlisted spoken cue before receipt" });
    let after = 0;
    const seen = new Set<string>();
    for (const id of w.heardLines ?? []) {
      const s = lines.get(id), words = s && heardWords(s, w.agent), band = s?.heardBy?.[w.agent];
      const as = s?.receipts?.[w.agent]?.as;
      const prefix = (as ? as + " " : "") + (band === "partial" ? "(partly heard) " : "") + "said: ";
      const quote = prefix + "“" + words + "”";
      let offset = words ? w.text.indexOf(quote, after) : -1;
      while (offset > 0 && as && /[\p{L}\p{N}]/u.test(w.text[offset - 1] ?? "")) offset = w.text.indexOf(quote, offset + 1);
      const outOfOrder = s && beforeReceipt(w, s);
      const status = outOfOrder || !s || !band || band === "gist" || band === "pending" || seen.has(id) ? "unsupported"
        : !words || (!w.text && !w.promptRecorded) ? "unknown" : offset < 0 ? "mismatch" : "verified";
      if (status === "verified") after = offset + quote.length;
      if (status === "unsupported" || status === "mismatch") {
        errors.push({ clock: w.clock, place: w.place, agent: w.agent, summary: id + " prompt content " + status });
      }
      seen.add(id);
      rows.push({ line: id, agent: w.agent, clock: w.clock, seq: w.seq, t: w.t, status });
    }
  }
  return { rows, errors, verified: rows.filter(r => r.status === "verified").length,
    unknown: rows.filter(r => r.status === "unknown").length };
}
