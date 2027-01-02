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
  const topics = new Set<ReturnType<typeof typeOf>>();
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

const assets = /\b(?:drawings?|sketch(?:es)?|photo(?:graph)?s?|pics?|pictures?|images?|videos?|clips?|documents?|files?|pdfs?|worksheets?|sheets?)\b/giu;
const kind = (word: string) => /^(?:document|file|pdf|(?:work)?sheet)/iu.test(word) ? "document" : typeOf(word);

function offering(line: string) {
  for (const clause of line.split(/(?<=[.?!;])\s*/u)) {
    if (/\?|\b(?:if|never|not|without|no|later|tomorrow|will|gonna|can|could|should)\b|n['’]t\b|['’]ll\b/iu.test(clause)) continue;
    for (const hit of clause.matchAll(assets)) {
      const left = clause.slice(0, hit.index);
      if (/(?:^|[,:\u2014–-]\s*|\b(?:hi|hey)\s+\p{L}+\s+)(?:here(?:['’]s| are| is)|(?:(?:i['’]m|i am|we['’]re|we are) )?(?:sending|attaching|forwarding|sharing))\s+(?:(?:you|the|an?|his|her|this|that|my|our|their|these|those|some|[\p{L}-]+['’]s)\s+){0,3}$/iu.test(left.trimStart()))
        return kind(hit[0]);
    }
  }
  return null;
}

function shortConfirmation(line: string) {
  return /^(?:(?:already|just|okay|yes|yeah)[,.\s]+)?(?:i(?:['’]ve| have)?\s+)?(?:already\s+|just\s+)?(?:sent|forwarded|texted|shared)(?:\s+(?:it|them|that))?(?=\s+to\b|[.,!…]|$)/iu.test(line.trim());
}

/** Human review candidates on a words-only channel. Distinguish the sender's
 * wording at send time from later speech. A terse "sent" may be entirely
 * accurate about the words, and the person may have used another device. */
export function outgoingMedia(trace: BehaviorTrace, texts: ReturnType<typeof textEvidence>) {
  const verified = new Set(texts.records.filter(r => r.status === "presented").map(r => r.messageId));
  const rows = [];
  for (const [index, s] of trace.speech.entries()) {
    if (s.kind !== "phone") continue;
    const topics = [...new Set((s.text.match(assets) ?? []).map(kind))];
    if (!topics.length) continue;
    const reports = [];
    for (let i = index + 1; i < trace.speech.length; i++) {
      const next = trace.speech[i];
      if (!next || next.t - s.t > 300) break;
      if (next.agent !== s.agent) continue;
      if (next.kind === "phone") break;
      if (next.kind !== "say") continue;
      const explicit = [...claims(next.text)].find(x => topics.includes(x));
      if (explicit || shortConfirmation(next.text)) reports.push({ earlier: s.t, t: next.t, clock: next.clock,
        afterSec: next.t - s.t, to: next.to, reference: explicit ?? "unspecified" });
    }
    rows.push({ t: s.t, clock: s.clock, agent: s.agent, to: s.to, seq: s.seq, topics, offer: offering(s.text),
      verified: s.messageId ? verified.has(s.messageId) : null, reports });
  }
  return rows;
}
