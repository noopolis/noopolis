import { expect, test } from "vitest";
import { societyFixture } from "./personal-life-fixture.ts";
import { lifeScore } from "./personal-life.ts";
import { rulesOf } from "./society-rules.ts";
import { getsUp, visitWant } from "./personal-visit.ts";

const HOUR = 3600, never = Infinity;
test("a visit is worth what the worry weighs, more while it stays open, and little after a look", () => {
  const want = [1, 2, 3].map(w => visitWant(w, 0, never, HOUR));
  expect(want[0]).toBeLessThan(want[1]!);
  expect(want[1]).toBeLessThan(want[2]!);
  expect(visitWant(2, 2 * HOUR, never, HOUR)).toBeGreaterThan(want[1]!);
  expect(visitWant(2, 9 * HOUR, never, HOUR) - want[1]!).toBeLessThan(1);
  expect(visitWant(3, 0, 60, HOUR)).toBeLessThan(want[0]!);
  expect(visitWant(3, 0, HOUR, HOUR)).toBe(want[2]);
  expect([getsUp(2, 9), getsUp(3, want[2]!), getsUp(3, visitWant(3, 0, 60, HOUR))]).toEqual([false, true, false]);
});
const quote = "I worry about Sam.";
const worried = (weight: 1 | 2 | 3) => {
  const h = societyFixture(quote, undefined, true, { worries: [{ quote, weight, person: { quote: "Sam", id: "Sam" } }] });
  const sit = (label: string, other?: string) => h.memory.own!.remember({ verb: "use", params: { thing: "table", action: label }, goal: "free/phone", drive: "company", finish: true,
    session: { action: label, durationSec: 9 * HOUR, elapsedSec: 0, open: true, easy: true, ...(other && { with: other }) } }, h.w.seconds(), true);
  const film = () => void h.w.activeTasks.set("Alex", { agent: "Alex", taskId: "film", place: "flat", room: "kitchen", prop: "table", action: "scroll on the phone", easy: true, open: true, startedSec: h.w.seconds(), durationSec: 9 * HOUR });
  film();
  sit("scroll on the phone");
  const until = (wanted: () => unknown) => { for (let n = 0; n < 900; n++) { h.later(20); h.facts(); const x = wanted(); if (x) return x; } return undefined; };
  return { ...h, film, sit, until };
};
test("a heavy worry ends a light act, a lighter one waits for it to end, and no worry ends a talk", () => {
  const heavy = worried(3), light = worried(1);
  expect(heavy.until(() => heavy.memory.own!.calls())).toBe("worry-1");
  expect(light.until(() => light.memory.own!.calls())).toBeUndefined();
  heavy.w.of("Alex").heard.push({ text: "Hi", speaker: "Sam", band: "clear", untilSec: heavy.w.seconds() } as never);
  heavy.facts();
  expect(heavy.memory.own!.calls()).toBeUndefined();
});
test("somebody who already sits with that person does not get up to go and see them", () => {
  const h = worried(3);
  h.sit("sit with Sam", "Sam");
  h.w.activeTasks.set("Alex", { ...h.w.activeTasks.get("Alex")!, action: "sit with Sam" });
  h.memory.own!.remember({ verb: "use", params: { thing: "@Sam", action: "nod" }, goal: "talk/nod", drive: "company", finish: true }, h.w.seconds(), true);
  expect(h.until(() => h.memory.own!.calls())).toBeUndefined();
});
test("after a look the same worry does not send somebody back for a good while", () => {
  const h = worried(3);
  h.until(() => h.memory.own!.calls());
  h.w.activeTasks.delete("Alex");
  const look = () => h.own().find(o => o.session?.with === "Sam"), first = look()!;
  expect(first.session?.action).toBe("look in on Sam");
  const score = (o: typeof first) => { let n = 0; lifeScore(h.facts(), o, (_, v) => { n += v; }); return n; };
  const before = score(first);
  h.memory.own!.remember(first, h.w.seconds(), true);
  h.later(120);
  h.facts();
  h.film();
  h.sit("scroll on the phone");
  const start = h.w.seconds();
  expect(h.until(() => h.memory.own!.calls())).toBe("worry-1");
  expect(h.w.seconds() - start).toBeGreaterThan(1800);
  expect(before).toBeGreaterThan(6);
});
test("older recordings keep the fixed worth", () => {
  expect([rulesOf().visits, rulesOf(44).visits]).toEqual([true, false]);
});
