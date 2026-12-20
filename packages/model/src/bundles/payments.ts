// Payments (docs/banking.md): a sale at a place is a world-record `bank` entry into the place's till that also carries
// a payment id, the place, what was bought and both sides' standing after it. Only those entries are payments: nothing
// here reads presence, needs or budgets, so a payment is always one the world settled. Pure, for the run, the page and
// the replay alike.
import { accountChange, replayAccounts, tillOf, type Account } from "./bank.ts";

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

/** Where a run's money started: `design` (the design's values when the run began) or `legacy` (balances a save from
 * before receipts were kept restored, attributed as the opening because no receipts explain them). */
export type OpeningSource = "design" | "legacy";

/** The fields of a run's `opening` entry, written once when its money starts: every account then, and where it came from.
 * A replay starts here, never from the design as it is now, so editing the design later changes no past run. */
export interface OpeningFields { accounts: Record<string, Account>; source: OpeningSource }

const isAccount = (value: unknown): value is Account => typeof value === "object" && value !== null && "balance" in value && "owed" in value
  && "limit" in value && typeof value.balance === "number" && typeof value.owed === "number" && typeof value.limit === "number";

/** The run's opening accounts from its record, or undefined for a record without an `opening` entry. */
export function openingOf(record: readonly RecordEntry[]): { accounts: Map<string, Account>; source: OpeningSource } | undefined {
  const entry = record.find((each) => each.kind === "opening"), accounts = entry?.["accounts"], source = entry?.["source"];
  if (!entry || !accounts || typeof accounts !== "object" || (source !== "design" && source !== "legacy")) return undefined;
  return { accounts: new Map(Object.entries(accounts).flatMap(([id, account]) => (isAccount(account) ? [[id, { ...account }] as const] : []))), source };
}

/** How many payments a record holds: the count the next payment's id follows. */
export const paymentCount = (record: readonly RecordEntry[]): number => record.reduce((count, entry) => count + (paymentOf(entry) ? 1 : 0), 0);

/** What is wrong with a record's payments, or [] when every one is settled: ids unique, each till's balance after a
 * payment equal to the replayed accounts', each card buyer's too, and every till's takings equal to its payments. */
export function paymentProblems(opening: ReadonlyMap<string, Account>, record: readonly RecordEntry[]): string[] {
  const problems: string[] = [], seen = new Set<string>(), accounts = new Map([...opening].map(([id, account]) => [id, { ...account }]));
  for (const entry of record) {
    if (entry.kind !== "bank") continue;
    // Each entry moves the accounts exactly as the replay does, then its payment is checked against them.
    const replayed = replayAccounts(accounts, [entry]);
    for (const [id, account] of replayed) accounts.set(id, account);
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

/** `paymentProblems` from the run's own recorded opening; a record without one is a problem in itself. */
export function runProblems(record: readonly RecordEntry[]): string[] {
  const opening = openingOf(record);
  return opening ? paymentProblems(opening.accounts, record) : ["the record has no opening entry"];
}

/** A page of payments for a reader that polls: those settled at record entries `from` on, and where the next read starts.
 * A `from` past the record's end means the run was reset, so the page starts over from 0. */
export interface PaymentsPage { payments: Payment[]; from: number; next: number }
export function paymentsSince(record: readonly RecordEntry[], from: number): PaymentsPage {
  const start = from > record.length ? 0 : Math.max(0, from);
  return { payments: paymentsOf(record, start), from: start, next: record.length };
}
