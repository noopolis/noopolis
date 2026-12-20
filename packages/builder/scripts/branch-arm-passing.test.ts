// Passers-by on the real engine at Brewed Awakening's Berlin streets. The layout gives every place a door node from the
// first tick, so an early fork is measured. Generated curb errands walk from the north gate to the café and pass the
// Hayes flat's door on the way: a genuine positive. Nobody passes the café without going in or out of it.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { passersBy } from "../src/simulation/live/index.ts";
import { branch, cafe, evidence } from "./branch-arm-test-support.ts";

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
