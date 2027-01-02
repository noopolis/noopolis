import type { answerContext } from "./answer-context.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import type { checkoutEvidence } from "./checkout-evidence.ts";
import { traceStart } from "./activity-evidence.ts";
import { proposingErrand, products, type presentedGroceries } from "./shopping-requests.ts";

type Exchange = ReturnType<typeof answerContext>["verifiedReplies"][number];
type Lead = { agent: string; from: string; t: number; clock: string; seq: number; product: string; via: string; question?: string; reply?: string };
const excluded = /\b(?:or|instead|not|never|don['’]?t|no|rather|cup|pour|kettle|fridge)\b/iu;
const yes = /^(?:(?:yeah|yep|yes|sure|please)[,.!]?\s*)?(?:(?:get |grab |bring |buy )?both[,.!]?\s*)?(?:please|thanks)?[.!,]*$/iu;
const strength = (s: string) => s === "verified" || s === "itemized";

/** A short answer may contain no grocery noun. Only expand an unqualified
 * affirmation of one product or an explicit "both" for a two-product offer.
 * This is a review lead, never an inferred promise or a requirement to buy. */
function accepted(trace: BehaviorTrace, pair: Exchange): Lead[] {
  const q = trace.speech.find(s => s.line === pair.question);
  const a = trace.speech.find(s => s.line === pair.reply);
  if (!q || !a || !proposingErrand.test(q.text) || excluded.test(q.text) || !yes.test(a.text.trim())
    || !/\b(?:yeah|yep|yes|sure|both|please)\b/iu.test(a.text)) return [];
  const items = products(q.text);
  if (items.length !== (/\bboth\b/iu.test(a.text) ? 2 : 1)) return [];
  return items.map(product => ({ agent: pair.agent, from: pair.to, t: pair.t, seq: pair.seq, clock: pair.clock,
    via: "affirmed-offer", product, question: pair.question, reply: pair.reply }));
}

/** Start at the actual receipt of a potential request. Keep later corrections,
 * a missing bill, a different basket, a later purchase and censorship separate.
 * Match literal product families only. Never assign a beneficiary from a label. */
export function shoppingFollowup(trace: BehaviorTrace, exchanges: readonly Exchange[],
  known: ReturnType<typeof presentedGroceries>, checkout: ReturnType<typeof checkoutEvidence>) {
  const requests: Lead[] = known.filter(m => m.stance === "requested")
    .map(({ agent, from, t, seq, clock, product, via }) => ({ agent, from, t, seq, clock, product, via }));
  const leads = [...requests, ...exchanges.flatMap(e => accepted(trace, e))].sort((a, b) => a.seq - b.seq);
  const finish = traceStart(trace) + trace.durationSec;
  return leads.map(lead => {
    const { agent, from, product, seq } = lead;
    const end = Math.min(finish, lead.t + 10800);
    const sale = checkout.attempts.find(c => c.agent === agent && (c.seq ?? -1) > seq && c.t >= lead.t && c.t <= end && c.ok);
    const until = sale?.seq ?? Infinity;
    const during = (e: { agent: string; seq?: number; t: number }) => e.agent === agent && (e.seq ?? 0) > seq &&
      (e.seq ?? Infinity) < until && e.t >= lead.t && e.t <= end;
    const later = known.findLast(m => during(m) && m.product === product && m.from === from && m.stance !== "mentioned");
    const picked = trace.action.find(e => during(e) && e.verb === "pick" && e.ok && products(e.item).includes(product));
    const ledger = (trace.stockChanges ?? []).filter(e => e.kind === "purchased" && e.agent === agent && e.seq > seq && e.t <= end);
    const items = sale && strength(sale.status) ? ledger.filter(e => e.seq === sale.ledgerSeq && e.t === sale.t && e.place === sale.place && e.seq < until && e.source === "ledger") : [];
    const matching = items.filter(e => products(e.item).includes(product));
    const laterSale = sale && checkout.attempts.find(c => c.agent === agent && c.t <= end && (c.seq ?? -1) > until && c.ok && strength(c.status)
      && ledger.some(e => e.seq > until && e.seq === c.ledgerSeq && e.seq < (c.seq ?? 0) && e.t === c.t && e.place === c.place && products(e.item).includes(product)));
    const status = !sale ? "no-checkout-seen" : !items.length ? "uncertain-basket" : matching.length ? "listed" : "absent-from-basket";
    return { ...lead, earlier: lead.t, t: sale?.t ?? Math.max(lead.t, end - (trace.simSecondsPerTick ?? 1)),
      paid: items.length ? sale?.clock ?? null : null, status, picked: picked?.clock ?? null, laterPurchase: laterSale?.clock ?? null,
      otherLabel: matching.some(e => e.forAgent && e.forAgent !== from), declined: later?.stance === "declined" ? later.clock : null,
      observedAfterSec: end - lead.t, cutoff: !sale && end === finish };
  });
}

/** For blind labeling, include every presented product before an itemized
 * checkout by the listener, including the products never bought. The first
 * qualifying basket can appear later. Do not reveal it to the reader. */
export function beforeCheckout(known: ReturnType<typeof presentedGroceries>, checkout: ReturnType<typeof checkoutEvidence>) {
  return known.filter(m => checkout.attempts.some(c => c.agent === m.agent && c.ok && strength(c.status)
    && (c.seq ?? -1) > m.seq && c.t >= m.t && c.t - m.t <= 10800));
}
