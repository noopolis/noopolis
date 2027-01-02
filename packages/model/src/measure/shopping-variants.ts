import type { answerContext } from "./answer-context.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import type { checkoutEvidence } from "./checkout-evidence.ts";
import { products, type presentedGroceries } from "./shopping-requests.ts";

type Exchange = ReturnType<typeof answerContext>["verifiedReplies"][number];
type Request = ReturnType<typeof presentedGroceries>[number];
type Detail = Pick<Request, "agent" | "from" | "product" | "clock" | "t" | "seq">
  & { expected: string; via: string; question?: string; reply?: string };

const labels = new Map([
  ["flour", /(?<![\d$.,])\b(0{2,4})\s+flour\b/giu],
  ["milk", /\b(whole|skim(?:med)?|low[- ]fat|lactose[- ]free)\s+milk\b/giu],
  ["coffee", /\b(ground|instant)\s+coffee\b/giu],
  ["bread", /\b(white|whole[- ]wheat)\s+bread\b/giu],
]);
const unclear = /\b(?:not|never|no|except|instead|whichever|either|anything|any|don['’]?t|rather|without)\b/iu;
const normalize = (s: string) => s.toLowerCase().replace(/-/gu, " ").replace(/^skimmed$/u, "skim");

function detail(product: string, text: string) {
  const pattern = labels.get(product);
  if (!pattern) return;
  const words = [...text.matchAll(pattern)];
  const word = words[0]?.[1];
  return word && words.length === 1 ? normalize(word) : undefined;
}

// A second question in the same turn may concern something else. Require
// the exact qualifier and product together in this part and an unambiguous
// confirmation of the qualifier itself in the verified return.
function confirmed(trace: BehaviorTrace, pair: Exchange, requests: Request[]): Detail[] {
  const q = trace.speech.find(s => s.line === pair.question);
  const a = trace.speech.find(s => s.line === pair.reply);
  if (!q || !a || unclear.test(a.text) || /[?？]/u.test(a.text)) return [];
  const pieces = q.text.split(/[?!;.]/u);
  const result: Detail[] = [];
  for (const product of products(q.text)) {
    const expected = detail(product, q.text);
    if (!expected || !pieces.some(s => detail(product, s) && !unclear.test(s) && !/\bor\b/iu.test(s))) continue;
    const request = requests.findLast(m => m.from === pair.to && m.agent === pair.agent && m.product === product
      && m.seq < (q.seq ?? 0) && m.t <= q.t && q.t - m.t <= 120 && m.stance !== "mentioned");
    if (request?.stance !== "requested") continue;
    const answer = normalize(a.text).split(/[.!;]|\band\b/u).findLast(s => s.trim())?.trim();
    const confirmation = new RegExp("^(?:(?:yes|yeah|yep|right)[, ]+)?"
      + expected + "(?: " + product + ")?(?:[, ]+(?:yes|yeah|yep|right|please|thanks))?$", "u");
    if (!answer || !confirmation.test(answer) || !/\b(?:yes|yeah|yep|right|please|thanks)\b/u.test(answer)) continue;
    result.push({ agent: pair.agent, from: pair.to, product, t: pair.t, clock: pair.clock, seq: pair.seq, expected,
      via: "repeated-detail", question: pair.question, reply: pair.reply });
  }
  return result;
}

/** Check literal qualifiers separately from product presence. No receipt
 * can establish who an unmarked item is for or whether a change is welcome.
 * Keep an unknown label distinct from a different label and from no sale. */
export function shoppingVariants(trace: BehaviorTrace, exchanges: readonly Exchange[],
  known: ReturnType<typeof presentedGroceries>, checkout: ReturnType<typeof checkoutEvidence>) {
  const details: Detail[] = [];
  for (const m of known) {
    if (m.stance !== "requested" || unclear.test(m.words) || /\bor\b/iu.test(m.words)) continue;
    const expected = detail(m.product, m.words);
    if (expected) details.push({ agent: m.agent, from: m.from, t: m.t, seq: m.seq, clock: m.clock, product: m.product, expected, via: m.via });
  }
  for (const pair of exchanges) details.push(...confirmed(trace, pair, known));
  const rows = [];
  const selected = new Set<string>();
  for (const d of details.sort((a, b) => b.seq - a.seq)) {
    const { agent, from, product, seq, expected } = d;
    const sale = checkout.attempts.find(c => c.agent === agent && (c.seq ?? -1) > seq && c.t >= d.t && c.t - d.t <= 10800 && c.ok);
    if (!sale || (sale.status !== "itemized" && sale.status !== "verified") || sale.ledgerSeq === undefined || sale.ledgerSeq <= seq) continue;
    const key = JSON.stringify([agent, from, product, sale.ledgerSeq]);
    if (selected.has(key)) continue;
    selected.add(key);
    const items = (trace.stockChanges ?? []).filter(e => e.kind === "purchased" && e.source === "ledger" && e.seq === sale.ledgerSeq
      && e.place === sale.place && e.agent === agent && e.t === sale.t && products(e.item).includes(product));
    if (!items.length) continue; // Product absence is covered by shoppingFollowup.
    const later = known.findLast(m => m.agent === agent && m.from === from && m.product === product
      && m.seq > seq && m.seq < (sale.seq ?? 0) && (m.stance === "declined" || detail(product, m.words)));
    const actual = items.map(e => detail(product, e.item) ?? null);
    const status = later ? "revisit" : actual.includes(expected) ? "matches" : actual.includes(null) ? "unspecified" : "different";
    rows.push({ ...d, earlier: d.t, t: sale.t, paid: sale.clock, labels: items.map(e => e.item), actual, status,
      otherLabel: items.some(e => e.forAgent && e.forAgent !== from), later: later?.clock ?? null });
  }
  return rows.reverse();
}
