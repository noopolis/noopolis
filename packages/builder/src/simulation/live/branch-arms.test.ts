import assert from "node:assert/strict";
import { test } from "vitest";
import { branchResult, type ArmJob } from "./branch-arms.ts";
import type { BranchPlan } from "./branch-plan.ts";
import { traceArm, type ArmTrace } from "./branch-trace.ts";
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
