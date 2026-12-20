// Passers-by on the real engine at Brewed Awakening's Berlin streets. The layout gives every place a door node from the
// first tick, so an early fork is measured. Generated curb errands walk from the north gate to the café and pass the
// Hayes flat's door on the way: a genuine positive. Nobody passes the café without going in or out of it. A kiosk on the
// tower's lower lift landing counts the street walkers by it, never Gus stepping out of the lift 84.243 m above it.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { compileBrowserSession } from "@noopolis/model";
import { branchResult, layoutDoor, liveSessionFiles, passersBy, placeStaff, runArm, sessionInput, type ArmJob, type BranchPlan } from "../src/simulation/live/index.ts";
import { primaryOutcome } from "../src/workbench/inspector/branch-primary.ts";
import { branch, cafe, evidence, freshEngine } from "./branch-arm-test-support.ts";

const early = 7 * 60 + 2;

async function arms(place: string, minutes: number) {
  const started = performance.now();
  const run = await branch(cafe(), early, minutes, { kind: "credit", limit: 200 }, [], undefined, undefined, undefined, place);
  const p = run.trial.passing!, c = run.trial.comparison, end = run.plan.at + c.coverage.shared;
  const a = passersBy(p.a, c.a.arrivals, run.plan.at, end), b = passersBy(p.b, c.b.arrivals, run.plan.at, end);
  return { run, p, a, b, ms: Math.round(performance.now() - started), samples: p.a.nearDoor.length + p.b.nearDoor.length };
}

test("an early fork measures walkers who pass a door on the way elsewhere, the same in both arms", async () => {
  const { run, p, a, b, ms, samples } = await arms("home-hayes", 10);
  assert.ok(a.measured && b.measured, "the layout door is known before anyone enters");
  assert.equal(a.door, "layout");
  assert.deepEqual(a.passers, ["curb-errands.1", "curb-errands.2", "curb-errands.4", "curb-errands.5"], "errands to the café walk past the flat");
  assert.deepEqual(b.passers, a.passers, "an unchanged arm sees the same street");
  assert.deepEqual(a.entrants, [], "nobody goes home in the span");
  assert.ok(p.a.nearDoor.every((n) => n.tick >= run.plan.at && n.tick <= run.plan.at + run.result.trials[0]!.comparison.coverage.shared));
  if (evidence) writeFileSync(evidence + "/passers-hayes.json", JSON.stringify({ fork: "07:02", minutes: 10, a, b, ms, samples }, null, 2));
}, 600_000);

test("at the café everyone near the door goes in or comes out, so nobody passes by", async () => {
  const { run, a, b, ms, samples } = await arms("brewed-awakening", 60);
  assert.ok(a.measured && b.measured);
  assert.equal(a.door, "layout");
  assert.ok(a.entrants.length > 0, "people enter in the span and are counted as entries");
  assert.deepEqual(a.passers, [], "entries and exits are never passers-by");
  assert.deepEqual(b.passers, []);
  void run;
  if (evidence) writeFileSync(evidence + "/passers-cafe.json", JSON.stringify({ fork: "07:02", minutes: 60, a, b, ms, samples }, null, 2));
}, 600_000);

test("a kiosk on the lower lift landing counts the six walkers on its level, in both arms, and never Gus 84.243 m above it", async () => {
  // The registered scene with one more place bound to walk node 157, the tower's ground lift landing; nothing else changes.
  const society = cafe(), files = compileBrowserSession(society, liveSessionFiles), path = "preview/world-data/places.json";
  const places = JSON.parse(files[path]!) as Record<string, unknown>, before = files[path]!;
  const text = JSON.stringify({ ...places, "ground-kiosk": { label: "Ground kiosk", at: 157 } }), hash = (t: string): string => createHash("sha256").update(t).digest("hex");
  const input = sessionInput({ ...files, [path]: text, "preview/Simfile": files["preview/Simfile"]!.replace(hash(before), hash(text)) });
  assert.deepEqual(layoutDoor(input, "ground-kiosk"), [316.988, 0.354, -102.958], "the ground landing, at street height");
  const plan: BranchPlan = { place: "ground-kiosk", at: 130, window: 720, trials: 1, change: { kind: "credit", limit: 200 } };
  const staff = [...placeStaff(society, plan.place)];
  const jobs: ArmJob[] = (["A", "control", "B"] as const).map((arm) => ({ arm, trial: 0, input, staff, roads: [] }));
  let gus: number[] | undefined;
  const traces: ReturnType<typeof runArm>[] = [];
  for (const job of jobs) traces.push(runArm(await freshEngine(), job.input, plan, job.staff, [], () => {}, ({ frame }) => {
    const pose = frame.tick === 130 ? frame.agents.find((agent) => agent.id === "gus-ledger")?.at : undefined;
    if (pose) gus = pose;
  }));
  assert.ok(gus && Math.abs(gus[1]! - 0.354 - 84.243) < 1e-9 && gus[0] === 316.988 && gus[2] === -102.958, "Gus leaves the lift at its upper landing, right above the door: " + gus);
  const result = branchResult(plan, jobs, traces, 0), trial = result.trials[0]!;
  assert.ok(result.control.identical, "matched control");
  const outcome = primaryOutcome(trial, "passers", "all", plan.at, plan.place);
  assert.equal(typeof outcome === "string" ? outcome : [outcome.a, outcome.b].join(), "6,6", "six in both arms");
  const end = plan.at + trial.comparison.coverage.shared, a = passersBy(trial.passing!.a, trial.comparison.a.arrivals, plan.at, end);
  assert.ok(a.measured && !a.passers.includes("gus-ledger"), "Gus is a floor away");
  if (evidence) writeFileSync(evidence + "/passers-ground-kiosk.json", JSON.stringify({ door: layoutDoor(input, plan.place), gus, outcome, a }, null, 2));
}, 600_000);
