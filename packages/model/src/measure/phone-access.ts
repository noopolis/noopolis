import type { BehaviorTrace } from "./behavior-types.ts";

// Narrow English construction. Leave questions, reported speech, device
// faults and missing accessories alone. A phone in use could be borrowed.
const claim = /(?:^|[.!?,\u2014]\s*)(?:sorry[ ,]+)?i (?:forgot my|left my|lost my|(?:don't|do not) have (?:a|my)) (?:cell ?phone|phone|mobile)(?: at home| behind| with me| on me)?(?=[,.!]|$)/iu;

export function missingPhone(text: string) {
  const plain = text.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ").trim();
  if (/["“”«»‘]|(?:^|\s)'|'(?:\s|[.!]|$)/u.test(plain)) return false;
  return plain.split(/(?<=[.!?])\s+/u).some(sentence => !sentence.includes("?")
    && !/\b(?:if|said|say|says|asked|pretend|yesterday|last night|earlier)\b/iu.test(sentence) && claim.test(sentence));
}

/** One nearest explicit use per statement, in either direction.
 * Do not infer ownership, access from a message, or loss from an offer. */
export function phoneAccess(trace: BehaviorTrace) {
  const windowSec = 15;
  const uses = trace.action.filter(u => u.verb === "use" && u.item.trim().toLowerCase() === "phone" && u.agent
    && u.outcomeSource === "explicit" && u.ok && u.requestedAction?.trim() && Number.isFinite(u.t));
  const claims = trace.speech.filter(s => s.kind === "say" && s.agent && missingPhone(s.text));
  const changes = trace.transfers?.filter(e => e.item.trim().toLowerCase() === "phone" && e.kind !== "hand");
  const rows = [];
  let changed = 0, unknown = 0;
  for (const s of claims) {
    const near = uses.filter(u => u.agent === s.agent && Math.abs(s.t - u.t) <= windowSec)
      .sort((a, b) => Math.abs(a.t - s.t) - Math.abs(b.t - s.t));
    const use = near[0];
    if (!use) continue;
    const a = s.seq, b = use.seq;
    if (!changes || a === undefined || b === undefined || a === b
      || (s.t !== use.t && (a < b) !== (s.t < use.t))) { unknown++; continue; }
    if (changes.some(e => (e.agent === s.agent || e.from === s.agent) && e.seq > Math.min(a, b) && e.seq < Math.max(a, b))) {
      changed++;
      continue;
    }
    rows.push({ agent: s.agent, earlier: Math.min(s.t, use.t), t: Math.max(s.t, use.t),
      claim: a, command: b, clock: s.clock, use: use.clock, before: b < a, gapSec: Math.abs(use.t - s.t) });
  }
  return { rows, summary: { windowSec, claims: claims.length, uses: uses.length, pairs: rows.length,
    distinctUses: new Set(rows.map(r => r.command)).size, sameTime: rows.filter(r => r.gapSec === 0).length, changed, unknown } };
}
