// Payments (docs/banking.md): a sale at a place is a world-record `bank` entry into the place's till that also carries
// a payment id, the place, what was bought and both sides' standing after it. Only those entries are payments: nothing
// here reads presence, needs or budgets, so a payment is always one the world settled. Pure, for the run, the page and
// the replay alike.
import { accountChange, limitChange, openingAt, replayAccounts, tillOf, type Account } from "./bank.ts";

/** The record of `noopolis.payment.v1` payments, as the world writes them and every reader parses them. */
export const PAYMENT_RECORD = "noopolis.payment.v1";

export type PaidBy = "cash" | "debit" | "credit";

/** One settled purchase: who paid which place's till how much, when, and what each side holds after it. */
export interface Payment {
  /** `pay-<n>`: the run's n-th payment, in record order. Unique for the whole run, through session resets and a restored
   * run, and the same when the run is played again. */
  id: string;
  /** Which session of the run it settled in: 0, then one more each time the clock went back (a session reset). Ticks
   * repeat across sessions; ids never do. */
  session: number;
  tick: number;
  /** Minutes since midnight and the clock text of the tick it settled on. */
  minute: number;
  time: string;
  place: string;
  buyer: string;
  /** The seller's account: the place's till (`place:<id>`). */
  seller: string;
  amount: number;
  method: PaidBy;
  item?: string | undefined;
  /** The till's balance after the payment. */
  sellerBalance: number;
  /** The buyer's account after it (debit and credit), or the cash they hold after it (cash). */
  buyerBalance: number;
  buyerOwed?: number | undefined;
}

/** The fields a sale adds to its `bank` entry. */
export type PaymentFields = Pick<Payment, "item" | "sellerBalance" | "buyerBalance" | "buyerOwed"> & { payment: string; place: string };

/** The id of a run's next payment, given how many it settled before. */
export const paymentId = (settledBefore: number): string => "pay-" + (settledBefore + 1);

type RecordEntry = { kind: string } & Readonly<Record<string, unknown>>;
const isMethod = (value: unknown): value is PaidBy => value === "cash" || value === "debit" || value === "credit";
const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const str = (value: unknown): string | undefined => (typeof value === "string" && value ? value : undefined);

/** A payment from untrusted JSON (a worker reply, a saved file), or undefined unless every field is whole. */
export function parsePayment(row: Readonly<Record<string, unknown>>): Payment | undefined {
  const id = str(row["id"]), place = str(row["place"]), buyer = str(row["buyer"]), seller = str(row["seller"]);
  const amount = num(row["amount"]), tick = num(row["tick"]), minute = num(row["minute"]), time = str(row["time"]);
  const sellerBalance = num(row["sellerBalance"]), buyerBalance = num(row["buyerBalance"]), method = row["method"], session = num(row["session"]) ?? 0;
  if (!id || !place || !buyer || !seller || seller !== tillOf(place) || amount === undefined || amount <= 0 || tick === undefined
    || minute === undefined || time === undefined || sellerBalance === undefined || buyerBalance === undefined || !isMethod(method)) return undefined;
  return { id, session, tick, minute, time, place, buyer, seller, amount, method, item: str(row["item"]), sellerBalance, buyerBalance, buyerOwed: num(row["buyerOwed"]) };
}

/** The payment a record entry settled, or undefined for any other entry (wages, transfers, withdrawals, arrivals). */
export function paymentOf(entry: RecordEntry): Payment | undefined {
  if (entry.kind !== "bank" || entry["to"] !== "place") return undefined;
  return parsePayment({ ...entry, id: entry["payment"], buyer: entry["agent"], seller: entry["party"], amount: entry["sum"], method: entry["from"] });
}

/** Every payment in a record, in the order the world settled them, each with its session: the record's explicit
 * `session` entries mark each time the clock went back (a silent rewind), so no tick arithmetic decides it. */
export function paymentsOf(record: readonly RecordEntry[], from = 0): Payment[] {
  const out: Payment[] = [];
  let session = 0;
  for (const [at, entry] of record.entries()) {
    if (entry.kind === "session") session = num(entry["session"]) ?? session + 1;
    const payment = at >= from ? paymentOf(entry) : undefined;
    if (payment) out.push({ ...payment, session });
  }
  return out;
}

/** Where a run's money started: `design` (the design's values when the run began) or `legacy` (the balances a save from
 * before openings were recorded held when it was restored). */
export type OpeningSource = "design" | "legacy";
/** What a legacy save held besides its balances: `holdings` only, or also its `receipts` (the `bank` entries it kept).
 * Those receipts stay in the record, verbatim and before the opening; the opening's balances already include them. */
export type PriorRecord = "holdings" | "receipts";

/** The fields of a run's `opening` entry, written once when its money starts: every account then, and where it came from.
 * A replay starts here, never from the design as it is now, so editing the design later changes no past run. */
export interface OpeningFields { accounts: Record<string, Account>; source: OpeningSource; prior?: PriorRecord }
export interface Opening { accounts: Map<string, Account>; source: OpeningSource; prior?: PriorRecord | undefined; at: number }

const isAccount = (value: unknown): value is Account => typeof value === "object" && value !== null && "balance" in value && "owed" in value
  && "limit" in value && typeof value.balance === "number" && typeof value.owed === "number" && typeof value.limit === "number";

/** The run's opening accounts from its record, or undefined for a record without an `opening` entry. */
/** The run's opening from its record (its accounts, source and record index), or undefined without an `opening` entry. */
export function openingOf(record: readonly RecordEntry[]): Opening | undefined {
  const at = record.findIndex((each) => each.kind === "opening"), entry = record[at], accounts = entry?.["accounts"], source = entry?.["source"];
  if (!entry || !accounts || typeof accounts !== "object" || (source !== "design" && source !== "legacy")) return undefined;
  const prior = entry["prior"] === "holdings" || entry["prior"] === "receipts" ? entry["prior"] : undefined;
  return { accounts: new Map(Object.entries(accounts).flatMap(([id, account]) => (isAccount(account) ? [[id, { ...account }] as const] : []))), source, prior, at };
}

/** How many payments a record holds: the count the next payment's id follows. */
export const paymentCount = (record: readonly RecordEntry[]): number => record.reduce((count, entry) => count + (paymentOf(entry) ? 1 : 0), 0);

/** The number the next payment's id takes: the record's count, or, after an opening that names the run's `next` (a
 * What if arm opened on a run's money), that number plus the payments since, so no arm reuses a run's receipt id. */
export function nextPaymentNumber(record: readonly RecordEntry[]): number {
  const opened = openingAt(record), next = opened < 0 ? undefined : num(record[opened]?.["next"]);
  return next === undefined ? paymentCount(record) : next + paymentCount(record.slice(opened + 1));
}

/** What is wrong with a record's payments, or [] when every one is settled: ids unique, each till's balance after a
 * payment equal to the replayed accounts', each card buyer's too, and every till's takings equal to its payments. */
export function paymentProblems(opening: ReadonlyMap<string, Account>, record: readonly RecordEntry[]): string[] {
  const problems: string[] = [], seen = new Set<string>(), accounts = new Map([...opening].map(([id, account]) => [id, { ...account }]));
  // Receipts before the record's opening entry are in its balances already: their ids count, their moves do not.
  // By position, never by object: a record may hold the same receipt object twice, once on each side of the opening.
  const opened = openingAt(record);
  for (const [at, entry] of record.entries()) {
    const limit = at > opened ? limitChange(entry) : undefined, held = limit ? accounts.get(limit.agent) : undefined;
    if (limit && held) accounts.set(limit.agent, { ...held, limit: limit.limit });
    if (entry.kind !== "bank") continue;
    if (at < opened) {
      const prior = paymentOf(entry);
      if (prior && seen.has(prior.id)) problems.push("payment " + prior.id + " recorded twice");
      if (prior) seen.add(prior.id);
      continue;
    }
    // Each entry moves the accounts exactly as the replay does, then its payment is checked against them.
    for (const [id, account] of replayAccounts(accounts, [entry])) accounts.set(id, account);
    const payment = paymentOf(entry);
    if (entry["to"] === "place" && entry["payment"] !== undefined && !payment) problems.push("malformed payment " + String(entry["payment"]));
    if (!payment) continue;
    if (seen.has(payment.id)) problems.push("payment " + payment.id + " recorded twice");
    seen.add(payment.id);
    if (accounts.get(payment.seller)?.balance !== payment.sellerBalance) problems.push(payment.id + ": till holds " + accounts.get(payment.seller)?.balance + ", payment says " + payment.sellerBalance);
    if (payment.method !== "cash" && accounts.get(payment.buyer)?.balance !== payment.buyerBalance) problems.push(payment.id + ": buyer holds " + accounts.get(payment.buyer)?.balance + ", payment says " + payment.buyerBalance);
    if (payment.method === "credit" && accounts.get(payment.buyer)?.owed !== payment.buyerOwed) problems.push(payment.id + ": buyer owes " + accounts.get(payment.buyer)?.owed + ", payment says " + payment.buyerOwed);
    if (accountChange({ from: payment.method, to: "place", sum: payment.amount }).other !== payment.amount) problems.push(payment.id + ": the till did not take the amount");
  }
  return problems;
}

/** `paymentProblems` from the run's own recorded opening (a legacy save's receipts before it are already in its
 * balances); a record without one is a problem in itself. */
export function runProblems(record: readonly RecordEntry[]): string[] {
  const opening = openingOf(record);
  return opening ? paymentProblems(opening.accounts, record) : ["the record has no opening entry"];
}

/** The session the run is in now: the last `session` entry's, or 0. A rewind with no sale since still counts. */
export function currentSession(record: readonly RecordEntry[]): number {
  const entry = record.findLast((each) => each.kind === "session");
  return entry ? num(entry["session"]) ?? 0 : 0;
}

/** A page of payments for a reader that polls: the run's payments from the `from`-th on (a count, so it holds when a
 * restored run's record is shorter), where the next read starts and the session the run is in now. A `from` past the
 * run's payments means another run, so the page starts over from 0. */
export interface PaymentsPage { payments: Payment[]; from: number; next: number; session: number }
export function paymentsSince(record: readonly RecordEntry[], from: number): PaymentsPage {
  const all = paymentsOf(record), start = from > all.length ? 0 : Math.max(0, from);
  return { payments: all.slice(start), from: start, next: all.length, session: currentSession(record) };
}
