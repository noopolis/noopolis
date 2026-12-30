import type { BehaviorAudit, BehaviorTrace, SpeechEvent } from "@noopolis/model";

type Mention = BehaviorAudit["review"]["groceryMentions"][number]["mention"];
const earlier = (s: SpeechEvent, m: Mention) => s.t < m.t || (s.t === m.t && (s.seq ?? 0) < m.seq);

/** One case per presented statement and product, even if bought several times.
 * Only show the reader the target words and up to three earlier directed
 * exchanges. Never leak the buyer's future choice or the proposed label. */
export function groceryClips(trace: BehaviorTrace, audit: BehaviorAudit, source: string, before = false) {
  const used = new Set<string>();
  const candidates = before ? audit.review.beforeCheckout : audit.review.groceryMentions.map(r => r.mention);
  return candidates.flatMap(m => {
    const unique = JSON.stringify([m.from, m.agent, m.seq, m.words, m.product]);
    if (used.has(unique)) return [];
    used.add(unique);
    const pair = trace.speech.filter(s => s.kind !== "post" && earlier(s, m) &&
      ((s.agent === m.from && s.to === m.agent) || (s.agent === m.agent && s.to === m.from)));
    const anchor = pair.findLast(s => s.agent === m.from && s.clock === m.saidAt && s.text === m.words
      && s.kind === (m.via === "text" ? "phone" : "say"));
    const context = anchor ? pair.filter(s => s.t >= anchor.t - 120 && (s.seq ?? 0) < (anchor.seq ?? 0)
      && s.t <= anchor.t).slice(-3) : [];
    const lines = context.map(s => s.agent + (s.kind === "phone" ? " (text)" : "") + " “" + s.text + "”");
    lines.push("TARGET " + m.from + " to " + m.agent + (m.via === "text" ? " (text)" : "") + " “" + m.words + "”");
    const text = (m.product + " | " + lines.join(" • ")).replace(/\s+/gu, " ").trim();
    const flagged = before && audit.review.shoppingFollowup.some(r => r.via === m.via && r.agent === m.agent && r.from === m.from && r.product === m.product && r.seq === m.seq);
    return [{ text, event: { ...(before && { flagged }), source, agent: m.agent, from: m.from, product: m.product, seq: m.seq,
      at: m.t, via: m.via, stance: m.stance, context: context.length } }];
  });
}

export function groceryVotes(key: unknown, first: string, second: string) {
  const votes = [first, second].map(v => v.toUpperCase().replace(/\s+/gu, ""));
  if (!Array.isArray(key) || !key.length || votes.some(v => v.length !== key.length || !/^[RDOU]+$/u.test(v)))
    throw Error("Expected one R/D/O/U decision per case in ascending ID order from each reader.");
  const groups = new Map<string, Record<string, number[]>>();
  for (const [i, row] of key.entries()) {
    if (!row || row.id !== i + 1 || typeof row.stance !== "string") throw Error("Invalid grocery case.");
    const label = votes.map(v => v[i]).join("");
    const group = groups.get(row.stance) ?? { RR: [], DD: [], OO: [], UU: [], mixed: [] };
    (group[label] ?? group["mixed"])?.push(i + 1);
    groups.set(row.stance, group);
  }
  return { cases: key.length, groups: Object.fromEntries(groups) };
}
