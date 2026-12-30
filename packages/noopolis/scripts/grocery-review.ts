import type { BehaviorAudit, BehaviorTrace, SpeechEvent } from "@noopolis/model";

type Mention = BehaviorAudit["review"]["groceryMentions"][number]["mention"];
const earlier = (s: SpeechEvent, m: Mention) => s.t < m.t || (s.t === m.t && (s.seq ?? 0) < m.seq);

/** One case per presented statement and product, even if bought several times.
 * Only show the reader the target words and up to three earlier directed
 * exchanges. Never leak the buyer's future choice or the proposed label. */
export function groceryClips(trace: BehaviorTrace, audit: BehaviorAudit, source: string, before = false, asReceived = false) {
  const used = new Set<string>();
  const candidates = before ? audit.review.beforeCheckout : audit.review.groceryMentions.map(r => r.mention);
  return candidates.flatMap(m => {
    const unique = JSON.stringify([m.from, m.agent, m.seq, m.words, m.product]);
    if (used.has(unique)) return [];
    used.add(unique);
    const pair = asReceived ? [] : trace.speech.filter(s => s.kind !== "post" && earlier(s, m) &&
      ((s.agent === m.from && s.to === m.agent) || (s.agent === m.agent && s.to === m.from)));
    const anchor = pair.findLast(s => s.agent === m.from && s.clock === m.saidAt && s.text === m.words
      && s.kind === (m.via === "text" ? "phone" : "say"));
    const context = asReceived ? m.context?.lines ?? [] : anchor ? pair.filter(s => s.t >= anchor.t - 120 && (s.seq ?? 0) < (anchor.seq ?? 0)
      && s.t <= anchor.t).slice(-3) : [];
    const lines = context.map(s => s.agent + (s.kind === "phone" ? " (text)" : "") + " “" + s.text + "”");
    lines.push("TARGET " + m.from + " to " + m.agent + (m.via === "text" ? " (text)" : "") + " “" + m.words + "”");
    const text = (m.product + " | " + lines.join(" • ")).replace(/\s+/gu, " ").trim();
    const flagged = before && audit.review.shoppingFollowup.some(r => r.via === m.via && r.agent === m.agent && r.from === m.from && r.product === m.product && r.seq === m.seq);
    return [{ text, event: { ...(before && { flagged }), source, ...(asReceived && { cutoff: m.context?.at ?? "unknown" }), agent: m.agent, from: m.from, product: m.product, seq: m.seq,
      at: m.t, via: m.via, stance: m.stance, context: context.length } }];
  });
}

export function groceryVotes(key: unknown, first: string, second: string) {
  const votes = [first, second].map(v => v.toUpperCase().replace(/\s+/gu, ""));
  if (!Array.isArray(key) || !key.length || votes.some(v => v.length !== key.length || !/^[RDOU]+$/u.test(v)))
    throw Error("Expected one R/D/O/U decision per case in ascending ID order from each reader.");
  const groups = new Map<string, Record<string, number[]>>();
  // Never treat a disagreement or two uncertain votes as a negative.
  // Legacy keys for purchase-selected statements had no independent flag.
  const scored = key.some(r => r && Object.hasOwn(r, "flagged"));
  const checks = { detected: [] as number[], missed: [] as number[], falseAlarms: [] as number[],
    rejected: [] as number[], disputed: [] as number[], unclear: [] as number[] };
  for (const [i, row] of key.entries()) {
    if (!row || row.id !== i + 1 || typeof row.stance !== "string" || (scored && typeof row.flagged !== "boolean")) throw Error("Invalid grocery case.");
    const label = votes.map(v => v[i]).join("");
    if (scored) {
      const result = label === "RR" ? (row.flagged ? "detected" : "missed")
        : label === "DD" || label === "OO" ? (row.flagged ? "falseAlarms" : "rejected")
        : label === "UU" ? "unclear" : "disputed";
      checks[result].push(i + 1);
    }
    const group = groups.get(row.stance) ?? { RR: [], DD: [], OO: [], UU: [], mixed: [] };
    (group[label] ?? group["mixed"])?.push(i + 1);
    groups.set(row.stance, group);
  }
  const counts = Object.fromEntries(Object.entries(checks).map(([name, ids]) => [name, ids.length]));
  return { cases: key.length, groups: Object.fromEntries(groups), ...(scored && { screening: { counts, ids: checks } }) };
}
