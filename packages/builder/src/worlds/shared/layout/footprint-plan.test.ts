import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { test } from "vitest";
import { finishSteps } from "../../core/index.ts";
import { lazyFootprint, type FootprintInput } from "./footprint-plan.ts";
import type { FloorFixtures, PlaceFrame } from "./place-frame.ts";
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

test("a narrow footprint whose requested hall exceeds its width still keeps a positive scale and inside hall", () => {
  const narrow: FootprintInput<PlanRoom> = {
    rings: [[[44, .7], [-44, .7], [-44, -.7], [44, -.7]]], door: [-44, 0], base: 3.7, eave: 7,
    kind: "office", scale: .7, body: .59, storeys: 1, fill: false,
    axis: [1, 0], hall: { width: 2, through: [0, 0] },
    floors: [[room("Wall-Walk Patrol Gallery")]], spare: () => room("Spare"),
  };
  const { frame } = lazyFootprint(narrow);
  assert.ok(frame.layout.scale > 0, `expected positive scale, got ${frame.layout.scale}`);
  assert.ok((frame.layout.body ?? 0) > 0, `expected positive body scale, got ${frame.layout.body}`);
  const zs = frame.rings[0]!.map((p) => p[1]);
  assert.ok(frame.layout.hall[0] > Math.min(...zs) && frame.layout.hall[1] < Math.max(...zs),
    `expected hall ${frame.layout.hall.join("..")} inside ${Math.min(...zs)}..${Math.max(...zs)}`);
});

test("an idle floor plan releases its fixture geometry and reconstructs it on demand", async () => {
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc") as () => void;
  let builds = 0, owner!: PlaceFrame;
  const make = (): FloorFixtures[] => [{ faces: [], labels: [{ name: "Desk", at: [1, 2, 3] }] }];
  const place = lazyFootprint({ ...input(), fixtures: frame => { builds++; owner = frame; return make(); } });
  place.adopt(lazyFootprint(input()).plan());
  function visit() {
    const fixtures = place.frame.fixtures!;
    assert.equal(place.frame.fixtures, fixtures);
    return new WeakRef(fixtures[0]!.faces);
  }
  const geometry = visit();
  for (let i = 0; i < 20 && geometry.deref(); i++) { await new Promise(next => setImmediate(next)); gc(); }
  assert.equal(geometry.deref(), undefined);
  assert.deepEqual(place.frame.fixtures, make());
  assert.equal(builds, 2);
  const supplied = make();
  owner.fixtures = supplied;
  await new Promise(next => setImmediate(next));
  gc();
  assert.equal(place.frame.fixtures, supplied);
  assert.equal(builds, 2);
});
