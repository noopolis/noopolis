import type { BehaviorAudit, BehaviorTrace } from "@noopolis/model";

export type TextCase = {
  source: string; agent: string; from: string; messageId: string; at: number; earlier: number;
  detected: boolean; later: number; wordsInPrompt: boolean | null;
};
export type TextClip = { event: TextCase; text: string };
const norm = (text: string) => text.replace(/\s+/gu, " ").trim();

/** Keep genuine earlier texts and remarks by their readers. Sample other
 * remarks from the same reader without declaring them irrelevant. */
export function textClips(trace: BehaviorTrace, audit: BehaviorAudit, source: string, draw: (n: number) => number) {
  const matched: TextClip[] = [], other: TextClip[] = [];
  const verified = new Set(audit.texts.records.filter(r => r.status === "presented").map(r => r.messageId));
  const messages = trace.textPresentations?.filter(m => verified.has(m.messageId)) ?? [];
  const before = (x: { t: number; seq?: number }, y: { t: number; seq?: number }) =>
    x.t < y.t || (x.t === y.t && (x.seq ?? 0) < (y.seq ?? 0));
  for (const m of messages) {
    const candidates: TextClip[] = [];
    for (const s of trace.speech) {
      if (s.agent !== m.agent || s.kind !== "say" || s.t - m.t < 300 || s.t - m.t > 10800) continue;
      const next = trace.sense.find(w => w.agent === m.agent && w.t > s.t && w.t - s.t <= 300);
      if (!next) continue;
      const later = messages.filter(x => x.agent === m.agent && x.from === m.from && before(m, x) && before(x, next));
      const detected = audit.review.textRevisits.rows.some(x => x.messageId === m.messageId && x.t === s.t && x.seq === s.seq);
      const event = { source, agent: m.agent, from: m.from, messageId: m.messageId, earlier: m.t, at: s.t,
        detected, later: later.length, wordsInPrompt: next.promptRecorded ? next.text.includes(m.text) : null };
      const text = norm(m.agent + " read from " + m.from + " at " + m.clock + " “" + m.text + "”"
        + (later.length ? " • Later from " + m.from + " " + later.map(x => x.clock + " “" + x.text + "”").join(" / ") : "")
        + " • " + s.clock + " " + s.agent + " says" + (s.to ? " to " + s.to : "") + " “" + s.text + "”");
      (detected ? matched : candidates).push({ event, text });
    }
    const pick = candidates.length ? candidates[draw(candidates.length)] : undefined;
    if (pick) other.push(pick);
  }
  return { matched, other };
}

/** File order changes. Vote order is always ascending ID. Report disagreements
 * and each group separately. The two judgements are not truth labels. */
export function textVotes(key: unknown, first: string, second: string) {
  if (!Array.isArray(key) || key.length === 0) throw Error("Missing text cases.");
  const votes = [first, second].map(s => s.toUpperCase().replace(/\s+/gu, ""));
  if (!votes.every(s => s.length === key.length && /^[HBM]+$/u.test(s))) throw Error("Expected one H/B/M vote per ID.");
  const group = () => ({ helpful: [] as number[], background: [] as number[], misleading: [] as number[], mixed: [] as number[] });
  const groups = { latest: group(), older: group(), other: group() };
  for (const [i, row] of key.entries()) {
    if (!row || row.id !== i + 1 || typeof row.detected !== "boolean" || !Number.isSafeInteger(row.later) || row.later < 0)
      throw Error("Invalid text case.");
    const bucket = row.detected ? (row.later ? groups.older : groups.latest) : groups.other;
    const code = votes.map(s => s[i]).join("");
    bucket[code === "HH" ? "helpful" : code === "BB" ? "background" : code === "MM" ? "misleading" : "mixed"].push(i + 1);
  }
  return { total: key.length, groups };
}
