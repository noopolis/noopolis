// Account rules (docs/banking.md): what a money move does to held cash, the actor's account and the other side. Pure
// and the same for every body: the use verb, a mechanical errand and the replay all go through `accountChange`.
import type { Item, MoneySource, MoneyTarget } from "./bundle-schema.ts";
import { CREDIT_CARD, DEBIT_CARD, type BankingSettings } from "./banking.ts";
import { addItem, CASH, findItem, removeItem } from "./items.ts";

/** An account: what it holds, what its credit card owes and how far that card may go. A place's till has no card. */
export interface Account { balance: number; owed: number; limit: number }
export const openAccount = (opening?: BankingSettings): Account => ({ balance: opening?.balance ?? 0, owed: 0, limit: opening?.creditLimit ?? 0 });

/** The account id of a place's till: card sales pay into it, and its payroll pays wages from it. */
export const tillOf = (placeId: string): string => "place:" + placeId;

/** A money move with its sum settled. */
export interface Move { from: MoneySource; to: MoneyTarget; sum: number; max?: number | undefined }
/** The actor's side: what it holds and its account, if it has one. */
export interface Purse { items: readonly Item[]; account?: Account | undefined }
export type MoveResult = { ok: true; items: Item[]; account?: Account; other?: Account } | { ok: false; why: string };

/** How a move changes the actor's balance and card debt and the other side's balance. The run and the replay apply it. */
export function accountChange(move: Pick<Move, "from" | "to" | "sum">): { balance: number; owed: number; other: number } {
  const out = { balance: 0, owed: 0, other: 0 };
  if (move.from === "account" || move.from === "debit") out.balance -= move.sum;
  if (move.from === "credit") out.owed += move.sum;
  if (move.to === "account") out.balance += move.sum;
  if (move.to === "credit") out.owed -= move.sum;
  if (move.to === "person" || move.to === "place") out.other += move.sum;
  return out;
}

const fail = (why: string): MoveResult => ({ ok: false, why });
const usesAccount = (move: Move): boolean => move.from !== "cash" || move.to === "account" || move.to === "credit";

/** Why an account would break the rules after a change: overdrawn, over its credit limit, or paid past its debt. */
export function accountProblem(account: Account, change: { balance: number; owed: number }): string | undefined {
  if (account.balance + change.balance < 0) return "Your account holds only " + account.balance + ".";
  if (account.owed + change.owed > account.limit) return "Your credit card has " + (account.limit - account.owed) + " left to spend.";
  if (account.owed + change.owed < 0) return "You owe only " + account.owed + " on your credit card.";
  return undefined;
}

/** Carries out a move for `actor`, paying into `other` (a person's account or a place's till) when it goes there. */
export function moveMoney(move: Move, actor: Purse, other?: Account, cashId = "cash"): MoveResult {
  if (!Number.isInteger(move.sum) || move.sum <= 0) return fail("Name a whole sum above 0.");
  if (move.max !== undefined && move.sum > move.max) return fail("At most " + move.max + " at a time.");
  if (move.from === move.to || (move.from !== "cash" && move.from !== "credit" && move.to === "account")) return fail("That moves money nowhere.");
  const account = actor.account;
  if (usesAccount(move) && !account) return fail("You have no bank account.");
  if (move.from === "debit" && !findItem(actor.items, DEBIT_CARD)) return fail("You have no debit card.");
  if (move.from === "credit" && !findItem(actor.items, CREDIT_CARD)) return fail("You have no credit card.");
  if ((move.to === "person" || move.to === "place") && !other) return fail("There is no account to pay into.");
  let items = [...actor.items];
  if (move.from === "cash") {
    const held = findItem(items, CASH)?.count ?? 0;
    if (held < move.sum) return fail("You hold only cash " + held + ".");
    items = removeItem(items, CASH, move.sum).items;
  }
  const change = accountChange(move);
  const problem = account && accountProblem(account, change);
  if (problem) return fail(problem);
  if (move.to === "cash") items = addItem(items, { id: cashId, kind: "money", label: CASH, count: move.sum });
  return {
    ok: true, items,
    ...(account && { account: { ...account, balance: account.balance + change.balance, owed: account.owed + change.owed } }),
    ...(other && change.other && { other: { ...other, balance: other.balance + change.other } }),
  };
}

/** What checking a balance reads back. */
export const balanceText = (account: Account): string =>
  "Your account holds " + account.balance + "." + (account.limit ? " Your credit card owes " + account.owed + " of its " + account.limit + " limit." : "");

/** One money move as the world record keeps it: who moved what where, and whose account it paid into. */
export interface BankEntry { kind: "bank"; agent: string; from: MoneySource; to: MoneyTarget; sum: number; party?: string }
const isBankEntry = (entry: { kind: string }): entry is BankEntry => entry.kind === "bank";

/** A credit limit set while the run played (`kind: "limit"`): the account and its new limit, or undefined. */
export function limitChange(entry: { kind: string }): { agent: string; limit: number } | undefined {
  if (entry.kind !== "limit" || !("agent" in entry) || !("limit" in entry)) return undefined;
  const { agent, limit } = entry;
  return typeof agent === "string" && typeof limit === "number" && Number.isInteger(limit) && limit >= 0 ? { agent, limit } : undefined;
}

/** Where a record's money starts: the entries after its `opening` entry, or all of them when it has none. Moves before
 * the opening (an older save's receipts) are already in the opening's balances, so no replay counts them again. */
export function afterOpening<T extends { kind: string }>(record: readonly T[]): readonly T[] {
  return record.slice(openingAt(record) + 1);
}

/** The position of a record's `opening` entry, or -1 when it has none: entries after it are the ones replayed. */
export const openingAt = (record: readonly { kind: string }[]): number => record.findIndex((entry) => entry.kind === "opening");

/** Every account after a run, rebuilt from its opening accounts and the world record alone, from the record's opening
 * entry on (`afterOpening`). Throws on a record that breaks the account rules, so a tampered or partial record never
 * replays quietly. */
export function replayAccounts(opening: ReadonlyMap<string, Account>, record: readonly { kind: string }[]): Map<string, Account> {
  const accounts = new Map([...opening].map(([id, account]) => [id, { ...account }]));
  for (const entry of afterOpening(record)) {
    const limit = limitChange(entry), held = limit ? accounts.get(limit.agent) : undefined;
    if (limit && held) accounts.set(limit.agent, { ...held, limit: limit.limit });
    if (!isBankEntry(entry)) continue;
    const change = accountChange(entry);
    const mine = accounts.get(entry.agent);
    if (mine && (change.balance || change.owed)) {
      const problem = accountProblem(mine, change);
      if (problem) throw Error("The record does not replay: " + entry.agent + ": " + problem);
      accounts.set(entry.agent, { ...mine, balance: mine.balance + change.balance, owed: mine.owed + change.owed });
    }
    if (entry.party && change.other) {
      const theirs = accounts.get(entry.party) ?? openAccount();
      accounts.set(entry.party, { ...theirs, balance: theirs.balance + change.other });
    }
  }
  return accounts;
}
