import { describe, expect, it } from "vitest";
import { moveMoney, openAccount, replayAccounts, balanceText, type Account, type BankEntry } from "./bank.ts";
import type { Item } from "./bundle-schema.ts";

const cash = (count: number): Item => ({ id: "cash", kind: "money", label: "cash", count });
const debit: Item = { id: "d", kind: "token", label: "debit card", count: 1 };
const credit: Item = { id: "c", kind: "token", label: "credit card", count: 1 };
const account = (balance: number, limit = 0, owed = 0): Account => ({ balance, owed, limit });

describe("accounts", () => {
  it("opens with the package's balance and credit limit", () => {
    expect(openAccount({ balance: 100, creditLimit: 200 })).toEqual({ balance: 100, owed: 0, limit: 200 });
    expect(openAccount()).toEqual({ balance: 0, owed: 0, limit: 0 });
  });

  it("withdraws cash out of the account, never past its balance or the machine's cap", () => {
    const done = moveMoney({ from: "account", to: "cash", sum: 20, max: 200 }, { items: [cash(3)], account: account(50) });
    expect(done).toEqual({ ok: true, items: [cash(23)], account: account(30) });
    expect(moveMoney({ from: "account", to: "cash", sum: 60 }, { items: [], account: account(50) })).toEqual({ ok: false, why: "Your account holds only 50." });
    expect(moveMoney({ from: "account", to: "cash", sum: 300, max: 200 }, { items: [], account: account(500) })).toMatchObject({ ok: false });
    expect(moveMoney({ from: "account", to: "cash", sum: 0 }, { items: [], account: account(50) })).toMatchObject({ ok: false });
  });

  it("deposits held cash, only as much as is held", () => {
    expect(moveMoney({ from: "cash", to: "account", sum: 5 }, { items: [cash(5)], account: account(0) })).toEqual({ ok: true, items: [], account: account(5) });
    expect(moveMoney({ from: "cash", to: "account", sum: 6 }, { items: [cash(5)], account: account(0) })).toEqual({ ok: false, why: "You hold only cash 5." });
  });

  it("pays by debit card from the account into the till, and needs the card", () => {
    const till = account(0);
    expect(moveMoney({ from: "debit", to: "place", sum: 4 }, { items: [debit], account: account(10) }, till))
      .toEqual({ ok: true, items: [debit], account: account(6), other: account(4) });
    expect(moveMoney({ from: "debit", to: "place", sum: 4 }, { items: [], account: account(10) }, till)).toEqual({ ok: false, why: "You have no debit card." });
  });

  it("pays by credit card up to the limit and owes it; paying off never goes past the debt", () => {
    const paid = moveMoney({ from: "credit", to: "place", sum: 150 }, { items: [credit], account: account(0, 200) }, account(0));
    expect(paid).toMatchObject({ ok: true, account: account(0, 200, 150) });
    expect(moveMoney({ from: "credit", to: "place", sum: 60 }, { items: [credit], account: account(0, 200, 150) }, account(0)))
      .toEqual({ ok: false, why: "Your credit card has 50 left to spend." });
    expect(moveMoney({ from: "account", to: "credit", sum: 100 }, { items: [], account: account(300, 200, 150) })).toMatchObject({ ok: true, account: account(200, 200, 50) });
    expect(moveMoney({ from: "account", to: "credit", sum: 100 }, { items: [], account: account(300, 200, 50) })).toEqual({ ok: false, why: "You owe only 50 on your credit card." });
  });

  it("transfers to a person's account and refuses without an account", () => {
    expect(moveMoney({ from: "account", to: "person", sum: 10 }, { items: [], account: account(10) }, account(1))).toMatchObject({ ok: true, other: account(11) });
    expect(moveMoney({ from: "account", to: "person", sum: 10 }, { items: [] }, account(1))).toEqual({ ok: false, why: "You have no bank account." });
    expect(moveMoney({ from: "account", to: "account", sum: 10 }, { items: [], account: account(10) })).toMatchObject({ ok: false });
  });

  it("reads the balance and the card's debt", () => {
    expect(balanceText(account(12, 100, 30))).toBe("Your account holds 12. Your credit card owes 30 of its 100 limit.");
    expect(balanceText(account(12))).toBe("Your account holds 12.");
  });

  it("replays every account from the record alone, and refuses a record that breaks the rules", () => {
    const opening = new Map([["ana", account(50, 100)], ["max", account(0)]]);
    const record: ({ kind: string } | BankEntry)[] = [
      { kind: "arrive" },
      { kind: "bank", agent: "ana", from: "account", to: "cash", sum: 20 },
      { kind: "bank", agent: "ana", from: "credit", to: "place", sum: 30, party: "place:cafe" },
      { kind: "bank", agent: "ana", from: "account", to: "person", sum: 10, party: "max" },
    ];
    const after = replayAccounts(opening, record);
    expect(after.get("ana")).toEqual(account(20, 100, 30));
    expect(after.get("max")).toEqual(account(10));
    expect(after.get("place:cafe")).toEqual(account(30));
    expect(opening.get("ana")).toEqual(account(50, 100));
    expect(() => replayAccounts(opening, [{ kind: "bank", agent: "ana", from: "account", to: "cash", sum: 60 } as BankEntry])).toThrow(/does not replay/);
  });

  it("replays a credit limit set while the run played from that entry on, once", () => {
    const opening = new Map([["ana", account(0, 0)], ["place:cafe", account(0)]]);
    const buy = { kind: "bank", agent: "ana", from: "credit", to: "place", sum: 30, party: "place:cafe" };
    expect(() => replayAccounts(opening, [buy])).toThrow(/does not replay/);
    const raise = { kind: "limit", agent: "ana", limit: 200 }, malformed = { kind: "limit", agent: "ana", limit: -1 };
    const after = replayAccounts(opening, [raise, buy]);
    expect(after.get("ana")).toEqual(account(0, 200, 30));
    expect(after.get("place:cafe")).toEqual(account(30));
    expect(replayAccounts(opening, [malformed]).get("ana"), "a malformed limit changes nothing").toEqual(account(0, 0));
  });
});
