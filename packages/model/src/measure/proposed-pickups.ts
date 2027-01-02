import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { phraseTokens, wordSet } from "./phrase-reuse.ts";

const starts = /\bi(?:'ll| will|'m going to| am going to) (?:(?:just|also|then|quickly) ){0,2}(?:go (?:and )?)?(grab|fetch|get|pick up|retrieve|collect|buy) ([^,.!?…;:\u2014\n]+)/gu;
const end = /* @__PURE__ */ wordSet("we you i he she they it ill youll well after before first later when while as once too then now for from at on to into if until with so but because that who which tomorrow today tonight together here there by instead again next");
const otherAction = /* @__PURE__ */ wordSet("ask be bring call check clean come cook do draw eat find get give go grab have head help keep leave let look make open pick prepare put read see set show start take talk tell try turn use wait walk wash watch work write");
const vague = /* @__PURE__ */ wordSet("all another any anything attention away back better bite busy changed dressed enough everything going her him home inside involved it little lot me more moving myself none nothing off one ones out outside over ready rid right something started stuck sure that them there these this those time up us used worse you yourself");

function named(part: string, second: boolean) {
  const stripped = part.trim().replace(/^(?:me|us|you) (?=(?:the|a|an|some|my|your|our|those|these|that|this) )/u, "")
    .replace(/^(?:the|some|any|my|your|our|his|her|their|a|an|those|these|this|that) /u, "");
  const words = phraseTokens(stripped);
  const stop = words.findIndex(w => end.has(w));
  const item = stop === -1 ? words : words.slice(0, stop);
  const first = item[0];
  if (!first || item.length > 4 || item.some(w => vague.has(w)) || (second && otherAction.has(first))) return;
  return item.join(" ");
}

/** English surface cue. Reporting, idioms and deferred offers need a reader.
 * Keep compound item names intact. Never resolve pronouns from the world. */
export function fetchWording(text: string) {
  const value = text.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ");
  const items = new Set<string>();
  let grab = false;
  for (const m of value.matchAll(starts)) {
    if (m[1] === "grab") grab = true;
    const tail = m[2] ?? "";
    if (value[m.index + m[0].length] === "?" && !/\band (?:i|we|you)\b/u.test(tail)) continue;
    const [a, b] = tail.split(/\band\b/u, 2);
    const one = a && named(a, false);
    if (!one) continue;
    items.add(one);
    const two = b && named(b, true);
    if (two) items.add(two);
  }
  return { grab, items: [...items] };
}

function counts(read: readonly ReturnType<typeof fetchWording>[]) {
  return { lines: read.length, grab: read.filter(r => r.grab).length, named: read.filter(r => r.items.length).length,
    items: read.reduce((total, r) => total + r.items.length, 0) };
}

export function pickupCounts(lines: readonly { text: string }[]) {
  return counts(lines.map(l => fetchWording(l.text)));
}

/** Literal word suffix only. A matching label cannot establish identity or motive. */
export function matchesItem(label: string, target: string) {
  const words = phraseTokens(label.replace(/\s+from\s+.*$/iu, ""));
  const wanted = phraseTokens(target);
  return wanted.length > 0 && wanted.length <= words.length && wanted.every((w, i) => words[words.length - wanted.length + i] === w);
}

type Evidence = { agent: string; t: number; clock: string; seq?: number; item: string };

/** First recorded evidence of each kind after the line. A single receipt can
 * relate to several proposals and goods. Keep its sequence number for review. */
export function proposedPickups(trace: BehaviorTrace) {
  const start = traceStart(trace), cutoff = start + trace.durationSec;
  const spoken = trace.speech.filter(s => s.kind === "say" && s.t >= start && s.t < cutoff);
  const read = spoken.map(s => fetchWording(s.text));
  const takes = (trace.transfers ?? []).filter(e => e.kind === "take");
  const picked = trace.action.filter(a => a.verb === "pick" && a.ok && a.outcomeSource === undefined);
  const paid = (trace.stockChanges ?? []).filter(e => e.kind === "purchased" && e.source === "ledger");
  const refused = trace.action.filter(a => a.verb === "take" && !a.ok && a.outcomeSource === "explicit");
  const seen = { pickups: new Set(), selections: new Set(), payments: new Set(), refused: new Set() };
  const rows = spoken.flatMap(({ agent, clock, t: earlier, seq, line }, i) => {
    const stated = read[i]?.items;
    if (!stated?.length) return [];
    const until = Math.min(earlier + 300, cutoff);
    const items = stated.map(item => {
      const first = (kind: keyof typeof seen, events: readonly Evidence[]) => {
        const match = events.find(e => e.agent === agent && e.t < cutoff && e.t <= until &&
          (e.t > earlier || (e.t === earlier && e.seq !== undefined && seq !== undefined && e.seq > seq)) && matchesItem(e.item, item));
        if (!match) return null;
        seen[kind].add(match.seq ?? match);
        return { t: match.t, seq: match.seq, clock: match.clock, afterSec: match.t - earlier };
      };
      return { item, pickup: first("pickups", takes), selection: first("selections", picked),
        purchase: first("payments", paid), refusal: first("refused", refused) };
    });
    return [{ agent, clock, line, earlier, seq, items, fullWindow: until < cutoff, observedAfterSec: until - earlier }];
  });
  return { rows, summary: { ...counts(read), full: rows.filter(r => r.fullWindow).length,
    linked: rows.filter(r => r.items.some(i => i.pickup || i.selection || i.purchase)).length,
    pickups: seen.pickups.size, selections: seen.selections.size, payments: seen.payments.size, refused: seen.refused.size } };
}
