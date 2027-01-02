import { expect, test } from "vitest";
import { counterOf, onMyList, orderedItem } from "./personal-counter.ts";
import { town } from "./personal-counter-fixture.ts";

type Town = ReturnType<typeof town>;
const events = (t: Town, who: string) => t.world.record.filter(e => e.agent === who).flatMap(e => e.kind === "bank" ? ["pays " + e.sum] : e.kind === "take" ? ["takes " + e.item] : e.kind === "say" && /please\.$/.test(String(e.text)) ? [String(e.text)]
  : e.kind === "used" && !e.taskId && e.action !== "sit" ? [String(e.action)] : []);
const when = (t: Town, who: string, kind: string) => t.world.record.find(e => e.agent === who && e.kind === kind)?.tick ?? NaN;
const holds = (t: Town, who: string, label: string) => t.world.of(who).items.find(i => i.label === label)?.count ?? 0;

test("a thirsty person orders, hears the price, pays, is served, and the money and the cups add up", async () => {
  const t = town([{ id: "c1", name: "Ona Lind", thirst: .7 }]), before = t.money();
  await t.pass(150);
  expect(events(t, "c1")).toEqual(["Flat white, please.", "pays 4", "takes flat white", "drink"]);
  expect(events(t, "s1").filter(x => x === "make flat white")).toHaveLength(1);
  expect(t.money()).toBe(before);
  expect(holds(t, "c1", "cash")).toBe(26);
  expect(t.world.left.filter(l => l.item.label === "flat white")).toEqual([]);
  // The self-service machine stands first in this café. The seller is found all the same.
  expect(t.world.record.some(e => e.kind === "say" && e.agent === "s1")).toBe(true);
});
test("who comes second waits until the first has the cup, and nothing is made twice", async () => {
  const t = town([{ id: "c1", name: "Ona Lind", thirst: .7 }, { id: "c2", name: "Tim Roos", thirst: .6 }]), before = t.money();
  await t.pass(400);
  const [first, second] = [["c1", when(t, "c1", "bank")], ["c2", when(t, "c2", "bank")]].sort((a, b) => Number(a[1]) - Number(b[1])) as [string, number][];
  expect(second![1]).toBeGreaterThan(when(t, first![0], "take"));
  expect(events(t, "s1").filter(x => x === "make flat white")).toHaveLength(2);
  expect(t.money()).toBe(before);
});
test("with nobody on duty a customer waits a little, gives up and keeps the money", async () => {
  const t = town([{ id: "c1", name: "Ona Lind", thirst: .7, cash: 30 }], { staff: ["s2"] });
  await t.pass(700);
  expect(events(t, "c1").filter(x => /flat white/i.test(x))).toEqual([]);
  expect(holds(t, "c1", "cash")).toBe(30);
  expect(t.went.filter(x => x.startsWith("c1"))).toEqual(["c1 h1"]);
});
test("an errand of the own goal leads from home to the desk that sells it, and back with the thing", async () => {
  const t = town([{ id: "c1", name: "Ona Lind", at: "h1", more: { goal: "Buy cough syrup for my aunt." } }]);
  await t.pass(900);
  expect(t.went.filter(x => x.startsWith("c1"))).toEqual(["c1 p2", "c1 h1"]);
  expect([holds(t, "c1", "cough syrup"), holds(t, "c1", "cash")]).toEqual([1, 21]);
});
test("what was bought for somebody else is not eaten on the way", async () => {
  const t = town([{ id: "c1", name: "Ona Lind", hunger: .6, more: { goal: "Get a cheese roll for Lea." } }]);
  await t.pass(900);
  expect(holds(t, "c1", "cheese roll")).toBe(1);
});
test("without the money nobody orders, and before this rule nobody could", async () => {
  const poor = town([{ id: "c1", name: "Ona Lind", thirst: .7, cash: 1, bank: 1 }]), old = town([{ id: "c1", name: "Ona Lind", thirst: .7 }], { rules: 55 });
  await Promise.all([poor.pass(300), old.pass(300)]);
  expect([events(poor, "c1"), events(old, "c1")]).toEqual([[], []]);
});
test("the price list is read from priced things, an order from the name of the thing, and a goal by what it asks for", () => {
  const t = town([{ id: "c1", name: "Ona Lind" }]), cafe = counterOf(t.world, t.world.places.get("p1"))!;
  expect(cafe.spot).toBe("counter");
  expect(cafe.sales.map(s => [s.item.label, s.price, s.self])).toEqual([["nut bar", 2, true], ["flat white", 4, false], ["cheese roll", 6, false]]);
  expect(counterOf(t.world, t.world.places.get("h1"))).toBeUndefined();
  expect(orderedItem("Cheese roll, please.", cafe)?.price).toBe(6);
  expect(orderedItem("Sit down, please.", cafe)).toBeUndefined();
  expect([onMyList("Buy bread, get cough syrup for Ida.", "cough syrup"), onMyList("No coffee today.", "coffee"), onMyList("I like the coffee there.", "coffee")].map(Boolean)).toEqual([true, false, false]);
});
test("a run is the same after the people were saved and loaded in the middle of an order", async () => {
  const make = () => town([{ id: "c1", name: "Ona Lind", thirst: .7 }]), a = make(), b = make();
  await a.pass(30); await b.pass(30);
  for (const [id, clock] of b.runtime.clocks) clock.load(a.runtime.clocks.get(id)!.save());
  await a.pass(120); await b.pass(120);
  expect(b.story()).toEqual(a.story());
  expect(events(b, "c1")).toContain("takes flat white");
});
