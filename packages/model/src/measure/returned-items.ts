import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import type { transferEvidence } from "./interaction-continuity.ts";

/** Follow a pair exchanging items in both directions, then returning to
 * conversation. Similar goods can share a label. Only an ID matches copies.
 * A nearby question need not be about the item. These are review windows. */
export function returnedItems(trace: BehaviorTrace, transfers: ReturnType<typeof transferEvidence>, prompts: ReturnType<typeof promptEvidence>) {
  const hands = transfers.records.filter(r => r.kind === "hand" && r.status === "received");
  const speech = trace.speech.filter(e => e.kind === "say" && e.to && e.seq !== undefined);
  const seen = (s: SpeechEvent) => {
    if (!s.line || !s.to || s.heardBy?.[s.to] !== "clear" || s.receipts?.[s.to]?.invalid) return;
    return prompts.rows.find(p => p.agent === s.to && p.line === s.line && p.status === "verified" && (p.seq ?? 0) > (s.seq ?? 0));
  };
  const pairs = hands.flatMap((back, i) => {
    const { agent, to, item, place, itemId } = back;
    if (!to || !item || !place || !back.receiptSeq) return [];
    const prior = hands.slice(0, i).findLast(r => r.to === agent && r.agent === to && r.item === item && r.itemId === itemId
      && r.place === place && r.count === back.count && r.receiptSeq && r.receiptSeq < back.seq && back.t - r.t <= 1800);
    if (!prior?.receiptSeq) return [];
    const question = speech.findLast(s => s.agent === agent && s.to === to && s.place === place && (s.seq ?? 0) > (prior.receiptSeq ?? 0)
      && Math.abs(s.t - back.t) <= 15 && /[?？]/u.test(s.text));
    const heard = question && seen(question);
    const answer = question && heard && speech.find(s => s.agent === to && s.to === agent && s.place === place
      && (s.seq ?? 0) > (heard.seq ?? Infinity) && s.t - question.t <= 30);
    const shown = answer && seen(answer);
    const later = question && answer && shown ? speech.flatMap(s => {
      if (s.agent !== agent || s.to !== to || s.t - back.t < 120 || s.t - back.t > 1800
        || (s.seq ?? 0) <= Math.max(shown.seq ?? Infinity, back.receiptSeq ?? Infinity)) return [];
      const prompt = trace.sense.findLast(p => p.agent === agent && p.t === s.t && (p.seq ?? Infinity) < (s.seq ?? 0));
      const both = prompt?.promptRecorded ? prompt.text.includes(question.text) && prompt.text.includes(answer.text) : null;
      const reply = speech.find(r => r.agent === to && r.to === agent && r.place === s.place && (r.seq ?? 0) > (s.seq ?? 0)
        && r.t - s.t <= 30);
      const start = /\b(?:start|begin|get started)\b/iu.test(s.text);
      const correction = start && !!reply && /\b(?:already|finished|done|just did)\b/iu.test(reply.text);
      return [{ t: s.t, clock: s.clock, line: s.line, start, correction, both,
        response: reply ? { clock: reply.clock, line: reply.line, t: reply.t } : null }];
    }) : [];
    return [{ agent, to, place, item, itemId: itemId ?? null, earlier: prior.t, t: back.t, clock: back.clock,
      question: question?.line ?? null, answer: answer?.line ?? null, presented: shown?.clock ?? null, later }];
  });
  return { received: hands.length, pairs };
}
