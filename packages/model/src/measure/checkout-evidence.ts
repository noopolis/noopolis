import { tillOf } from "../bundles/bank.ts";
import type { ActionEvent, BehaviorTrace, GoodsChange } from "./behavior-types.ts";

const how = (s: string) => /\b(cash|credit|debit)\b/iu.exec(s)?.[1]?.toLowerCase() ?? "";
const paid = (s: string) => /^Paid \$([\d.]+)(?:\s|$)/u.exec(s)?.[1];
const total = (picks: ActionEvent[]) => picks.reduce((sum, p) => sum + p.amount, 0);

function sameGoods(picks: ActionEvent[], goods: GoodsChange[], priced: boolean, marks: boolean) {
  const key = (item: string, price?: number, reserved?: boolean, note?: string, who?: string) =>
    JSON.stringify(marks ? [item, price, reserved, note ?? "", who ?? ""] : priced ? [item, price, reserved] : [item]);
  const counts = new Map<string, number>();
  for (const p of picks) {
    const reserved = p.result.startsWith("collected reserved ");
    if (marks && reserved !== !!p.reservation) return false;
    const id = key(p.item, p.amount, reserved, p.reservation?.note, p.reservation?.forAgent);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const g of goods) {
    const id = key(g.item, g.unitPrice, g.reserved, g.note, g.forAgent);
    counts.set(id, (counts.get(id) ?? 0) - g.count);
  }
  return [...counts.values()].every(n => n === 0);
}

/** Reconstruct the unpaid basket independently of the payment. A cash purchase
 * needs no bank account. Refusals keep the basket available for a later attempt. */
export function checkoutEvidence(trace: BehaviorTrace) {
  const baskets = new Map<string, ActionEvent[]>(), ids = new Set<string>();
  const sales = new Map<number, GoodsChange[]>();
  for (const item of trace.stockChanges ?? []) if (item.kind === "purchased") {
    const goods = sales.get(item.seq) ?? [];
    goods.push(item);
    sales.set(item.seq, goods);
  }
  type Payment = { bank: ActionEvent; picks: ActionEvent[]; goods: GoodsChange[]; repeated: boolean };
  const pending = new Map<string, Payment[]>(), matched = new Set<string>();
  const errors = [], attempts = [];
  for (const row of trace.action) {
    const { agent, place, t, clock } = row;
    const owner = JSON.stringify([agent, place]), key = JSON.stringify([owner, t]);
    if (row.verb === "pick" && row.ok) {
      const picks = baskets.get(owner) ?? [];
      picks.push(row);
      baskets.set(owner, picks);
    }
    if (row.verb === "abandon-basket") baskets.delete(owner);
    if (row.verb === "return-item") {
      const picks = baskets.get(owner);
      const i = picks?.findIndex(p => p.item === row.item
        && (row.reserved === undefined || row.reserved === p.result.startsWith("collected reserved "))) ?? -1;
      if (picks && i >= 0) picks.splice(i, 1);
      else errors.push({ agent, place, clock, t, summary: "returned item missing from basket" });
    }
    if (row.verb === "bank" && /^pay basket\b/iu.test(row.result)) {
      const list = pending.get(key) ?? [], id = row.checkout?.id;
      list.push({ bank: row, picks: baskets.get(owner) ?? [], goods: sales.get(row.seq ?? -1) ?? [], repeated: !!id && ids.has(id) });
      if (id) ids.add(id);
      pending.set(key, list);
      baskets.delete(owner);
    }
    if (row.verb !== "use" || row.outcomeSource !== "explicit" || !/\bpay\s+basket\b/iu.test(row.requestedAction ?? "")) continue;
    const payment = row.ok ? pending.get(key)?.shift() : undefined;
    const method = how(row.requestedAction ?? ""), cash = method === "cash";
    const issues: string[] = [];
    if (payment) {
      matched.add(key);
      const { bank, goods, picks, repeated } = payment;
      const data = bank.checkout, receipt = paid(row.result), priced = !!data?.priced;
      if (repeated) issues.push("duplicate payment id");
      if (!(bank.amount > 0)) issues.push("invalid amount");
      if (data?.party && data.party !== tillOf(place)) issues.push("wrong till");
      if (new Set([method, data?.method, how(bank.result), how(row.result.split(".")[0] ?? "")].filter(Boolean)).size > 1) issues.push("payment method");
      if (receipt && Number(receipt) !== bank.amount) issues.push("receipt amount");
      if (priced && (!receipt || !data?.id || !data.method || !data.party || !data.structured || !bank.item)) issues.push("missing receipt details");
      if (priced && !row.result.endsWith("You now hold: " + bank.item + ".")) issues.push("receipt items");
      if (priced && !picks.length) issues.push("no observed picks");
      if (picks.length && total(picks) !== bank.amount) issues.push("basket total");
      if ((data?.structured || priced) && (!sameGoods(picks, goods, priced, !!data?.marks) || !goods.length ||
        goods.some(g => g.agent !== agent || g.place !== place || g.t !== t))) issues.push("basket items");
    } else if (row.ok) issues.push("checkout succeeded without a recorded payment");
    else if (cash && /no (?:bank )?account (?:here|for you)|you (?:have no|need a) bank account/i.test(row.result)) {
      issues.push("cash payment blocked by a missing personal account");
    }
    if (issues.length) errors.push({ agent, clock, place, t, summary: issues.join(", ") });
    const picks = payment?.picks;
    attempts.push({ agent, clock, place, cash, ...(row.seq !== undefined && { seq: row.seq }), ok: row.ok, amount: payment?.bank.amount ?? null,
      ...(payment?.bank.seq !== undefined && { ledgerSeq: payment.bank.seq }),
      pickedTotal: picks?.length ? total(picks) : null, units: picks?.length ?? 0, firstPick: picks?.[0]?.t ?? null, t,
      marks: payment?.bank.checkout?.marks && !issues.length ? payment.picks.filter(p => p.reservation).length : null,
      status: issues.length ? "conflict" : !payment ? "refused" : payment.bank.checkout?.priced ? "verified"
        : payment.bank.checkout?.structured ? "itemized" : picks?.length ? "total-only" : "payment-only" });
  }
  for (const [key, list] of pending) for (const { bank, repeated } of list) {
    if (!bank.checkout?.priced && !repeated && !matched.has(key) && !(bank.checkout?.id && trace.action.some(a => a.outcomeSource === "explicit"))) continue;
    errors.push({ agent: bank.agent, clock: bank.clock, place: bank.place, t: bank.t, summary: "payment without a matching successful checkout" });
  }
  // A second unmatched charge can appear after the receipt. Mark ambiguity only for this payer, place and tick.
  for (const a of attempts) {
    if (a.ok && errors.some(e => a.agent === e.agent && a.place === e.place && a.t === e.t)) a.status = "conflict";
  }
  return { openingAccounts: trace.openingAccountIds?.length ?? null, attempts, errors };
}
