import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import { spokenWords } from "./conversation-timing.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import type { ContextLine } from "./reply-pairs.ts";

const normalize = (s: string) => s.toLowerCase().normalize("NFC").replace(/['’]/gu, "")
  .replace(/[^\p{L}\p{N}\uFFFC]+/gu, " ").trim();

function forms(text: string) {
  const greeting = /^(?:(?:good )?(?:morning|afternoon|evening)|hi|hello|buen día|buenos días|buenas tardes|hola)(?: |$)/u
    .exec(normalize(text))?.[0].trim().replace(/^good /u, "");
  // "How's Sam?" can recur as "How is Sam doing today?" A single
  // shared subject or a generic "how are" is not enough.
  const questions = (text.match(/[^.!?？]+[?？]/gu) ?? []).map(s => {
    const clause = normalize(s).replace(/^how is /u, "hows ");
    return clause.startsWith("hows ") ? clause.replace(/ (?:doing(?: today)?|today)$/u, "") : clause;
  }).filter(s => s.includes(" "));
  return { greeting, questions };
}

/** Preserve speaker and target where known. Dinner transcripts have no
 * targets, so they can only test whether the same speaker reused words.
 * Return the most recent match of each kind, including across rooms. */
export function openingReuse<T extends ContextLine & { listener?: string }>(lines: readonly T[]) {
  const previous = new Map<string, T>();
  const rows: { first: T; next: T; matched: string; kind: "question" | "greeting" }[] = [];
  let greetings = 0, questions = 0;
  for (const next of lines) {
    const f = forms(next.text);
    function check(kind: "question" | "greeting", values: string[]) {
      let first: T | undefined, matched = "";
      for (const value of new Set(values)) {
        const key = JSON.stringify([next.speaker, next.listener, kind, value]);
        const old = previous.get(key);
        previous.set(key, next);
        if (old && next.start > old.start && next.start - old.start <= 3600 && (!first || first.start < old.start)) { first = old; matched = value; }
      }
      if (first) rows.push({ first, next, matched, kind });
    }
    if (f.greeting) { greetings++; check("greeting", [f.greeting]); }
    if (f.questions.length) { questions++; check("question", f.questions); }
  }
  return { greetings, questions, rows };
}

/** Preserve gaps inside a masked phrase. Deleting a gap can join
 * disconnected fragments, and a literal "missing" can be spoken too. */
export function openingShown(kind: string, matched: string, words: string, masked: boolean) {
  const visible = forms(masked ? words.replace(/\.{3}|…/gu, " \uFFFC ") : words);
  return kind === "greeting" ? visible.greeting === matched : visible.questions.includes(matched);
}

type Time = { t: number; seq?: number | undefined };
const before = (a: Time, b: Time) => a.t < b.t || (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

/** A surviving fragment and the full line heard by an observer are
 * different evidence. Do not count a delayed cue as available for a
 * decision already made or infer that a reply addressed the question. */
export function repeatedOpenings(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>, links: ReadonlyMap<string, readonly string[]>) {
  const ids = new Set<string>(), ambiguous = new Set<string>();
  const spoken = trace.speech.filter(s => s.kind === "say");
  for (const s of spoken) if (s.line) {
    if (ids.has(s.line)) ambiguous.add(s.line);
    ids.add(s.line);
  }
  const directed = spoken.flatMap(s => !s.to || s.to === s.agent ? [] :
    [{ speaker: s.agent, listener: s.to, room: s.place, start: s.t, text: s.text, s }]);
  const { questions, greetings, rows } = openingReuse(directed);
  function exposure(s: SpeechEvent, to: string, until?: Time, opening?: { matched: string; kind: string }) {
    const band = s.heardBy?.[to] ?? "unknown", receipt = s.receipts?.[to];
    const cue = s.line && !ambiguous.has(s.line) && !receipt?.invalid && (band === "clear" || band === "partial")
      ? prompts.rows.find(r => r.status === "verified" && r.line === s.line && r.agent === to
        && before(s, r) && (!until || before(r, until))) : undefined;
    const words = band === "clear" ? s.text : receipt?.words;
    const formShown = cue && words && opening ? openingShown(opening.kind, opening.matched, words, band === "partial") : null;
    return { band, shown: cue?.clock ?? null, formShown, as: cue ? receipt?.as ?? null : null, shownWords: cue && words ? spokenWords(words) : null, spokenWords: s.words };
  }
  const evidence = rows.map(({ first, next, kind, matched }) => {
    const { s: q, listener: to, speaker: agent } = first, { s } = next;
    const reply = q.line && !ambiguous.has(q.line) ? spoken.find(r => r.agent === to && r.to === agent && r.line && !ambiguous.has(r.line)
      && before(q, r) && before(r, s) && r.t - q.t <= 30 && q.line && links.get(r.line)?.includes(q.line)) : undefined;
    return { earlier: q.t, t: s.t, clock: s.clock, agent, to, kind, first: q.line ?? null, next: s.line ?? null,
      firstAt: q.clock, from: q.place, place: s.place, opening: exposure(q, to, reply ?? s, { kind, matched }), repeat: exposure(s, to, undefined, { kind, matched }),
      reply: reply ? { line: reply.line, at: reply.clock, ...exposure(reply, agent, s) } : null };
  });
  return { questions, greetings, rows: evidence };
}
