import { describe, expect, it } from "vitest";
import { CREDIT_CARD, DEBIT_CARD } from "./banking.ts";
import { applyLiveEdit, editEntry, holdingAt, itemPackage, supportedItems, type Holding } from "./live-edit.ts";

const cash = { id: "cash", kind: "money" as const, label: "cash", count: 20 };
const start: Holding = { items: [cash], clothes: { top: "shirt" }, account: { balance: 100, owed: 0, limit: 200 } };
const all = ["banking", "clothing"];

describe("live edits", () => {
  it("adds, counts and removes items", () => {
    const phone = { id: "phone-1", kind: "tool" as const, label: "phone", count: 1 };
    const added = applyLiveEdit(start, { op: "add", item: phone }, []);
    expect(added.items.map((item) => item.label)).toEqual(["cash", "phone"]);
    expect(applyLiveEdit(added, { op: "count", item: "cash", count: 5 }, []).items[0]?.count).toBe(5);
    expect(applyLiveEdit(added, { op: "remove", item: "phone-1" }, []).items).toEqual([cash]);
    expect(() => applyLiveEdit(start, { op: "count", item: "cash", count: 0 }, [])).toThrow(/whole count/);
    expect(() => applyLiveEdit(start, { op: "remove", item: "gone" }, [])).toThrow(/no longer holds/);
  });

  it("puts a garment on and takes one off only while Clothing is installed", () => {
    const coat = applyLiveEdit(start, { op: "wear", garment: "coat" }, all);
    expect(coat.clothes).toEqual({ top: "shirt", outerwear: "coat" });
    expect(applyLiveEdit(coat, { op: "take-off", slot: "top" }, all).clothes).toEqual({ outerwear: "coat" });
    expect(() => applyLiveEdit(start, { op: "wear", garment: "coat" }, ["banking"])).toThrow(/Clothing is not installed/);
  });

  it("toggles cards only while Banking is installed, and adds a card item only then", () => {
    const debit = applyLiveEdit(start, { op: "card", card: DEBIT_CARD, on: true }, all);
    expect(debit.items.map((item) => item.label)).toEqual(["cash", DEBIT_CARD]);
    expect(applyLiveEdit(debit, { op: "card", card: DEBIT_CARD, on: true }, all)).toBe(debit);
    expect(applyLiveEdit(debit, { op: "card", card: DEBIT_CARD, on: false }, all).items).toEqual([cash]);
    expect(() => applyLiveEdit(start, { op: "card", card: CREDIT_CARD, on: true }, ["clothing"])).toThrow(/Banking is not installed/);
    expect(() => applyLiveEdit(start, { op: "add", item: { id: "c", kind: "token", label: CREDIT_CARD, count: 1 } }, [])).toThrow(/Banking/);
  });

  it("keeps a package's items on the agent but hides them where the package is not installed", () => {
    const card = { id: "card", kind: "token" as const, label: DEBIT_CARD, count: 1 };
    expect(itemPackage("Debit card")).toBe("banking");
    expect(itemPackage("cash")).toBeUndefined();
    expect(supportedItems([cash, card], [])).toEqual([cash]);
    expect(supportedItems([cash, card], ["banking"])).toEqual([cash, card]);
  });
});

describe("holdingAt", () => {
  it("replays an operator edit from the record at the tick it was made, never before", () => {
    const after = applyLiveEdit(start, { op: "wear", garment: "umbrella" }, all);
    const record = [
      { kind: "arrive", agent: "ada", tick: 3 },
      { ...editEntry("ada", { op: "wear", garment: "umbrella" }, after), tick: 7, minute: 487, time: "08:07" },
      { kind: "holding", agent: "bo", holding: { items: [] }, tick: 8 },
    ];
    expect(holdingAt(start, record, "ada", 6)).toBe(start);
    expect(holdingAt(start, record, "ada", 7)?.clothes).toEqual({ top: "shirt", accessory: "umbrella" });
    expect(holdingAt(start, record, "ada", 50)).toBe(after);
    expect(holdingAt(undefined, record, "bo", 8)).toEqual({ items: [] });
    expect(record[1]).toMatchObject({ kind: "edit", by: "operator", agent: "ada", edit: { op: "wear", garment: "umbrella" } });
  });
});
