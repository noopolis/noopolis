import { formatClock } from "./trace-clock.ts";
import type { SpeechEvent } from "./behavior-types.ts";
import { workPhrases } from "./work-phrases.ts";
import { futures } from "./first-person-reuse.ts";
import { phraseTokens } from "./phrase-reuse.ts";

export interface SpeechLink {
  agent: string;
  from?: string;
  earlier: number;
  t: number;
  source: string | null;
  line: string | null;
  future?: "brief" | "phrase";
}

// Compare the same six-word windows as phraseReuse. Return offsets into
// the original line so the observer can see case, punctuation and accents.
function parts(text: string) {
  const words = phraseTokens(text);
  const offsets = [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:[’']+[\p{L}\p{M}\p{N}]+)*/gu)];
  if (offsets.length !== words.length) return;
  const windows = words.slice(5).map((_, i) => words.slice(i, i + 6).join(" "));
  return { text, words, offsets, windows };
}

function highlight(line: string, source: NonNullable<ReturnType<typeof parts>>, other: Set<string>) {
  const spans: { start: number; end: number }[] = [];
  for (const [i, phrase] of source.windows.entries()) {
    if (!other.has(phrase)) continue;
    const first = source.offsets[i], last = source.offsets[i + 5];
    if (!first || !last) continue;
    const end = last.index + last[0].length;
    const prior = spans.at(-1);
    if (prior && first.index < prior.end) prior.end = end;
    else spans.push({ start: first.index, end });
  }
  return { line, text: source.text, spans };
}

// These two spans can have different lengths and wording. Keep the
// first-person subject and intervening words visible on each side.
function futureHighlight(rule: NonNullable<SpeechLink["future"]>, line: string, source: NonNullable<ReturnType<typeof parts>>, other: string) {
  const parse = (text: string) => rule === "phrase" ? workPhrases(text) : futures(text, "work");
  const opposite = parse(other);
  const spans: { start: number; end: number }[] = [];
  const phrases = [...parse(source.text)].flatMap(([key, text]) => opposite.has(key) ? text : []);
  for (const [i, first] of source.offsets.entries()) {
    for (const phrase of phrases) {
      const count = phrase.split(" ").length;
      const last = source.offsets[i + count - 1];
      if (!last || source.words.slice(i, i + count).join(" ") !== phrase) continue;
      if (!/^(?:i(?:['’](?:ll|m))?|we(?:['’]ll)?|let['’]s|before|after|while|once)$/iu.test(first[0])) continue;
      const end = last.index + last[0].length, prior = spans.at(-1);
      if (prior && first.index < prior.end) prior.end = Math.max(prior.end, end);
      else spans.push({ start: first.index, end });
    }
  }
  return { line, text: source.text, spans };
}

/** Both source ids have to be unambiguous in the original audit.
 * These are two utterances, not a claim about anyone hearing them. */
function compareWording(r: SpeechLink, sources: ReadonlyMap<string | undefined, SpeechEvent>) {
  if (!r.source || !r.line || r.source === r.line) return;
  const earlier = sources.get(r.source), later = sources.get(r.line);
  if (!earlier || !later || earlier.kind !== "say" || later.kind !== "say" || earlier.t !== r.earlier || later.t !== r.t
    || earlier.agent !== (r.from ?? r.agent) || later.agent !== r.agent) return;
  if (r.from !== undefined && (r.future !== "phrase" || !r.from || r.from === r.agent || !earlier.room
    || earlier.room !== later.room || !earlier.place || earlier.place !== later.place)) return;
  const a = parts(earlier.text), b = parts(later.text);
  if (!a || !b) return;
  const first = r.future ? futureHighlight(r.future, r.source, a, b.text) : highlight(r.source, a, new Set(b.windows));
  const last = r.future ? futureHighlight(r.future, r.line, b, a.text) : highlight(r.line, b, new Set(a.windows));
  return first.spans.length && last.spans.length ? { first, last, ...(r.future && { future: r.future }) } : undefined;
}

export function timelinePair(sources: ReadonlyMap<string | undefined, SpeechEvent>, minute: (t: number) => number) {
  const point = (t: number) => ({ index: minute(t), clock: formatClock(t) });
  return (row: { earlier: number; t: number }, label: string, link?: SpeechLink) => ({
    ...(link && { wording: compareWording(link, sources) }),
    label, first: point(row.earlier), last: point(row.t),
  });
}
