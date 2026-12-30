import { spokenWords } from "./conversation-timing.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import { promptEvidence } from "./hearing-evidence.ts";

// Allow the entire sampling interval, including when both observations
// have the same clock. The pace is a lower bound under this grid, not
// an estimate of pronunciation speed or a universal maximum.
export function minimumPace(words: number, elapsedSec: number, step: number | undefined) {
  return words > 0 && elapsedSec >= 0 && step && step > 0 ? 60 * words / (elapsedSec + step) : null;
}

/** Earliest possible position of the last word delivered. A single mask
 * can hide many words. Repeated tokens take their earliest matching position. */
export function throughWord(text: string, caught: string) {
  if (text === caught) return spokenWords(text);
  const original = text.split(/\s+/u);
  let index = 0, position = 0;
  for (const token of caught.split(/\s+/u)) {
    if (!token || token === "..." || token === "…") continue;
    const found = original.indexOf(token, index);
    if (found === -1) return null;
    index = found + 1;
    if (spokenWords(token)) position = spokenWords(original.slice(0, index).join(" "));
  }
  return position || null;
}

const heard = (s: SpeechEvent, id: string) => {
  const band = s.heardBy?.[id];
  return band === "clear" ? s.text : band === "partial" ? s.receipts?.[id]?.words : undefined;
};
const rendered = (s: SpeechEvent, id: string, words: string) =>
  (s.heardBy?.[id] === "partial" ? "(partly heard) " : "") + "said: “" + words + "”";

/** First opportunity to see the words, even without an addressee or a reply.
 * Keep exact old-format quote matches separate from verified ID-bearing
 * prompts. No inference from proximity, subsequent speech or paraphrases. */
export function wordAccess(trace: BehaviorTrace, prompts = promptEvidence(trace)) {
  const spoken = trace.speech.filter(s => s.kind === "say" && s.line);
  const unique = new Map<string, SpeechEvent | null>();
  const index = new Map<string, Map<string, SpeechEvent | null>>();
  for (const s of spoken) {
    if (!s.line) continue;
    unique.set(s.line, unique.has(s.line) ? null : s);
    for (const id of Object.keys(s.heardBy ?? {})) {
      const words = heard(s, id);
      if (!words) continue;
      const byQuote = index.get(id) ?? new Map<string, SpeechEvent | null>();
      const key = rendered(s, id, words);
      byQuote.set(key, byQuote.has(key) ? null : s);
      index.set(id, byQuote);
    }
  }
  const eligible = spoken.reduce((n, s) => n + (s.line && unique.get(s.line)
    ? Object.keys(s.heardBy ?? {}).filter(id => !!heard(s, id)).length : 0), 0);
  const verified = new Set(prompts.rows.filter(p => p.status === "verified").map(p => JSON.stringify([p.agent, p.seq, p.t, p.line])));
  const found = new Set<string>();
  const rows = [];
  for (const w of trace.sense) {
    if (!w.promptRecorded) continue;
    const sources = w.heardLines ? w.heardLines.flatMap(id => {
      const s = unique.get(id);
      return s && verified.has(JSON.stringify([w.agent, w.seq, w.t, id])) ? [s] : [];
    }) : [...w.text.matchAll(/(?:\(partly heard\) )?\bsaid: “[^”\n]+”/gu)].flatMap(([quote]) => {
      const s = index.get(w.agent)?.get(quote);
      return s?.line && unique.get(s.line) === s ? [s] : [];
    });
    for (const s of sources) {
      if (s.t > w.t || (s.t === w.t && (s.seq ?? Infinity) >= (w.seq ?? 0))) continue;
      const key = JSON.stringify([s.line, w.agent]);
      if (found.has(key)) continue;
      const words = heard(s, w.agent);
      if (!words) continue;
      const position = throughWord(s.text, words);
      if (!position) continue;
      found.add(key);
      const elapsedSec = w.t - s.t, pace = minimumPace(position, elapsedSec, trace.simSecondsPerTick);
      rows.push({ agent: w.agent, from: s.agent, earlier: s.t, t: w.t, clock: w.clock, line: s.line,
        match: w.heardLines ? "verified" : "quote", band: s.heardBy?.[w.agent], addressed: s.to === w.agent,
        position, fullLength: s.words, elapsedSec, minimumWpm: pace, atEnd: position === s.words });
    }
  }
  return { rows, eligible, checked: rows.filter(r => r.minimumWpm !== null).length, verified: rows.filter(r => r.match === "verified").length,
    over240: rows.filter(r => (r.minimumWpm ?? 0) > 240).length, over300: rows.filter(r => (r.minimumWpm ?? 0) > 300).length,
    over360: rows.filter(r => (r.minimumWpm ?? 0) > 360).length };
}
