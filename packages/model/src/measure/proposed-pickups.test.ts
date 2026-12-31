import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, type MeasureWorldEvent } from "./index.ts";
import { fetchWording, matchesItem, pickupCounts } from "./proposed-pickups.ts";

test("extracts a limited first-person item phrase without swallowing the next action or another speaker", () => {
  for (const [words, objects] of [
    ["In a minute, I’ll go and grab us some milk and eggs, then we can eat.", ["milk", "eggs"]],
    ["I will also fetch my sewing kit after breakfast.", ["sewing kit"]],
    ["I'm going to pick up the tape and check the windows.", ["tape"]],
    ["I am going to get a cup of tea for you.", ["cup of tea"]],
    ["I'll grab those pencils and you get a book.", ["pencils"]],
    ["I'll get the bread we need. I'll buy some bread.", ["bread"]],
    ["I’ll grab a large cardboard box from the desk.", ["large cardboard box"]],
    ["I'll get you the book and then take a nap.", ["book"]],
  ] as const) expect(fetchWording(words).items, words).toEqual(objects);
  for (const words of ["I'll get dressed.", "I'll get us started.", "Let's grab the milk.", "We’ll get eggs.",
    "I won't get the mail.", "Will I grab some flour?", "I'll get it.", "I'll get the coffee ready.", "I'll grab a quick bite.",
    "I'm getting milk.", "I'll get back before you leave.", "I'll get on the bus.", "I’ll grab something on the way.",
    "I'll check the milk with Dad.", "I'll go check if I can grab milk.", "I'll try to get the flour.", "I'll get your attention."])
    expect(fetchWording(words).items, words).toEqual([]);
  expect(pickupCounts([{ text: "I'll grab the bread and milk." }, { text: "I'll get ready." }]))
    .toEqual({ lines: 2, grab: 1, named: 1, items: 2 });
});

test("match label endings literally without conflating equipment, broader categories or similar strings", () => {
  expect(matchesItem("roll of tape", "tape")).toBe(true);
  expect(matchesItem("Brand flour from pantry", "flour")).toBe(true);
  expect(matchesItem("Ana's colored pencils", "colored pencils")).toBe(true);
  for (const [label, target] of [["milk jug", "milk"], ["buttermilk", "milk"], ["apples", "fruit"],
    ["light bulb", "red light bulb"], ["coffee", "cup of coffee"], ["", "milk"], ["milk", ""]] as const)
    expect(matchesItem(label, target)).toBe(false);
});

const at = (tick: number, kind: string, rest: Record<string, unknown>) => ({ tick, agent: "a", place: "flat", kind, ...rest });
const say = at(5, "say", { text: "I'll grab milk and bread.", line: "s" });
const take = at(12, "take", { item: "fresh bread" });
const pick = at(24, "pick", { item: "whole milk" });
const paid = at(35, "bank", { sum: 22, action: "pay basket by debit", goods: [{ label: "whole milk", count: 1 }, { label: "fresh bread", count: 1 }] });
const trace = (rows: MeasureWorldEvent[], durationSec = 400) => buildBehaviorTrace({ worldEvents: [at(0, "arrive", {}), ...rows], simSecondsPerTick: 1, durationSec });
const read = (rows: MeasureWorldEvent[], durationSec = 400) => auditBehavior(trace(rows, durationSec)).review.proposedPickups;

test("two proposals and two items can refer to a single receipt, with pickups, basket selection and payment separate", () => {
  const events = [say, { ...say, tick: 10, line: "s2" }, take, pick, paid];
  const data = read(events);
  expect(data.summary).toMatchObject({ named: 2, items: 4, pickups: 1, selections: 1, payments: 1, linked: 2, full: 2 });
  expect(data.rows[0]?.items).toMatchObject([
    { item: "milk", pickup: null, selection: { afterSec: 19 }, purchase: { afterSec: 30 } },
    { item: "bread", pickup: { afterSec: 7 }, selection: null, purchase: { afterSec: 30 } },
  ]);
  const timeline = observerTimeline(trace(events));
  expect(timeline.summary.continuity.proposedPickups).toEqual(data.summary);
  expect(timeline.pairs.filter(r => r.label.includes("named pickup"))).toHaveLength(4);
});

test("exclude earlier or late events, unobserved claims, other people and unverified ledger text", () => {
  const same = { ...take, tick: 5 }, no = { ...paid, goods: undefined, item: "milk" };
  const refused = at(12, "verb", { verb: "take", params: { item: "milk" }, ok: false });
  const d = read([same, say, { ...take, agent: "b" }, refused, no, { ...pick, tick: 306 }]);
  expect(d.summary).toMatchObject({ named: 1, linked: 0, refused: 1, pickups: 0, selections: 0, payments: 0 });
  expect(d.rows[0]?.items[0]?.refusal?.afterSec).toBe(7);
  const claimed = at(11, "verb", { verb: "pick", params: { item: "milk" }, ok: true });
  const inferred = at(12, "verb", { verb: "take", params: { item: "bread" }, result: "impossible" });
  expect(read([say, claimed, inferred]).summary).toMatchObject({ selections: 0, pickups: 0, refused: 0 });
  expect(read([say, same]).summary.pickups).toBe(1);
  expect(read([say, { ...take, tick: 305 }]).summary.pickups).toBe(1);
  expect(read([say, { ...take, tick: 305 }], 305).summary).toMatchObject({ pickups: 0, full: 0 });
  expect(read([say, pick], 26).summary).toMatchObject({ pickups: 0, selections: 1, payments: 0, full: 0 });
  expect(read([{ ...say, kind: "phone" }, pick]).summary.named).toBe(0);
});
