import assert from "node:assert/strict";
import { test } from "vitest";
import { armJobs, branchResult, type ArmJob } from "./branch-arms.ts";
import type { BranchPlan } from "./branch-plan.ts";
import { momentDigest, traceArm, type ArmTrace } from "./branch-trace.ts";
import type { SessionInput } from "./live-types.ts";

const plan: BranchPlan = { place: "cafe", at: 3, window: 5, trials: 1, change: { kind: "street", section: "s", closed: true, label: "s" } };
const input = { seed: "x" } as SessionInput;
const job = (arm: ArmJob["arm"]): ArmJob => ({ trial: 0, arm, input, staff: [], roads: [] });
const ticks = (count: number): ArmTrace => {
  const trace = traceArm({ place: "cafe", staff: new Set(), from: 3 });
  for (let tick = 0; tick < count; tick++) trace.add({ frame: { tick, loop: 0, agents: [] }, sample: { tick, sim_time: tick, variables: { local_minute: tick }, occupancy: {}, transit: [] }, events: [], actions: [], messages: [], actResults: [], done: false });
  return trace.trace();
};

test("a control that stops short does not count as matching arm A", () => {
  const jobs = [job("A"), job("control"), job("B")];
  assert.equal(branchResult(plan, jobs, [ticks(8), ticks(8), ticks(8)], 0).control.identical, true);
  const short = branchResult(plan, jobs, [ticks(4), ticks(4), ticks(4)], 0);
  assert.equal(short.control.identical, false, "A and its control both stopped at tick 4 of 8");
  assert.equal(short.trials[0]!.comparison.coverage.complete, false);
  assert.equal(branchResult(plan, jobs, [ticks(8), ticks(6), ticks(8)], 0).control.identical, false, "a control shorter than A");
});

test("a branch whose arm A does not rebuild the paused frame, or whose B parts before the moment, is refused", () => {
  const jobs = [job("A"), job("control"), job("B")];
  const paused = { tick: 3, digest: momentDigest({ tick: 3, agents: [] }) };
  const held = branchResult(plan, jobs, [ticks(8), ticks(8), ticks(8)], 0, paused);
  assert.equal(held.moment, "same");
  assert.equal(held.refused, undefined);
  const elsewhere = branchResult(plan, jobs, [ticks(8), ticks(8), ticks(8)], 0, { tick: 3, digest: momentDigest({ tick: 3, agents: [{ id: "gus", place: "cafe", at: [1, 0, 0] }] }) });
  assert.equal(elsewhere.moment, "differs");
  assert.match(elsewhere.refused ?? "", /did not rebuild the paused run at tick 3/);
  const early = { ...ticks(8), digests: ticks(8).digests.map((digest, tick) => (tick === 1 ? "other" : digest)) };
  assert.match(branchResult(plan, jobs, [ticks(8), ticks(8), early], 0, paused).refused ?? "", /reached before the moment \(tick 1\)/);
  assert.equal(branchResult(plan, jobs, [ticks(8), ticks(8), ticks(8)], 0).moment, "unchecked", "no paused frame to hold it to");
});

test("each arm's readings for the Instruments cover only the window both arms reached", () => {
  const jobs = [job("A"), job("control"), job("B")];
  const { readings } = branchResult(plan, jobs, [ticks(8), ticks(8), ticks(5)], 0).trials[0]!;
  assert.deepEqual([readings.a.map((r) => r.tick), readings.b.map((r) => r.tick)], [[3, 4], [3, 4]], "B stopped after tick 4, so A's ticks 5 to 7 are left out");
  assert.deepEqual(branchResult(plan, jobs, [ticks(8), ticks(8), ticks(8)], 0).trials[0]!.readings.a.map((r) => r.tick), [3, 4, 5, 6, 7]);
});

test("a credit limit reaches arm B alone as its change, both arms when shared, and only arms that open on the run's money", () => {
  const money = { run: "r", banking: true, tick: 3, session: 0, next: 0, payments: [], accounts: {}, cash: {} };
  const arms = { a: input, b: input, roads: [], staffA: [], staffB: [], salesA: {}, salesB: {}, money };
  const credit = (asked: BranchPlan): (string[] | undefined)[] => armJobs(arms, asked).map((each) => each.credits?.map((c) => c.limit + "@" + c.tick));
  assert.deepEqual(credit({ ...plan, change: { kind: "credit", limit: 200 } }), [undefined, undefined, ["200@3"]], "A, its control, then B");
  assert.deepEqual(credit({ ...plan, shared: [{ kind: "credit", limit: 50 }] }), [["50@3"], ["50@3"], ["50@3"]]);
  assert.deepEqual(credit({ ...plan, change: { kind: "credit", limit: 200, after: 1 }, shared: [{ kind: "credit", limit: 50 }] }), [["50@3"], ["50@3"], ["50@3", "200@63"]],
    "B's own change comes last, a minute after the moment at a second a tick");
  assert.deepEqual(armJobs({ a: input, b: input, roads: [], staffA: [], staffB: [], salesA: {}, salesB: {} }, { ...plan, shared: [{ kind: "credit", limit: 50 }] }).map((each) => each.credits), [undefined, undefined, undefined]);
});
