import type { BehaviorTrace } from "./behavior-types.ts";
import type { textEvidence } from "./text-evidence.ts";

const typeOf = (word: string) => {
  if (/^draw|^sketch/i.test(word)) return "drawing";
  if (/^video|^clip/i.test(word)) return "video";
  return "picture";
};
const media = /\b(?:drawing|sketch|photo(?:graph)?|pic(?:ture)?|image|video|clip)s?\b/giu;

/** Narrow English cue. A description on the text channel doesn't establish that a
 * file was attached. Other channels, metaphor and a different sender are possible. */
function claims(line: string) {
  const topics = new Set<string>();
  for (const clause of line.split(/(?<=[.?!;])\s*/u)) {
    if (/\?|\b(?:if|never|no|not|nothing|without)\b|n['’]t\b/iu.test(clause)) continue;
    for (const hit of clause.matchAll(media)) {
      const before = clause.slice(0, hit.index), after = clause.slice(hit.index + hit[0].length);
      if (/\b(?:sent|texted|forwarded|attached|shared)\s+(?:(?:me|us|you|him|her|them)\s+)?(?:(?:a|the|this|that|his|her|our|your|my|their|[\p{L}-]+['’]s)\s+)?$/iu.test(before)
          || /^\s+(?:(?:that|which)\s+)?[\p{L}-]+\s+(?:sent|texted|forwarded|attached|shared)\b/iu.test(after)) {
        topics.add(typeOf(hit[0]));
      }
    }
  }
  return topics;
}

export function mediaReferences(trace: BehaviorTrace, texts: ReturnType<typeof textEvidence>) {
  const verified = new Set(texts.records.filter(r => r.status === "presented").map(r => r.messageId));
  const messages = (trace.textPresentations ?? []).filter(e => verified.has(e.messageId));
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind !== "say") continue;
    for (const topic of claims(s.text)) {
      const message = messages.findLast(m => m.agent === s.agent && s.t - m.t <= 300
        && (m.t < s.t || (m.t === s.t && m.seq < (s.seq ?? 0))) && m.text.match(media)?.some(w => typeOf(w) === topic));
      if (message) rows.push({ earlier: message.t, t: s.t, clock: s.clock, agent: s.agent, to: s.to, text: s.text, topic,
        from: message.from, message: message.text, presentedAt: message.clock, afterSec: s.t - message.t });
    }
  }
  return rows;
}
