import assert from "node:assert/strict";
import { test } from "vitest";
import { finishSteps } from "../../contract/steps.ts";
import { lazyFootprint, type FootprintInput } from "./footprint-plan.ts";
import type { PlanRoom } from "./interior-types.ts";

const room = (name: string): PlanRoom => ({ type: "office", name, people: [] });
const input = (): FootprintInput<PlanRoom> => ({
  rings: [[[0, 0], [14, 0], [14, 9], [0, 9]]], door: [0, 4.5], base: .34, eave: 6, kind: "office", scale: .7,
  floors: [[room("Desk"), room("Archive"), room("Kitchen")], [room("Board")]], spare: (floor, slot) => room("Spare " + floor + "/" + slot),
});

test("floors planned in steps are the floors planned at once", () => {
  const whole = lazyFootprint(input()).plan();
  const stepped = lazyFootprint(input());
  const steps = stepped.planning();
  let count = 0;
  while (!steps.next().done) count++;
  assert.ok(count > 1, "planning pauses between floors fitted");
  assert.deepEqual(stepped.plan(), whole);
});

test("planning first waits for floors on their way, and a plan adopted meanwhile ends it", () => {
  const planned = lazyFootprint(input()).plan();
  const coming = Promise.resolve();
  const footprint = lazyFootprint(input(), () => coming);
  const steps = footprint.planning();
  assert.equal(steps.next().value, coming, "the first step is the wait");
  footprint.adopt(planned);
  assert.equal(steps.next().done, true, "nothing is left to plan");
  assert.deepEqual(footprint.frame.levels, planned.levels, "the floors are the adopted ones");
  assert.deepEqual(finishSteps(lazyFootprint(input()).planning()), undefined);
});
