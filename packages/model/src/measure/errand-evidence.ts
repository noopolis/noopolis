import type { BehaviorTrace, GoodsChange } from "./behavior-types.ts";
import type { checkoutEvidence } from "./checkout-evidence.ts";
import type { transferEvidence } from "./interaction-continuity.ts";
import type { followItems } from "./item-follow-through.ts";
import { products, quotedAt, type presentedGroceries } from "./shopping-requests.ts";
import { formatClock } from "./trace-clock.ts";
import { traceStart } from "./activity-evidence.ts";

type History = ReturnType<typeof followItems>;
type Transfers = ReturnType<typeof transferEvidence>;
type Checkouts = ReturnType<typeof checkoutEvidence>;
const after = (a: { t: number; seq: number }, b: { t: number; seq: number }) => a.t > b.t || (a.t === b.t && a.seq > b.seq);
const invalid = (transfers: Transfers, id: string) => !id || transfers.inconsistent.some(r => r.transferId === id);

type Mention = ReturnType<typeof presentedGroceries>[number];

/** Holding, offering, putting down, receiving and putting away are different facts.
 * Use the buyer's last confirmed release rather than the later recipient's prompt. */
function groceryRoutes(trace: BehaviorTrace, mention: Mention, batches: History, transfers: Transfers) {
  return batches.flatMap(b => {
    const last = b.steps.at(-1);
    if (!last) return [];
    const releases = b.steps.flatMap(s => {
      if (s.kind === "unpacked" && s.agent === mention.agent) {
        const unpack = trace.stockChanges?.find(c => c.seq === s.seq && c.item === b.item && c.kind === "unpacked");
        const started = trace.tasks?.find(a => unpack?.taskId && a.taskId === unpack.taskId && a.kind === "start"
          && a.agent === s.agent && after(s, a));
        return [{ kind: "unpack", t: started?.t ?? s.t, to: "", quoted: started ? quotedAt(trace, mention, started) : null }];
      }
      if (s.kind !== "received" && s.kind !== "deposited") return [];
      const source = transfers.records.find(e => e.agent === mention.agent && e.transferId === s.transferId &&
        (s.kind === "received" ? e.kind === "hand" && e.receiptSeq === s.seq : e.seq === s.seq));
      if (!source || invalid(transfers, source.transferId)) return [];
      return [{ kind: String(source.kind), t: source.t, to: source.to, quoted: quotedAt(trace, mention, source) }];
    });
    return [{ count: b.count, last, release: releases.at(-1) ?? null }];
  });
}

/** Distinct from a reservation. A customer hearing a grocery mentioned and
 * later buying it needn't have agreed to deliver it. Show the evidence either way. */
export function groceryMentions(trace: BehaviorTrace, history: History, transfers: Transfers, available: ReturnType<typeof presentedGroceries>) {
  const end = traceStart(trace) + trace.durationSec;
  const contacts = new Map<string, typeof available>();
  for (const m of available) {
    const key = JSON.stringify([m.agent, m.from, m.product]);
    const list = contacts.get(key) ?? [];
    list.push(m);
    contacts.set(key, list);
  }
  const rows = [];
  for (const sale of trace.stockChanges ?? []) {
    if (sale.kind !== "purchased") continue;
    const names = products(sale.item), product = names[0];
    if (names.length !== 1 || !product) continue;
    for (const list of contacts.values()) {
      const mention = list.findLast(m => m.agent === sale.agent && m.product === product && after(sale, m) && sale.t - m.t <= 10800);
      if (!mention) continue;
      const batches = history.filter(b => b.steps[0]?.seq === sale.seq && b.item === sale.item && b.note === sale.note);
      const echo = trace.speech.find(s => s.agent === sale.agent && s.to === mention.from && s.kind !== "post"
        && (s.seq ?? 0) > mention.seq && (s.seq ?? 0) < sale.seq && s.t - mention.t <= 120 && products(s.text).includes(product));
      const steps = batches.flatMap(b => b.steps).sort((a, b) => a.t - b.t || a.seq - b.seq);
      const ambiguous = batches.some(b => b.ambiguous) || !batches.length ||
        steps.some(s => (s.kind === "received" || s.kind === "deposited") && invalid(transfers, s.transferId ?? ""));
      const received = steps.find(s => s.kind === "received" && s.agent === mention.from);
      const stored = steps.find(s => s.kind === "unpacked");
      const other = transfers.records.find(d => d.receivedBy === mention.from && d.agent !== sale.agent && d.agent !== mention.from &&
        d.afterSec !== null && d.t + d.afterSec > mention.t && d.t + d.afterSec <= mention.t + 10800 &&
        products(d.item).includes(product) && !invalid(transfers, d.transferId));
      const later = list.find(m => after(m, sale) && m.t - sale.t <= 10800);
      rows.push({ mention, later: later ?? null, agent: sale.agent, t: sale.t, clock: sale.clock, item: sale.item,
        purchaseSeq: sale.seq, echo: echo ? { t: echo.t, clock: echo.clock, text: echo.text } : null,
        routes: ambiguous ? [] : groceryRoutes(trace, mention, batches, transfers),
        reservedFor: sale.forAgent ?? null, atPayment: quotedAt(trace, mention, sale),
        ambiguous, receipt: !ambiguous && received ? received.clock : null,
        storedAt: !ambiguous && stored ? stored.place : null, observedAfterSec: end - sale.t,
        other: other ? { agent: other.agent, item: other.item, clock: formatClock(other.t + (other.afterSec ?? 0)) } : null });
    }
  }
  const purchases = rows;
  return purchases.map(r => {
    const related = new Map<number, { agent: string; t: number; item: string }>();
    const involved = [r.mention.from, r.agent];
    for (const other of purchases) {
      if (other.mention.product !== r.mention.product || other.purchaseSeq === r.purchaseSeq || Math.abs(other.t - r.t) > 10800) continue;
      if (involved.includes(other.agent) || involved.includes(other.mention.from))
        related.set(other.purchaseSeq, { agent: other.agent, t: other.t, item: other.item });
    }
    return { ...r, related: [...related.values()] };
  });
}

function unitPrice(sale: GoodsChange, checkout: Checkouts) {
  const bought = checkout.attempts.filter(c => c.agent === sale.agent && c.t === sale.t && c.place === sale.place && c.ok);
  return bought.length === 1 && bought[0]?.status === "verified" ? sale.unitPrice ?? null : null;
}

/** One giver, recipient, place and instant of deposit or direct offer.
 * Only count goods received. Cash moving back is an observation, never proof
 * of repayment. Neither a bill nor a spoken amount creates an obligation. */
export function receivedCosts(trace: BehaviorTrace, history: History, transfers: Transfers, checkout: Checkouts) {
  const end = traceStart(trace) + trace.durationSec;
  type Line = { item: string; count: number; price: number | null; purchase: string; receivedAt: string };
  type Group = { t: number; clock: string; place: string; agent: string; recipient: string; items: Line[] };
  const groups = new Map<string, Group>();
  for (const b of history) {
    const start = b.steps[0];
    if (!start || start.kind !== "purchased") continue;
    // A buyer may put the bag down and collect it again before handing it over.
    const r = b.steps.find(s => s.kind === "received" && s.agent !== start.agent);
    if (!r || invalid(transfers, r.transferId ?? "")) continue;
    const offer = transfers.records.find(d => d.receiptSeq === r.seq && d.agent === start.agent && d.receivedBy === r.agent);
    if (!offer) continue;
    const { t, clock, agent, place } = offer, recipient = r.agent;
    const key = JSON.stringify([agent, recipient, place, t]);
    const group: Group = groups.get(key) ?? { agent, recipient, place, t, clock, items: [] };
    const prices = (trace.stockChanges ?? []).filter(s => s.seq === start.seq && s.item === b.item && s.note === b.note);
    const [sale] = prices;
    // An uncertain package identity can still have an unambiguous price.
    // Every possible purchase by this buyer up to the handoff must agree.
    const possible = b.ambiguous ? (trace.stockChanges ?? []).filter(s => s.kind === "purchased" && s.agent === agent &&
      s.item === b.item && after(offer, s)) : prices;
    const values = new Set(possible.map(s => unitPrice(s, checkout)));
    const price = sale && values.size === 1 ? unitPrice(sale, checkout) : null;
    group.items.push({ item: b.item, count: b.count, price, purchase: start.clock, receivedAt: r.clock });
    groups.set(key, group);
  }
  const ordered = [...groups.values()].sort((a, b) => a.t - b.t);
  return ordered.map((g, index) => {
    const { recipient, agent, t, items } = g;
    const next = ordered.slice(index + 1).find(h => h.agent === agent && h.recipient === recipient);
    const until = Math.min(end, next?.t ?? Infinity, t + 3600);
    const sum = items.some(i => i.price === null) ? null : items.reduce((acc, i) => acc + i.count * (i.price ?? 0), 0);
    const messages = trace.speech.filter(s => s.t >= t && s.t < until &&
      ((s.agent === agent && s.to === recipient) || (s.agent === recipient && s.to === agent)));
    const question = messages.find(s => s.agent === recipient && /\b(?:how much|owe|cost|come to|price|receipt)\b/iu.test(s.text));
    const answer = question && messages.find(s => s.agent === agent && s.t > question.t);
    const line = (s: typeof question) => s ? { clock: s.clock, t: s.t, text: s.text, channel: s.kind } : null;
    const cash = transfers.records.flatMap(d => {
      if (d.agent !== recipient || d.receivedBy !== agent || d.afterSec === null || d.t < t || d.t + d.afterSec >= until ||
          invalid(transfers, d.transferId) || !d.count || d.item !== "cash " + d.count) return [];
      return [{ offered: d.clock, received: formatClock(d.t + d.afterSec), amount: d.count }];
    });
    return { ...g, sum, question: line(question), nextLine: line(answer), cash, observedSec: until - t };
  });
}

// A retrospective "I dropped bread by her door" is an account, not a
// receipt. Match the product and actor, keeping alternative places,
// other carriers and the absence of a recorded pickup visible.
const past = /(?:(?:^|[,.!;:\u2014]\s*|\band\s+)(i(?:['’]ve| have)?\s+)(?:just |already |also )?|^(?:[\p{L}-]+,\s*)?)(left|dropped(?: off)?|delivered|put)\s+([^.!?;:]{1,96})\b(?:by|at|on|inside|outside)\s+(?:the |your |her |his |their |our )?(?:door(?:way|step)?|mat)\b/iu;
const staple = (name: string) => name.replace(/^(egg|lentil|orange|apple)s$/u, "$1");

export function doorstepAccounts(trace: BehaviorTrace, transfers: Transfers) {
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind === "post") continue;
    for (const sentence of s.text.split(/(?<=[.!?;])\s+/u)) {
      const match = past.exec(sentence);
      if (!match || sentence.trimEnd().endsWith("?") || (!match[1] && match[2]?.toLowerCase() === "put")
        || /\b(?:if|unless|yesterday|last|normally|usually|before|would|wish)\b/iu.test(sentence)
        || /\b(?:no|not|without|except)\b/iu.test(match[3] ?? "")) continue;
      for (const product of products(match[3] ?? "")) {
        const drops = transfers.records.filter(r => r.kind === "leave-item" && r.spot === "doorway"
          && (r.t < s.t || (r.t === s.t && r.seq < (s.seq ?? 0)))
          && products(r.item).some(name => staple(name) === staple(product))
          && !transfers.inconsistent.some(x => x.seq === r.seq || (r.transferId && r.transferId === x.transferId)))
          .map(r => ({ agent: r.agent, clock: r.clock, t: r.t, place: r.place, item: r.item,
            receivedBy: r.receivedBy, receiptAfterSec: r.afterSec }));
        const actors = [...new Set(drops.map(e => e.agent))];
        const status = !actors.length ? "unobserved" : actors.length > 1 ? "multiple-carriers"
          : actors[0] === s.agent ? "same-carrier" : "other-carrier";
        rows.push({ agent: s.agent, place: s.place, to: s.to || null, clock: s.clock, t: s.t,
          explicit: !!match[1], product, status, drops });
      }
    }
  }
  return rows;
}
