import { expect, test } from "vitest";
import { waitingActs, waitsWithAnAct } from "./personal-waiting.ts";
import { rulesOf } from "./society-rules.ts";
import type { Persona } from "./personal-types.ts";

const p: Persona = { sociability: .5, diligence: .5, openness: .5, habit: "drink", tastes: {} }, needs = { hunger: .2, tiredness: .3, company: .5, duty: .3, curiosity: .4, comfort: .3 };
const here = { spot: "checkout", shop: true, others: 0, items: [] as { label: string }[], needs, worried: false };
const acts = (more: Partial<typeof here>, who = p) => waitingActs({ ...here, ...more }, who).map(w => w.act);
const worth = (goal: string, more: Partial<typeof here>, who = p) => waitingActs({ ...here, ...more }, who).find(w => w.goal === goal)!.why[0]![1];

test("waiting uses what this place, the people and the own things allow", () => {
  expect(acts({})).toEqual(["lean on the counter", "look out at the street", "think something over"]);
  expect(acts({ spot: "aisle 1" })[0]).toBe("lean on the shelf");
  expect(acts({ shop: false, spot: "work station" })[0]).toBe("sit and wait");
  expect(acts({ others: 2 })).toContain("watch the people in the shop");
  expect(acts({ items: [{ label: "mate thermos" }] })).toContain("drink from the thermos");
});
test("the own state and nature say what waiting is like", () => {
  expect(worth("free/wait/lean", { needs: { ...needs, tiredness: .8 } })).toBeGreaterThan(worth("free/wait/lean", {}));
  expect(worth("free/wait/think", { worried: true })).toBeGreaterThan(worth("free/wait/think", {}));
  expect(worth("free/wait/street", {}, { ...p, openness: .9 })).toBeGreaterThan(worth("free/wait/street", {}));
  expect(worth("free/wait/people", { others: 1 }, { ...p, sociability: .9 })).toBeGreaterThan(worth("free/wait/people", { others: 1 }));
});
test("a wait without a name goes only where an act of waiting is open", () => {
  const wait = { verb: "wait", goal: "pause" }, work = { verb: "use", goal: "work" }, lean = { verb: "use", goal: "free/wait/lean" }, left = [wait, work], with51 = [wait, work, lean];
  waitsWithAnAct(left);
  waitsWithAnAct(with51);
  expect([left, with51]).toEqual([[wait, work], [work, lean]]);
});
test("older recordings keep the wait", () => {
  expect([rulesOf().waiting, rulesOf(45).waiting]).toEqual([true, false]);
});
