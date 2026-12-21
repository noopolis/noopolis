import assert from "node:assert/strict";
import { test } from "vitest";
import { armJobs } from "./branch-arms.ts";
import { MAX_TRIALS, planWindow, type BranchPlan } from "./branch-plan.ts";
import type { SessionInput } from "./live-types.ts";

const plan = (at: number, trials = 1): BranchPlan => ({ place: "cafe", at, window: 0, trials, change: { kind: "street", section: "alley", closed: true, label: "Alley" } });

test("a window may read up to tick 99,999, the last one world holds, and no further", () => {
  assert.equal(planWindow(plan(99_999), 1, 100_000).window, 1, "one reading at tick 99,999 fits");
  assert.equal(planWindow(plan(0), 100_000, 100_000).window, 100_000, "a whole 100,000 tick world fits");
  assert.throws(() => planWindow(plan(99_999), 2, 200_000), /past tick 99,999/);
});

test("a window past the session ends on its last tick and keeps what was asked; a moment past it is refused", () => {
  assert.deepEqual([planWindow(plan(2), 4, 4).window, planWindow(plan(2), 4, 4).asked], [2, 4]);
  assert.equal(planWindow(plan(3), 4, 8).asked, undefined, "a window inside the session is not cut");
  assert.throws(() => planWindow(plan(6), 4, 4), /past the end of this run's session/);
});

test("at most 20 pairs are planned, in the planner and in the jobs", () => {
  assert.equal(MAX_TRIALS, 20);
  assert.throws(() => planWindow(plan(0, 21), 1, 3), /At most 20 pairs/);
  const input = { seed: "seed", world: "", settings: { ticks: 3 }, minutesPerTick: 1 } as Partial<SessionInput> as SessionInput;
  const jobs = (trials: number) => armJobs({ a: input, b: input, roads: [], staffA: [], staffB: [] }, { ...plan(0, trials), window: 1 });
  assert.equal(jobs(20).length, 41);
  assert.equal(jobs(21).length, 41, "a plan built around the planner is still held to 20 pairs");
});

test("a change applied to arm A runs in A and its control, and B runs the run as it is", () => {
  const asIs = { seed: "seed", world: "as-is", settings: { ticks: 3 }, minutesPerTick: 1 } as Partial<SessionInput> as SessionInput;
  const changed = { ...asIs, world: "changed" };
  const money = { run: "r", banking: true, tick: 0, session: 0, next: 0, payments: [], accounts: {}, cash: {} };
  const credit: BranchPlan = { ...plan(0), window: 1, change: { kind: "credit", limit: 200, after: 1 } };
  const arms = { a: asIs, b: changed, roads: [], staffA: ["max"], staffB: ["max", "gus"], salesA: "a", salesB: "b", money };
  const onB = armJobs(arms, credit), onA = armJobs(arms, { ...credit, changed: "A" });
  assert.deepEqual(onB.map((j) => [j.arm, j.input.world, j.staff.length, j.credits?.length ?? 0, j.sales]), [["A", "as-is", 1, 0, "a"], ["control", "as-is", 1, 0, "a"], ["B", "changed", 2, 1, "b"]]);
  assert.deepEqual(onA.map((j) => [j.arm, j.input.world, j.staff.length, j.credits?.length ?? 0, j.sales]), [["A", "changed", 2, 1, "b"], ["control", "changed", 2, 1, "b"], ["B", "as-is", 1, 0, "a"]]);
});
