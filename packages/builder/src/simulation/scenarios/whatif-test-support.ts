// Runs one what if branch as the page does. The whatif branch tests share it.
import assert from "node:assert/strict";
import type { Society } from "@noopolis/model";
import { engineModule, forkInput, prepareSession, type LiveSession, type SessionInput } from "../live/index.ts";
import { branchDesign, branchRoads, placeStaff, momentMinute, type BranchPlan } from "../live/branch-plan.ts";
import { runBranch, type BranchResult } from "../live/branch-arms.ts";

type Engine = { createSession(source: SessionInput): LiveSession };
let loaded = 0;
// A fresh engine module for each arm, as each arm gets a worker of its own in a browser: no state crosses arms.
const freshEngines = (count: number): Promise<Engine[]> => Promise.all(Array.from({ length: count }, () =>
  import("data:text/javascript;base64," + Buffer.from(engineModule() + "\n// arm " + loaded++).toString("base64")) as Promise<Engine>));

export async function branch(society: Society, plan: BranchPlan, extraStaff: readonly string[] = []): Promise<BranchResult> {
  const engines = await freshEngines(2 * Math.max(1, plan.trials) + 1);
  const a = prepareSession(society).input;
  assert.ok(a, "arm A compiles");
  const until = momentMinute(a.settings.startMinute ?? 0, a.minutesPerTick ?? 1 / 60, plan.at);
  const own = prepareSession(branchDesign(society, plan.change, until)).input;
  assert.ok(own, "arm B compiles");
  // As the page runs it: arm B on arm A's compiled world when it needs nothing that world lacks.
  const forked = forkInput(a, own), b = "input" in forked ? forked.input : own;
  const staff = [...placeStaff(society, plan.place)];
  return runBranch(() => engines.pop()!, { a, b, roads: branchRoads(plan.change, plan.at), staffA: staff, staffB: [...staff, ...extraStaff] }, plan);
}

export const tickAt = (input: SessionInput, clock: number): number => Math.round((clock - (input.settings.startMinute ?? 0)) / (input.minutesPerTick ?? 1 / 60));
