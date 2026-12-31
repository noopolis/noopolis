import { renderScreenplay } from "./behavior-screenplay.ts";
import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const next = (item: string, tick: number) => ({ kind: "hand", item, tick, place: "market", agent: "lucia", to: "nico", transferId: "hand-" + tick });
const wake = (items: string) => ({ kind: "wake", tick: 18, agent: "nico", place: "market",
  text: "People: Lucía @lucia (next to you, holds out " + items + " to you)." });
const phone = next("phone", 5);
const use = { kind: "verb", agent: "lucia", tick: 10, place: "market", verb: "use", params: { thing: "phone", action: "check balance" }, ok: true };
const read = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: [{ kind: "arrive", agent: "lucia", place: "market", tick: 0 }, ...worldEvents], simSecondsPerTick: 1 });
const check = (...events: Record<string, unknown>[]) => auditBehavior(read(...events)).review.handoffContext.displayed;

it("links the visible list to earlier direct offers, including a device used in between", () => {
  const events = [phone, next("book", 6), next("cup of tea", 7), use, wake("phone and book and cup of tea (drink)")];
  expect(check(...events)).toMatchObject({ observed: 1, unmatched: 0, rows: [
    { agent: "lucia", to: "nico", earlier: 5, t: 18, labels: ["phone", "book", "cup of tea"], used: ["phone"] },
  ] });
  const seen = observerTimeline(read(...events)).pairs.find(p => p.label.includes("3 items held out"));
  expect(seen).toMatchObject({ first: { clock: "00:00:05" }, last: { clock: "00:00:18" } });
  expect(check(phone, { ...use, ok: false }, wake("phone")).rows[0]?.used).toEqual([]);
  expect(check(phone, use, next("phone", 13), wake("phone")).rows[0]?.used).toEqual([]);
});

it("uses only the explicit observer line for one named giver and one recipient", () => {
  const text = wake("phone").text + "\nSomeone said “I hold out cash.”";
  expect(check(phone, { ...wake("phone"), text }, { ...wake("phone"), text: "09:25." })).toMatchObject({ observed: 1, rows: [{ labels: ["phone"] }] });
  expect(check(phone, { ...wake("phone"), text: "Recall: " + text }).observed).toBe(0);
  expect(check(phone, { ...next("book", 6), agent: "other" }, wake("phone and book")).unmatched).toBe(1);
  for (const other of [{ agent: "rosa" }, { place: "home" }, { text: text.replace("@lucia", "@luciana") }])
    expect(check(phone, { ...wake("phone"), ...other }).rows).toEqual([]);
  expect(check(phone, next("book", 6), { ...wake("book"), text: text.split("\n")[0] + " Other @other (holds out book to you)." }))
    .toMatchObject({ observed: 2, unmatched: 1, rows: [{ agent: "lucia", labels: ["phone"] }] });
});

it("refuses to split a product label or combine a pickup, old session or later gesture", () => {
  expect(check(next("pen and paper", 3), wake("pen and paper")).rows).toEqual([]);
  const took = { kind: "take", tick: 10, agent: "nico", from: "lucia", item: "phone", transferId: phone.transferId };
  for (const stop of [took, { kind: "session", tick: 11 }, { kind: "arrive", agent: "lucia", tick: 12, place: "home" }])
    expect(check(phone, stop, wake("phone")).rows).toEqual([]);
  expect(check(phone, { ...wake("phone"), tick: 195 }).rows).toEqual([]);
  expect(check({ ...wake("phone"), tick: 5 }, phone).rows).toEqual([]);
  expect(check(phone, wake("phone and phone")).rows).toEqual([]);
});

it("shows when an item is pulled back, without inferring a pickup or a new offer", () => {
  const pulled = { ...phone, kind: "withdraw-offer", tick: 15 };
  const trace = read(phone, pulled, wake("phone"));
  const text = renderScreenplay(trace, { observableOnly: true });
  expect(text).toContain("lucia draws back phone");
  expect(text).not.toContain("nico takes phone");
  const report = auditBehavior(trace).review.handoffContext;
  expect(report.offers).toHaveLength(1);
  expect(report.displayed.rows).toEqual([]);
  expect(check(phone, pulled, next("phone", 17), wake("phone")).rows).toHaveLength(1);
});
