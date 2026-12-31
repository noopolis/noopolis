import { formatClock } from "./trace-clock.ts";
import type { SpeechEvent } from "./behavior-types.ts";
import { phraseTokens } from "./phrase-reuse.ts";

export interface SpeechLink {
  agent: string;
  earlier: number;
  t: number;
  source: string | null;
  line: string | null;
}

// Compare the same six-word windows as phraseReuse. Return offsets into
// the original line so the observer can see case, punctuation and accents.
function parts(text: string) {
  const words = phraseTokens(text);
  const offsets = [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:[’']+[\p{L}\p{M}\p{N}]+)*/gu)];
  if (offsets.length !== words.length || words.length < 6) return;
  const windows = words.slice(5).map((_, i) => words.slice(i, i + 6).join(" "));
  return { text, offsets, windows };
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

/** Both source ids have to be unambiguous in the original audit.
 * These are two utterances, not a claim about anyone hearing them. */
function compareWording(r: SpeechLink, sources: ReadonlyMap<string | undefined, SpeechEvent>) {
  if (!r.source || !r.line || r.source === r.line) return;
  const earlier = sources.get(r.source), later = sources.get(r.line);
  if (!earlier || !later || earlier.kind !== "say" || later.kind !== "say" || earlier.t !== r.earlier || later.t !== r.t
    || earlier.agent !== r.agent || later.agent !== r.agent) return;
  const a = parts(earlier.text), b = parts(later.text);
  if (!a || !b) return;
  const first = highlight(r.source, a, new Set(b.windows)), last = highlight(r.line, b, new Set(a.windows));
  return first.spans.length && last.spans.length ? { first, last } : undefined;
}

export function timelinePair(sources: ReadonlyMap<string | undefined, SpeechEvent>, minute: (t: number) => number) {
  const point = (t: number) => ({ index: minute(t), clock: formatClock(t) });
  return (row: { earlier: number; t: number }, label: string, link?: SpeechLink) => ({
    ...(link && { wording: compareWording(link, sources) }),
    label, first: point(row.earlier), last: point(row.t),
  });
}
