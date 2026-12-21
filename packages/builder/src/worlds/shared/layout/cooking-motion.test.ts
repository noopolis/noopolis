import assert from "node:assert/strict";
import { test } from "vitest";
import { act } from "./body-acting.ts";
import { restSkeleton } from "./body-skeleton.ts";

test("stove cooking places cookware on the hob and progresses through varied timed stages", () => {
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
  const rest = restSkeleton("standing", measures);
  const place = { kind: "stove" as const, top: .64, front: .22 };

  const samples = Array.from({ length: 24 }, (_, i) => act({ id: "diego", t: i * 2, rest, measures, place }));
  // Cookware and utensil are present on the stove worktop.
  assert.ok(samples[0]!.props.includes("pot"), "cookware pot present");
  assert.ok(samples[0]!.props.includes("spoon"), "utensil spoon present");
  assert.ok(samples[0]!.pose.place && Math.abs(samples[0]!.pose.place[1] - .64) < .03, "pot sits on stove worktop");

  // Varied stages across 48 s: right hand height varies beyond a tiny flat circle, and left hand participates.
  const rightYs = samples.map((s) => s.pose.hands[1].at[1]);
  const leftZs = samples.map((s) => s.pose.hands[0].at[2]);
  assert.ok(Math.max(...rightYs) - Math.min(...rightYs) > .10, `right hand should vary across cooking stages (range ${(Math.max(...rightYs) - Math.min(...rightYs)).toFixed(3)})`);
  assert.ok(Math.max(...leftZs) - Math.min(...leftZs) > .04, `left hand should move between handle and prep (range ${(Math.max(...leftZs) - Math.min(...leftZs)).toFixed(3)})`);

  // Deterministic seek: same t yields identical pose.
  const again = act({ id: "diego", t: 28, rest, measures, place });
  assert.deepEqual(again.pose.hands, samples[14]!.pose.hands);
});
