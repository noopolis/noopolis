import { expect, it } from "vitest";
import { checkpoint, sections } from "./personal-checkpoint.ts";

function counter(start: number) {
  let n = start;
  return { add: () => ++n, value: () => n, part: checkpoint({}, () => n, saved => { n = saved; }) };
}

it("opens a morning saved before a part of the mind existed, and keeps that part at its start", () => {
  const before = counter(0); before.add();
  const saved = sections({ old: before.part }).save(), old = counter(0), added = counter(7);
  sections({ old: old.part, added: added.part }).load(saved);
  expect([old.value(), added.value()]).toEqual([1, 7]);
});
it("refuses a part that is there but lost a list", () => {
  const list = sections({ words: checkpoint({ heard: [] }, () => 0, () => {}) });
  expect(() => list.load(JSON.stringify({ words: JSON.stringify([0, {}]) }))).toThrow("heard");
});
