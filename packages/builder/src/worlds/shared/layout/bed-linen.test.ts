import assert from "node:assert/strict";
import { test } from "vitest";
import { linenAt, linenFrame, linenHabit, linenPlan, type Sleeper } from "./bed-linen.ts";

const sleepers: Sleeper[] = [-1, 1].map((side, i) => {
  const id = i ? "second" : "first";
  return { person: { id, traits: [i ? "Evasive" : "Organised"] }, wake: 435 + i * 15,
    bed: { id, at: [side * .37, .45, .34], heading: -Math.PI / 2, scale: 1,
      cover: { id: "first", edge: side, length: 1.81, width: 1.86, height: .31, offset: side * .37 } } };
});

test("each sleeper keeps a habit and the last person can leave before the other makes the shared bed", () => {
  const week = Array.from({ length: 7 }, (_, day) => linenPlan(sleepers, "week", day));
  assert.equal(week.filter(p => p.habit === "wash").length, 1);
  assert.equal(week.filter(p => p.habit === "make").length, 6);
  assert.ok(week.every(p => p.keeper.id === "first"));
  const plan = week.find(p => p.habit === "make")!;
  assert.deepEqual([435, 449, 451, 455, 459, 1200].map(m => linenAt(plan, m).stage),
    ["sleep", "sleep", "mess", "making", "made", "made"]);
  assert.ok(linenAt(plan, 455).straight > 0 && linenAt(plan, 455).straight < 1);
  assert.equal(linenAt(linenPlan(sleepers.slice(1), "week", 3), 1200).stage, "mess");
  const draws = new Set(Array.from({ length: 60 }, (_, i) => linenHabit({ id: "person" }, String(i), 1)));
  assert.deepEqual(draws, new Set(["leave", "wash", "make"]));
});

test("stripped until the return with fresh linen, the same after seeking and reopening", () => {
  const day = [0, 1, 2, 3, 4, 5, 6].find(d => linenPlan(sleepers, "week", d).habit === "wash")!;
  const plan = linenPlan(sleepers, "week", day);
  assert.deepEqual([451, 456, 460, 558, 565, 569, 1370].map(m => linenAt(plan, m).stage),
    ["mess", "stripping", "bare", "bare", "fresh", "made", "made"]);
  for (const minute of [570, 494, 456, 453, 1370, 435]) {
    const recovered = linenAt(linenPlan(structuredClone(sleepers), "week", day), minute + day * 1440);
    assert.deepEqual(recovered, linenAt(plan, minute));
  }
  assert.equal(linenAt(plan, 492).gather, 1);
  assert.equal(linenAt(plan, 572).gather, 0);
  assert.equal(linenAt(plan, 572).basket, 1);
});

test("both berths identify one sheet and its head stays at the pillow line", () => {
  for (const { bed } of sleepers) {
    const f = linenFrame(bed);
    assert.ok(Math.hypot(f.origin[0], f.origin[2]) < 1e-8);
    assert.ok(Math.abs(f.point(0, 0, 1.81)[2] - 1.81) < 1e-8);
  }
});
