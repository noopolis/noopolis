import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import type { textEvidence } from "./text-evidence.ts";

const before = (a: { t: number; seq?: number | undefined }, b: { t: number; seq?: number | undefined }) =>
  a.t < b.t || (a.t === b.t && (a.seq ?? 0) < (b.seq ?? 0));
const words = (s: string) => new Set(s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").match(/\p{L}{4,}/gu));
const ignored = words("what where when which would could should have there here that this they them your about going just okay with from were been will then over still right also some want need know sorry hello morning thanks today please again else doing");
function details(s: SpeechEvent) {
  const names = words(s.agent + " " + s.to);
  return [...words((s.text.match(/[^.!?？]+[?？]/gu) ?? []).join(" "))].filter(w => !ignored.has(w) && !names.has(w));
}

/** A question can be asked aloud, answered later by text and raised again
 * in person. Never infer that a send was read or that a related line settled
 * the issue. The exact wording flag concerns only the new decision prompt. */
export function renewedQuestions(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>, texts: ReturnType<typeof textEvidence>) {
  const directed = trace.speech.filter(s => s.to && s.to !== s.agent && (s.kind === "say" || s.kind === "phone"));
  const sent = new Set(texts.records.filter(x => x.status === "presented").map(x => x.messageId));
  const shown = (s: SpeechEvent) => {
    if (s.kind === "phone") return s.messageId && sent.has(s.messageId)
      ? trace.textPresentations?.find(p => p.messageId === s.messageId && p.agent === s.to && p.from === s.agent && p.text === s.text) : undefined;
    if (!s.line || !s.to || s.heardBy?.[s.to] !== "clear" || s.receipts?.[s.to]?.invalid) return;
    return prompts.rows.find(p => p.line === s.line && p.agent === s.to && p.status === "verified");
  };
  const choice = (s: SpeechEvent) => s.kind === "phone" && s.composed
    ? trace.drafts?.find(d => d.kind === "phone-draft" && d.agent === s.agent && d.messageId === s.messageId && d.to === s.to && before(d, s))
    : s;
  const previous = new Map<string, { q: SpeechEvent; topics: string[] }[]>();
  const rows = [];
  let questions = 0, eligible = 0;
  for (const s of directed) {
    if (!/[?？]/u.test(s.text)) continue;
    questions++;
    const topics = details(s);
    if (topics.length < 2) continue;
    eligible++;
    const key = JSON.stringify([s.agent, s.to]);
    const history = previous.get(key) ?? [];
    const now = choice(s);
    const prior = now && history.findLast(p => now.t - p.q.t >= 300 && now.t - p.q.t <= 10800
      && topics.filter(w => p.topics.includes(w)).length >= 2);
    history.push({ q: s, topics });
    previous.set(key, history);
    if (!prior || !now) continue;
    const shared = topics.filter(w => prior.topics.includes(w));
    const got = shown(prior.q);
    const answers = [];
    for (const other of directed) {
      if (!got || other.agent !== s.to || other.to !== s.agent || !before(got, other) || !before(other, now)) continue;
      const drafted = choice(other), seen = shown(other);
      if (!drafted || !before(got, drafted) || !seen || !before(seen, now)) continue;
      const inCommon = shared.filter(w => words(other.text).has(w));
      if (!inCommon.length) continue;
      const prompt = trace.sense.findLast(p => p.agent === s.agent && p.t === now.t && before(p, now));
      answers.push({ via: other.kind, at: other.clock, presented: seen.clock, sinceSec: now.t - seen.t, shared: inCommon,
        wordsInPrompt: prompt?.promptRecorded ? prompt.text.includes(other.text) : null });
    }
    rows.push({ agent: s.agent, to: s.to, earlier: prior.q.t, t: s.t, clock: s.clock, first: prior.q.clock,
      firstShown: got?.clock ?? null, via: s.kind, firstVia: prior.q.kind, shared, answers });
  }
  return { questions, eligible, rows };
}

/** Screen for occasions when a person's own words might bring an earlier
 * received text to mind. Search independently of the runtime recall policy.
 * Check the next decision, never the prompt that produced the words. */
export function textRevisits(trace: BehaviorTrace, texts: ReturnType<typeof textEvidence>) {
  const verified = new Set(texts.records.filter(x => x.status === "presented").map(x => x.messageId));
  const seen = trace.textPresentations?.filter(m => verified.has(m.messageId)) ?? [];
  const rows = [];
  let linked = 0;
  for (const m of seen) {
    const names = words(m.from + " " + (m.sender?.split(/\s+/u)[0] ?? ""));
    const terms = words(m.text);
    let matched = false;
    for (const e of trace.speech) {
      if (e.kind !== "say" || e.agent !== m.agent || e.t - m.t < 300 || e.t - m.t > 10800) continue;
      const spoken = words(e.text);
      const named = [...names].some(w => spoken.has(w));
      const shared = [...spoken].filter(w => terms.has(w) && !names.has(w) && !ignored.has(w));
      if (shared.length < (named ? 1 : 2)) continue;
      const next = trace.sense.find(w => w.agent === m.agent && w.t > e.t && w.t - e.t <= 300);
      const newer = seen.filter(p => p.agent === m.agent && p.from === m.from && before(m, p) && before(p, next ?? e));
      rows.push({ earlier: m.t, agent: m.agent, from: m.from, messageId: m.messageId, t: e.t, seq: e.seq, clock: e.clock,
        shared, named, next: next?.clock ?? null, intervening: newer.length,
        wordsInPrompt: next?.promptRecorded ? next.text.includes(m.text) : null });
      matched = true;
    }
    if (matched) linked++;
  }
  return { seen: seen.length, linked, rows };
}
