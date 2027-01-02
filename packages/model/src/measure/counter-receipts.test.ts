import { expect, it } from "vitest";
import { buildBehaviorTrace } from "./index.ts";
import { counterReceipts } from "./counter-receipts.ts";

const notice = "Alex Lee paid $2 in cash for milk";
const cue = "00:00 at this till Alex Lee paid";
const sale = { tick: 1, kind: "bank", agent: "a", place: "shop", payment: "one", action: "pay basket in cash",
  sum: 2, counter: { notice, customer: "Alex Lee", staff: ["b"] } };
const wake = { tick: 5, kind: "wake", agent: "b", place: "shop", text: notice, tillNotices: ["one"] };
const count = (...worldEvents: Record<string, unknown>[]) => counterReceipts(buildBehaviorTrace({
  durationSec: 300, simSecondsPerTick: 1, worldEvents: [{ tick: 0, kind: "arrive", place: "shop", agent: "b" }, ...worldEvents],
}));

it("needs both the notification ID and words, and a distinct subsequent decision", () => {
  expect(count(sale, { ...wake, text: "" })).toMatchObject([{ seenSec: null }]);
  expect(count(sale, { ...wake, tillNotices: ["other"] })).toMatchObject([{ seenSec: null }]);
  expect(count(sale, { ...wake, text: notice + ". " + cue })).toMatchObject([{ seenSec: 4, nextSec: null, premature: true }]);
  expect(count(sale, wake, { tick: 6, kind: "go", agent: "b", place: "cafe" }, { ...wake, tick: 7, text: cue }))
    .toMatchObject([{ seenSec: 4, nextSec: null, recalledSec: null }]);
});

it("keeps receipt ids distinct but withholds attribution of identical minute-level reminders", () => {
  const again = { ...sale, tick: 12, payment: "two" };
  expect(count(sale, wake, again, { ...wake, tick: 16, text: cue, tillNotices: [] })).toMatchObject([
    { seenSec: 4, nextSec: 15, recalledSec: null, ambiguous: true },
    { seenSec: null, recalledSec: null, ambiguous: true, premature: false },
  ]);
});

it("leaves earlier archives and malformed staff metadata unscored", () => {
  expect(count({ ...sale, counter: null }, wake)).toEqual([]);
  expect(count({ ...sale, counter: { ...sale.counter, staff: [null] } }, wake)).toEqual([]);
  expect(count({ ...sale, counter: { ...sale.counter, staff: ["b", "b"] } }, wake)).toHaveLength(1);
});
