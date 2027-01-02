import type { BehaviorTrace } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { products } from "./shopping-requests.ts";

const location = /\b(?:moved|aisle|shel(?:f|ves)|checkout|over here|over there|dairy|bakery|cold case|found|spotted|behind the till)\b/iu;
const credit = /\b(?:you (?:found|spotted|located|pointed out|showed me)|(?:thanks|thank you) for (?:finding|spotting|locating|pointing out|showing me))\b([^\u2014.!?;]*)/iu;

/** A person may already have picked something before hearing where it is.
 * Check links to a later acknowledgment, keeping ambiguous pronouns and
 * earlier mentions visible. A sequence alone never establishes causation. */
export function shelfSequence(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say");
  const rows = [];
  for (const s of speech) {
    const agent = s.to, from = s.agent;
    if (!agent || !s.line || agent === from || s.heardBy?.[agent] !== "clear" || !location.test(s.text)) continue;
    const seen = prompts.rows.find(r => r.line === s.line && r.agent === agent && r.status === "verified");
    if (seen?.seq === undefined) continue;
    const shown = seen.seq;
    const options = products(s.text);
    for (const product of options) {
      const pick = trace.action.findLast(e => e.agent === agent && e.verb === "pick" && e.ok && e.place === s.place
        && !!e.section && !e.result.startsWith("collected reserved ") && e.t < s.t && s.t - e.t <= 600 && (e.seq ?? Infinity) < (s.seq ?? 0) && products(e.item).includes(product));
      if (!pick || trace.state.some(e => e.agent === agent && e.kind === "arrive" && e.t > pick.t && e.t <= s.t)) continue;
      const before = speech.findLast(e => e.agent === from && e.to === agent && e.t < pick.t && pick.t - e.t <= 600
        && products(e.text).includes(product) && location.test(e.text) && e.heardBy?.[agent] === "clear");
      const returned = speech.find(e => {
        if (e.agent !== agent || e.to !== from || (e.seq ?? 0) <= shown || e.t < seen.t || e.t - seen.t > 600) return false;
        const tail = credit.exec(e.text)?.[1];
        return !!tail && (products(tail).includes(product) || /^\s+(?:it|that|them)\b/iu.test(tail));
      });
      const cue = pick.clock.slice(0, 5) + " you picked " + pick.item + " in " + pick.section + " before this remark";
      const inputs = trace.sense.filter(w => w.agent === agent && w.promptRecorded && (w.seq ?? 0) >= shown && w.t <= seen.t + 600
        && w.text.includes("“" + s.text + "”"));
      rows.push({ agent, from, product, earlier: pick.t, picked: pick.clock, item: pick.item, section: pick.section, clock: s.clock,
        t: returned?.t ?? seen.t, line: s.line, heard: seen.clock, earlierMention: before?.clock ?? null,
        productsInRemark: options, credited: returned?.clock ?? null, reply: returned?.line ?? null, reference: !returned ? null
          : products(credit.exec(returned.text)?.[1] ?? "").includes(product) ? "named" : "pronoun",
        prompts: inputs.length, withPick: inputs.filter(w => {
          const after = w.text.split("“" + s.text + "” (")[1]?.split(")", 1)[0];
          return after?.split(" · ").includes(cue);
        }).length });
    }
  }
  const credits = [];
  const counted = new Set<string>();
  for (const row of rows) {
    if (!row.reply || counted.has(row.reply)) continue;
    counted.add(row.reply);
    const candidates = rows.filter(r => r.reply === row.reply);
    credits.push({ agent: row.agent, from: row.from, reply: row.reply, t: row.t, credited: row.credited,
      earlier: Math.min(...candidates.map(r => r.earlier)), reference: row.reference,
      hints: candidates.map(r => ({ item: r.item, picked: r.picked, clock: r.clock, line: r.line, earlierMention: r.earlierMention })) });
  }
  return { rows, credits };
}
