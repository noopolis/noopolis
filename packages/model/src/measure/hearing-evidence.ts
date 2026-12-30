import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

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
export function indexHearing(events: readonly Raw[]) {
  const index = new Map<string, Map<string, Raw>>();
  for (const e of events) {
    if (e.kind !== "heard" || !chars(e.line) || !chars(e.agent)) continue;
    const people = index.get(chars(e.line)) ?? new Map<string, Raw>();
    people.set(chars(e.agent), e);
    index.set(chars(e.line), people);
  }
  return (line: string, speaker: string, text: string) => {
    const heardBy = new Map<string, string>(), called: string[] = [];
    const receipts = new Map<string, { words?: string; as?: string; invalid?: boolean; masked?: boolean }>();
    for (const [person, e] of index.get(line) ?? []) {
      if (person === speaker) continue;
      const raw = chars(e.band);
      const caught = typeof e.text === "string" ? e.text : raw === "clear" ? text : undefined;
      const voice = raw === "gist" || e.voiceOnly === true;
      const masked = !voice && caught !== undefined && !/[\p{L}\p{N}]/u.test(caught);
      const invalid = !voice && !masked && caught !== undefined &&
        (raw === "clear" ? caught !== text : raw === "partial" && !possibleMask(text, caught));
      const band = voice || masked ? "gist" : invalid || caught === undefined || (raw !== "clear" && raw !== "partial") ? "unknown" : raw;
      if (e.called === true) called.push(person);
      heardBy.set(person, band);
      receipts.set(person, { ...(band === "partial" && caught && { words: caught }),
        ...(chars(e.as) && { as: chars(e.as) }), ...(masked && { masked }), ...(invalid && { invalid }) });
    }
    const bands = [...heardBy.values()];
    return { line, called, heardBy: Object.fromEntries(heardBy), receipts: Object.fromEntries(receipts),
      heardClear: bands.filter(b => b === "clear").length, heardPartial: bands.filter(b => b === "partial").length,
      heardGist: bands.filter(b => b === "gist").length, hearingUnknown: bands.includes("unknown") };
  };
}

const heardWords = (s: SpeechEvent, person: string) =>
  s.heardBy?.[person] === "clear" ? s.text : s.receipts?.[person]?.words;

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
  for (const w of trace.sense) {
    let after = 0;
    const seen = new Set<string>();
    for (const id of w.heardLines ?? []) {
      const s = lines.get(id), words = s && heardWords(s, w.agent), band = s?.heardBy?.[w.agent];
      const as = s?.receipts?.[w.agent]?.as;
      const prefix = (as ? as + " " : "") + (band === "partial" ? "(partly heard) " : "") + "said: ";
      const quote = prefix + "“" + words + "”";
      let offset = words ? w.text.indexOf(quote, after) : -1;
      while (offset > 0 && as && /[\p{L}\p{N}]/u.test(w.text[offset - 1] ?? "")) offset = w.text.indexOf(quote, offset + 1);
      const status = !s || !band || band === "gist" || seen.has(id) ? "unsupported"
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
